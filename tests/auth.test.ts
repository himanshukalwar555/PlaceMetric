import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createAuth, type Auth, type AuthConfig } from "@/lib/auth/auth";
import { safeNext, verifyCallback } from "@/lib/auth/redirect";
import { roleFor } from "@/lib/auth/roles";
import { getDb, schema, type Database } from "@/lib/db";
import type { EmailMessage } from "@/lib/email";

// Real Better Auth on the in-memory PGlite test database. The only stand-ins are
// the email transport (messages are captured, not sent) and, in the Google test,
// Google's token endpoint.

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const BASE = "http://localhost:3000";
const ADMIN = "boss@example.com";

let db: Database;
let auth: Auth;
const sent: EmailMessage[] = [];

function makeAuth(overrides: Partial<AuthConfig> = {}) {
  return createAuth({
    db,
    secret: "test-secret-test-secret-test-secret-0123456789",
    baseURL: BASE,
    adminEmails: [ADMIN],
    google: { clientId: "test-client.apps.googleusercontent.com", clientSecret: "test-secret" },
    sendEmail: async (m) => void sent.push(m),
    ...overrides,
  });
}

beforeAll(async () => {
  db = await getDb();
  auth = makeAuth();
});

afterEach(() => vi.restoreAllMocks());

let ipSeq = 0;
/** A fresh documentation-range IP per request, so tests don't share rate-limit buckets. */
const freshIp = () => `198.51.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`;

type Opts = { ip?: string; cookie?: string; a?: Auth };

