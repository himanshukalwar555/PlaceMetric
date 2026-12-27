import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Runs the app's real wiring (getAuth -> sendEmail -> Resend SDK) with a fake key.
// Only the HTTPS request to api.resend.com is intercepted, so this fails if any
// sign-up path stops calling Resend while a key is configured.

const KEY = "re_test_fake_key_for_unit_tests_only";
const FROM = "PlaceMetric <onboarding@resend.dev>";
const BASE = "http://localhost:3000";

type ResendCall = { to: string[]; from: string; subject: string; text: string; html: string; authorization: string | null };
let calls: ResendCall[] = [];
let ipSeq = 0;

// Create and migrate the in-memory database once, outside the per-test timeout.
// getDb caches on globalThis, so it survives the module resets below.
beforeAll(async () => {
  await (await import("@/lib/db")).getDb();
}, 60_000);

beforeEach(() => {
  // A send from an earlier test can land after this mock is installed (emails go out
  // after the response), so assertions pick their emails by recipient with `to()`.
  const mine: ResendCall[] = [];
  calls = mine;
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = new Request(input, init);
    if (new URL(req.url).hostname !== "api.resend.com") return realFetch(input, init);
    const body = (await req.json()) as { to: string | string[]; from: string; subject: string; text?: string; html?: string };
    mine.push({ to: [body.to].flat(), from: body.from, subject: body.subject, text: body.text ?? "", html: body.html ?? "", authorization: req.headers.get("authorization") });
    return Response.json({ id: `email_${mine.length}` });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  delete (globalThis as { __auth?: unknown }).__auth;
});

/** Fresh modules so env (parsed at import) picks up the stubbed variables. */
async function loadApp(env: { RESEND_API_KEY?: string; EMAIL_FROM?: string }) {
  vi.resetModules();
  vi.stubEnv("RESEND_API_KEY", env.RESEND_API_KEY ?? "");
  vi.stubEnv("EMAIL_FROM", env.EMAIL_FROM ?? "");
  delete (globalThis as { __auth?: unknown }).__auth;
  const [{ getAuth }, { getDb, schema }] = await Promise.all([import("@/lib/auth/auth"), import("@/lib/db")]);
  return { auth: await getAuth(), db: await getDb(), schema };
}

function signUp(auth: { handler: (r: Request) => Promise<Response> }, email: string) {
  return auth.handler(
    new Request(`${BASE}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": `192.0.2.${++ipSeq}` },
      body: JSON.stringify({ name: "Delivery Test", email, password: "s3cure-password", ageConfirmed: true, callbackURL: "/verify-email?next=%2Fresume" }),
    }),
  );
}

/** The emails captured in this test that were sent to `address`. */
const to = (address: string) => calls.filter((c) => c.to.includes(address));

// Each test re-imports the app (vi.resetModules), which is slow when the whole suite
// runs in parallel; the default 5 s timeout made this file flaky.
describe("sign-up email delivery through Resend", { timeout: 30_000 }, () => {
  it("sends the verification email for a new address", async () => {
    const { auth } = await loadApp({ RESEND_API_KEY: KEY, EMAIL_FROM: FROM });
    expect((await signUp(auth, "fresh@example.com")).status).toBe(200);

    await vi.waitFor(() => expect(to("fresh@example.com")).toHaveLength(1), { timeout: 10_000 });
    const [call] = to("fresh@example.com");
    expect(call).toMatchObject({ to: ["fresh@example.com"], from: FROM, subject: "Confirm your email for PlaceMetric", authorization: `Bearer ${KEY}` });
    expect(call!.text).toMatch(`${BASE}/api/auth/verify-email?token=`);
    expect(call!.html).toContain("Confirm email");
  });

  it("emails the owner when the address already has a Google-only account", async () => {
    const { auth, db, schema } = await loadApp({ RESEND_API_KEY: KEY, EMAIL_FROM: FROM });
    const [user] = await db.insert(schema.user).values({ name: "Google Person", email: "googler@example.com", emailVerified: true }).returning();
    await db.insert(schema.account).values({ userId: user!.id, providerId: "google", accountId: "google-sub-delivery" });

    const res = await signUp(auth, "googler@example.com");
    // Same answer as a new sign-up, so the page reveals nothing...
    expect(res.status).toBe(200);
    expect(((await res.json()) as { token: string | null }).token).toBeNull();

    // ...but the inbox owner still gets an email, telling them how they sign in.
    await vi.waitFor(() => expect(to("googler@example.com")).toHaveLength(1), { timeout: 10_000 });
    const [call] = to("googler@example.com");
    expect(call).toMatchObject({ to: ["googler@example.com"], subject: "You already have a PlaceMetric account", authorization: `Bearer ${KEY}` });
    expect(call!.text).toContain("Continue with Google");
    expect(call!.text).toContain(`${BASE}/login`);
  });

  it("does not call Resend when no key is set (the local fallback prints instead)", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { auth } = await loadApp({});
    expect((await signUp(auth, "nokey@example.com")).status).toBe(200);
    await vi.waitFor(() => expect(log.mock.calls.flat().join("\n")).toContain("--- email (not sent) ---"));
    expect(to("nokey@example.com")).toHaveLength(0);
  });
});