function request(method: "GET" | "POST", path: string, body: unknown, { ip = freshIp(), cookie, a = auth }: Opts = {}) {
  const headers = new Headers({ origin: BASE, "x-forwarded-for": ip });
  if (cookie) headers.set("cookie", cookie);
  if (body !== undefined) headers.set("content-type", "application/json");
  return a.handler(new Request(`${BASE}/api/auth${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" }));
}
const post = (path: string, body: unknown, o?: Opts) => request("POST", path, body, o);
const get = (path: string, o?: Opts) => request("GET", path, undefined, o);

/** Cookies a response sets, as a request Cookie header (expired ones dropped). */
function cookiesFrom(res: Response) {
  return res.headers
    .getSetCookie()
    .filter((c) => !/max-age=0/i.test(c))
    .map((c) => c.split(";")[0])
    .join("; ");
}

async function sessionUser(cookie: string) {
  const res = await get("/get-session", { cookie });
  const body = (await res.json()) as { user: { id: string; email: string; role: string } } | null;
  return body?.user ?? null;
}

function lastLinkTo(email: string, kind: "verify-email" | "reset-password") {
  const m = [...sent].reverse().find((x) => x.to === email && x.text.includes(kind));
  const url = m?.text.match(/https?:\/\/\S+/)?.[0];
  if (!url) throw new Error(`no ${kind} email to ${email}`);
  return new URL(url);
}

const userRow = async (email: string) => (await db.select().from(schema.user).where(eq(schema.user.email, email)))[0];

async function signUpAndVerify(email: string, password = "correct horse battery") {
  await post("/sign-up/email", { ageConfirmed: true, name: "Test User", email, password, callbackURL: "/resume" });
  const link = lastLinkTo(email, "verify-email");
  const res = await get(link.pathname.replace("/api/auth", "") + link.search);
  return { res, cookie: cookiesFrom(res) };
}

describe("email sign-up and verification", () => {
  it("creates no session until the email is confirmed", async () => {
    const res = await post("/sign-up/email", { ageConfirmed: true, name: "Asha", email: "asha@example.com", password: "s3cure-password", callbackURL: "/resume" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { token: string | null }).token).toBeNull();
    expect(cookiesFrom(res)).not.toMatch(/session_token/);
    expect((await userRow("asha@example.com"))?.emailVerified).toBe(false);
    expect(sent.at(-1)).toMatchObject({ to: "asha@example.com", subject: "Confirm your email for PlaceMetric" });
  });

  it("refuses password sign-in before confirmation and sends a fresh link", async () => {
    const before = sent.length;
    const res = await post("/sign-in/email", { email: "asha@example.com", password: "s3cure-password", callbackURL: "/jobs" });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe("EMAIL_NOT_VERIFIED");
    expect(sent.length).toBe(before + 1);
  });

  it("signs the user in from the emailed link, as a plain user", async () => {
    // The newest link (sent on the sign-in attempt) returns to where that attempt was headed.
    const link = lastLinkTo("asha@example.com", "verify-email");
    expect(link.origin).toBe(BASE);
    const res = await get(link.pathname.replace("/api/auth", "") + link.search);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/jobs");
    const user = await sessionUser(cookiesFrom(res));
    expect(user).toMatchObject({ email: "asha@example.com", role: "user" });
    expect((await userRow("asha@example.com"))?.emailVerified).toBe(true);
    expect(user?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it("answers a repeat sign-up the same way, without revealing the account exists", async () => {
    const res = await post("/sign-up/email", { ageConfirmed: true, name: "Someone", email: "asha@example.com", password: "another-password" });
    expect(res.status).toBe(200);
    expect(cookiesFrom(res)).not.toMatch(/session_token/);
  });

  it("does not let a client set its own role", async () => {
    await post("/sign-up/email", { ageConfirmed: true, name: "Sneaky", email: "sneaky@example.com", password: "s3cure-password", role: "admin" });
    expect((await userRow("sneaky@example.com"))?.role ?? "user").toBe("user");
  });
});

describe("the minimum age", () => {
  const details = { name: "Asha", password: "s3cure-password" };
  const refused = async (res: Response) => {
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "AGE_NOT_CONFIRMED" });
  };

  it.each([undefined, false, "true", 1, null])("refuses an email sign-up with ageConfirmed %s, stores nothing and sends nothing", async (ageConfirmed) => {
    const before = sent.length;
    await refused(await post("/sign-up/email", { ...details, email: "young@example.com", ageConfirmed }));
    expect(await userRow("young@example.com")).toBeUndefined();
    expect(sent).toHaveLength(before);
  });

  it.each([{}, { additionalData: {} }, { additionalData: { ageConfirmed: false } }, { additionalData: { ageConfirmed: "true" } }, { ageConfirmed: true }])("refuses a Google sign-up with %j before going to Google", async (over) => {
    await refused(await post("/sign-in/social", { provider: "google", callbackURL: "/dashboard", requestSignUp: true, ...over }));
  });

  it("stores when it was confirmed, whatever time the client sends", async () => {
    await post("/sign-up/email", { ...details, email: "adult@example.com", ageConfirmed: true, ageConfirmedAt: "2001-01-01T00:00:00Z" });
    // Better Auth may refuse a field that no client can set, or leave it out. Either way the client's time is never stored.
    const forged = await userRow("adult@example.com");
    if (!forged) await post("/sign-up/email", { ...details, email: "adult@example.com", ageConfirmed: true });
    expect(Date.now() - +(await userRow("adult@example.com"))!.ageConfirmedAt!).toBeLessThan(60_000);
  });

  it("answers a new and a registered address with the same fields", async () => {
    const answer = async (email: string) => Object.keys(((await (await post("/sign-up/email", { ...details, email, ageConfirmed: true })).json()) as { user: object }).user).sort();
    const fresh = await answer("fields@example.com");
    expect(await answer("fields@example.com")).toEqual(fresh);
    expect(fresh).not.toContain("ageConfirmedAt");
  });
});

describe("redirects after auth", () => {
  it("accepts only same-site paths for ?next=", () => {
    expect(safeNext("/jobs?role=backend")).toBe("/jobs?role=backend");
    for (const bad of ["https://evil.example", "//evil.example", String.raw`/\evil.example`, "javascript:alert(1)", "", null]) {
      expect(safeNext(bad)).toBe("/dashboard");
    }
  });

  it("sends a used or forged verification link to /verify-email with the reason", async () => {
    await post("/sign-up/email", { ageConfirmed: true, name: "Late", email: "late@example.com", password: "s3cure-password", callbackURL: verifyCallback("/jobs") });
    const link = lastLinkTo("late@example.com", "verify-email");
    expect(link.searchParams.get("callbackURL")).toBe("/verify-email?next=%2Fjobs");

    link.searchParams.set("token", `${link.searchParams.get("token")}x`);
    const res = await get(link.pathname.replace("/api/auth", "") + link.search);
    const to = new URL(res.headers.get("location") ?? "", BASE);
    expect(to.pathname).toBe("/verify-email");
    expect(to.searchParams.get("next")).toBe("/jobs");
    expect(to.searchParams.get("error")).toBe("INVALID_TOKEN");
    expect(cookiesFrom(res)).not.toMatch(/session_token/);
  });
});

describe("admin role from ADMIN_EMAILS", () => {
  it("matches case-insensitively", () => {
    expect(roleFor("Boss@Example.com ", [ADMIN])).toBe("admin");
    expect(roleFor("someone@example.com", [ADMIN])).toBe("user");
  });

  it("makes a listed address an admin when the account is created", async () => {
    const { cookie } = await signUpAndVerify(ADMIN);
    expect(await sessionUser(cookie)).toMatchObject({ role: "admin" });
  });

  it("re-reads the list at every sign-in, in both directions", async () => {
    const email = "promoted@example.com";
    const password = "promoted-password";
    await signUpAndVerify(email, password);
    expect((await userRow(email))?.role).toBe("user");

    await post("/sign-in/email", { email, password }, { a: makeAuth({ adminEmails: [email] }) });
    expect((await userRow(email))?.role).toBe("admin");

    await post("/sign-in/email", { email, password }, { a: makeAuth({ adminEmails: [] }) });
    expect((await userRow(email))?.role).toBe("user");
  });
});

describe("password reset", () => {
  it("changes the password, signs out every session, and proves the email", async () => {
    const email = "reset@example.com";
    const { cookie } = await signUpAndVerify(email, "old-password-1");
    expect(await sessionUser(cookie)).not.toBeNull();

    const res = await post("/request-password-reset", { email, redirectTo: "/reset-password" });
    expect(res.status).toBe(200);
    const link = lastLinkTo(email, "reset-password");
    const token = link.pathname.split("/").pop();

    // The emailed link checks the token, then sends the browser to our page with it.
    const landing = await get(link.pathname.replace("/api/auth", "") + link.search);
    expect(landing.headers.get("location")).toBe(`${BASE}/reset-password?token=${token}`);

    expect((await post("/reset-password", { token, newPassword: "new-password-2" })).status).toBe(200);
    expect(await sessionUser(cookie)).toBeNull();
    expect((await post("/sign-in/email", { email, password: "old-password-1" })).status).toBe(401);
    expect((await post("/sign-in/email", { email, password: "new-password-2" })).status).toBe(200);
    expect((await post("/reset-password", { token, newPassword: "third-password-3" })).status).toBe(400);
  });

  it("answers the same for an unknown address and sends nothing", async () => {
    const before = sent.length;
    const res = await post("/request-password-reset", { email: "nobody@example.com", redirectTo: "/reset-password" });
    expect(res.status).toBe(200);
    expect(sent.length).toBe(before);
  });
});

describe("Google sign-in and account linking", () => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

  /** Runs the real OAuth callback; only Google's token endpoint is stubbed. */
  async function googleSignIn(email: string, sub: string, over: object = { requestSignUp: true, additionalData: { ageConfirmed: true } }) {
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.startsWith("https://oauth2.googleapis.com/token")) return realFetch(input, init);
      const idToken = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: "https://accounts.google.com", aud: "test-client.apps.googleusercontent.com", sub, email, email_verified: true, name: "Google User", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
      return Response.json({ access_token: "at", id_token: idToken, token_type: "Bearer", expires_in: 3600, scope: "openid email profile" });
    });

    const ip = freshIp();
    const start = await post("/sign-in/social", { provider: "google", callbackURL: "/dashboard", newUserCallbackURL: "/resume", errorCallbackURL: "/login", ...over }, { ip });
    const { url } = (await start.json()) as { url: string };
    const state = new URL(url).searchParams.get("state");
    const res = await get(`/callback/google?code=test-code&state=${state}`, { ip, cookie: cookiesFrom(start) });
    return { location: res.headers.get("location") ?? "", cookie: cookiesFrom(res) };
  }

  it("creates a new, verified account and sends it to onboarding", async () => {
    const r = await googleSignIn("newgoogle@example.com", "google-sub-1");
    expect(r.location).toBe("/resume");
    expect(await sessionUser(r.cookie)).toMatchObject({ email: "newgoogle@example.com", role: "user" });
    const row = await userRow("newgoogle@example.com");
    expect(row?.emailVerified).toBe(true);
    expect(Date.now() - +row!.ageConfirmedAt!).toBeLessThan(60_000);
  });

  it("creates no account when someone only signs in, and says so", async () => {
    const r = await googleSignIn("nobody@example.com", "google-sub-9", {});
    expect(r.location).toMatch(/^\/login\?error=signup_disabled/);
    expect(r.cookie).not.toMatch(/session_token/);
    expect(await userRow("nobody@example.com")).toBeUndefined();
  });

  it("still signs in an account that exists, without asking for the age again", async () => {
    await googleSignIn("returning@example.com", "google-sub-10");
    const before = (await userRow("returning@example.com"))!.ageConfirmedAt;
    const r = await googleSignIn("returning@example.com", "google-sub-10", {});
    expect(r.location).toBe("/dashboard");
    expect(await sessionUser(r.cookie)).toMatchObject({ email: "returning@example.com" });
    expect((await userRow("returning@example.com"))!.ageConfirmedAt).toEqual(before);
  });

  it("links to an existing verified email account", async () => {
    await signUpAndVerify("linked@example.com");
    const r = await googleSignIn("linked@example.com", "google-sub-2");
    expect(r.location).toBe("/dashboard");
    const user = await userRow("linked@example.com");
    const accounts = await db.select().from(schema.account).where(eq(schema.account.userId, user!.id));
    expect(accounts.map((a) => a.providerId).sort()).toEqual(["credential", "google"]);
  });

  it("never links into an unverified sign-up at someone else's address", async () => {
    await post("/sign-up/email", { ageConfirmed: true, name: "Squatter", email: "victim@example.com", password: "squatter-password" });
    const r = await googleSignIn("victim@example.com", "google-sub-3");
    expect(r.location).toBe("/login?error=account_not_linked");
    expect(r.cookie).not.toMatch(/session_token/);
    const user = await userRow("victim@example.com");
    const accounts = await db.select().from(schema.account).where(eq(schema.account.userId, user!.id));
    expect(accounts.map((a) => a.providerId)).toEqual(["credential"]);
  });

  it("lets the real owner reclaim it by resetting the password, then link Google", async () => {
    await post("/request-password-reset", { email: "victim@example.com", redirectTo: "/reset-password" });
    const token = lastLinkTo("victim@example.com", "reset-password").pathname.split("/").pop();
    await post("/reset-password", { token, newPassword: "owner-password" });
    expect((await post("/sign-in/email", { email: "victim@example.com", password: "squatter-password" })).status).toBe(401);
    expect((await googleSignIn("victim@example.com", "google-sub-3")).location).toBe("/dashboard");
  });
});

describe("per-IP rate limits", () => {
  const signIn = (ip: string) => post("/sign-in/email", { email: "asha@example.com", password: "wrong-password" }, { ip });

  it("limits each client IP separately, read from x-forwarded-for", async () => {
    for (let i = 0; i < 5; i++) expect((await signIn("203.0.113.10")).status).toBe(401);
    expect((await signIn("203.0.113.10")).status).toBe(429);
    // A different user is not caught by the first one's limit.
    expect((await signIn("203.0.113.11")).status).toBe(401);
  });

  it("stores counters per IP in Postgres", async () => {
    const keys = (await db.select({ key: schema.rateLimit.key }).from(schema.rateLimit)).map((r) => r.key);
    expect(keys).toContain("203.0.113.10|/sign-in/email");
    expect(keys).toContain("203.0.113.11|/sign-in/email");
  });

  it("keys IPv6 clients by their /64, so rotating addresses inside it doesn't help", async () => {
    for (let i = 1; i <= 5; i++) expect((await signIn(`2001:db8:aa:bb::${i}`)).status).toBe(401);
    expect((await signIn("2001:db8:aa:bb::99")).status).toBe(429);
    expect((await signIn("2001:db8:aa:cc::1")).status).toBe(401);
  });

  it("treats an IPv4-mapped IPv6 address as the IPv4 client", async () => {
    for (let i = 0; i < 5; i++) await signIn("203.0.113.20");
    expect((await signIn("::ffff:203.0.113.20")).status).toBe(429);
  });
});

describe("session helpers", () => {
  it("requireApiUser answers 401 without a session", async () => {
    const { requireApiUser } = await import("@/lib/auth/session");
    await expect(requireApiUser()).rejects.toMatchObject({ status: 401, code: "unauthorized" });
  });
});

describe("a new password must differ from the current one", () => {
  const REUSED = { code: "PASSWORD_REUSED", message: "Choose a password you haven't used for this account." };
  const errorOf = async (res: Response) => ({ status: res.status, ...((await res.json()) as { code: string; message: string }) });

  async function resetToken(email: string) {
    await post("/request-password-reset", { email, redirectTo: "/reset-password" });
    return lastLinkTo(email, "reset-password").pathname.split("/").pop()!;
  }

  it("reset: rejects the current password and keeps the link usable", async () => {
    const email = "reuse-reset@example.com";
    await signUpAndVerify(email, "current-password-1");
    const token = await resetToken(email);

    expect(await errorOf(await post("/reset-password", { token, newPassword: "current-password-1" }))).toMatchObject({ status: 400, ...REUSED });
    // Nothing changed: the old password still works and the same link still resets.
    expect((await post("/sign-in/email", { email, password: "current-password-1" })).status).toBe(200);
    expect((await post("/reset-password", { token, newPassword: "different-password-2" })).status).toBe(200);
    expect((await post("/sign-in/email", { email, password: "different-password-2" })).status).toBe(200);
  });

  it("reset: a bad token still gets Better Auth's own error", async () => {
    expect(await errorOf(await post("/reset-password", { token: "not-a-real-token", newPassword: "current-password-1" }))).toMatchObject({ status: 400, code: "INVALID_TOKEN" });
  });

  it("reset: an account with no password (Google only) can set any password", async () => {
    const email = "reuse-google@example.com";
    const [u] = await db.insert(schema.user).values({ name: "G", email, emailVerified: true }).returning();
    await db.insert(schema.account).values({ userId: u!.id, providerId: "google", accountId: "google-sub-reuse" });
    expect((await post("/reset-password", { token: await resetToken(email), newPassword: "first-password-1" })).status).toBe(200);
  });

  it("change: rejects the current password and changes nothing", async () => {
    const email = "reuse-change@example.com";
    const { cookie } = await signUpAndVerify(email, "current-password-1");

    const res = await post("/change-password", { currentPassword: "current-password-1", newPassword: "current-password-1", revokeOtherSessions: true }, { cookie });
    expect(await errorOf(res)).toMatchObject({ status: 400, ...REUSED });
    expect(await sessionUser(cookie)).not.toBeNull();
    expect((await post("/sign-in/email", { email, password: "current-password-1" })).status).toBe(200);

    expect((await post("/change-password", { currentPassword: "current-password-1", newPassword: "different-password-2" }, { cookie })).status).toBe(200);
    expect((await post("/sign-in/email", { email, password: "different-password-2" })).status).toBe(200);
  });

  it("change: with a wrong current password, says only that, even if the new one matches", async () => {
    const email = "reuse-oracle@example.com";
    const { cookie } = await signUpAndVerify(email, "real-password-1");
    // A stolen session must not be able to confirm a guess through the reuse message.
    const res = await post("/change-password", { currentPassword: "wrong-guess-1", newPassword: "real-password-1" }, { cookie });
    expect(await errorOf(res)).toMatchObject({ status: 400, code: "INVALID_PASSWORD" });
  });
});
