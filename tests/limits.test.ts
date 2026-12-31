import type { PGlite } from "@electric-sql/pglite";
import { eq, like, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, schema, type Database } from "@/lib/db";
import { countRequest, deleteOldCounters, limitMessage, LIMITS, type Limit } from "@/lib/limits";

// The limiter and the real routes on an in-memory database. Only the session is faked.

const session = vi.hoisted(() => ({ user: { id: "", name: "Priya Sharma" } }));
vi.mock("@/lib/auth/session", () => ({ requireApiUser: async () => session.user }));
vi.mock("@/lib/auth/auth", () => ({ getAuth: async () => ({ api: { signOut: async () => ({ headers: new Headers() }) } }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const t = schema.appRateLimit;
const RESUME = "Built the Ledgerbird payments service in Java and Spring Boot, cutting p95 latency by 40%. ".repeat(6);

let db: Database;
/** A second client on the same database, as another serverless instance would have. */
let other: Database;

beforeAll(async () => {
  db = await getDb();
  other = drizzle((db as unknown as { $client: PGlite }).$client, { schema }) as unknown as Database;
}, 60_000);

beforeEach(async () => {
  for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
  await db.delete(t);
  const [u] = await db.insert(schema.user).values({ name: "Priya Sharma", email: `limit-${crypto.randomUUID()}@example.com` }).returning();
  session.user = { id: u!.id, name: u!.name };
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const limit = (over: Partial<Limit> = {}): Limit => ({ key: "k", max: 3, seconds: 60, what: "AI requests a minute", ...over });
const age = (key: string, seconds: number) => db.update(t).set({ windowStart: sql`${t.windowStart} - make_interval(secs => ${seconds})` }).where(eq(t.key, key));
const counter = async (key: string) => (await db.select().from(t).where(eq(t.key, key)))[0];

describe("counting requests", () => {
  it("allows up to the limit, then refuses and says how long to wait", async () => {
    for (let i = 0; i < 3; i++) expect((await countRequest(db, limit())).allowed).toBe(true);
    await age("k", 20);
    const refused = await countRequest(db, limit());
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfter).toBeGreaterThan(35);
    expect(refused.retryAfter).toBeLessThanOrEqual(40);
  });

  it("does not let refused requests make the wait longer, and starts again after it", async () => {
    for (let i = 0; i < 10; i++) await countRequest(db, limit());
    const { windowStart, count } = (await counter("k"))!;
    expect(count).toBe(4);
    await countRequest(db, limit());
    expect((await counter("k"))!.windowStart).toEqual(windowStart);
    await age("k", 60);
    expect(await countRequest(db, limit())).toEqual({ allowed: true, retryAfter: 60 });
    expect((await counter("k"))!.count).toBe(1);
  });

  it("counts each key on its own", async () => {
    await countRequest(db, limit({ max: 1 }));
    expect((await countRequest(db, limit({ max: 1 }))).allowed).toBe(false);
    expect((await countRequest(db, limit({ key: "other", max: 1 }))).allowed).toBe(true);
  });

  it("is shared by two database clients, also for requests at the same moment", async () => {
    expect(other).not.toBe(db);
    const results = await Promise.all(Array.from({ length: 40 }, (_, i) => countRequest(i % 2 ? db : other, limit({ max: 10 }))));
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
    expect((await countRequest(db, limit({ max: 10 }))).allowed).toBe(false);
    expect((await countRequest(other, limit({ max: 10 }))).allowed).toBe(false);
  });

  it.each([
    [1, "1 second"],
    [90, "90 seconds"],
    [91, "2 minutes"],
    [5400, "90 minutes"],
    [5401, "2 hours"],
    [86_400, "24 hours"],
  ])("words a wait of %i s as %s", (seconds, text) => {
    expect(limitMessage(limit(), seconds)).toBe(`You've reached the limit of 3 AI requests a minute. Try again in ${text}.`);
  });

  it("deletes only counters that are no longer in use", async () => {
    for (const [key, hours] of [["day-old", 23], ["ended", 47], ["old", 49]] as const) {
      await countRequest(db, limit({ key }));
      await age(key, hours * 3600);
    }
    expect(await deleteOldCounters(db)).toBe(1);
    expect((await db.select({ key: t.key }).from(t)).map((r) => r.key).sort()).toEqual(["day-old", "ended"]);
  });
});

describe("limits in the routes", { timeout: 30_000 }, () => {
  const post = (body: unknown) => new Request("http://localhost/api", { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body) });

  /** Fresh modules, as in a new serverless instance. The database is kept: it lives on globalThis. */
  async function instance(vars: Record<string, string> = {}) {
    vi.resetModules();
    for (const [name, value] of Object.entries({ AI_PROVIDER: "offline", AI_RATE_LIMIT_PER_MINUTE: undefined, AI_DAILY_LIMIT: undefined, ...vars })) vi.stubEnv(name, value);
    const [ideas, support] = await Promise.all([import("@/app/api/ideas/route"), import("@/app/api/support/route")]);
    return {
      ideas: () => ideas.POST(post({ interest: "", difficulty: "beginner" }), undefined),
      support: (message = "The page stays empty after I upload a resume.") => support.POST(post({ topic: "bug", subject: "Empty page", message }), undefined),
    };
  }

  async function expectLimited(res: Response, start: string, longest: number) {
    expect(res.status).toBe(429);
    const wait = Number(res.headers.get("retry-after"));
    expect(Number.isInteger(wait) && wait >= 1 && wait <= longest).toBe(true);
    const { error } = await res.json();
    expect(error.code).toBe("rate_limited");
    expect(error.message).toMatch(new RegExp(`^${start} Try again in \\d+ (second|minute|hour)s?\\.$`));
  }

  it("allows 10 AI requests a minute, over two instances", async () => {
    const [a, b] = [await instance(), await instance()];
    for (let i = 0; i < 10; i++) expect((await (i % 2 ? a : b).ideas()).status).toBe(201);
    for (const i of [a, b]) await expectLimited(await i.ideas(), "You've reached the limit of 10 AI requests a minute.", 60);
    // Requests refused for the minute do not count towards the day.
    expect((await counter(`ai:day:${session.user.id}`))!.count).toBe(10);
  });

  it("allows 50 AI requests a day", async () => {
    const { ideas } = await instance();
    for (let i = 0; i < 50; i++) {
      if (i % 10 === 0) await age(`ai:minute:${session.user.id}`, 60);
      expect((await ideas()).status).toBe(201);
    }
    await age(`ai:minute:${session.user.id}`, 60);
    await expectLimited(await ideas(), "You've reached the limit of 50 AI requests a day.", 86_400);
    await age(`ai:day:${session.user.id}`, 86_400);
    expect((await ideas()).status).toBe(201);
  });

  it("allows 3 support messages a minute, not counting ones that were refused", async () => {
    const { support } = await instance();
    expect((await support("")).status).toBe(400);
    for (let i = 0; i < 3; i++) expect((await support()).status).toBe(201);
    await expectLimited(await support(), "You've reached the limit of 3 messages a minute.", 60);
    expect(await db.select().from(schema.supportTickets).where(eq(schema.supportTickets.userId, session.user.id))).toHaveLength(3);
  });

  it("holds for all 8 AI routes, which do no work once it is reached", async () => {
    const userId = session.user.id;
    await instance({ AI_DAILY_LIMIT: "1" });
    await db.insert(schema.resumes).values({ userId, content: RESUME });
    const [interview] = await db
      .insert(schema.interviewSessions)
      .values({ userId, role: "Backend Engineer", mode: "technical", messages: [{ role: "assistant", content: "Why?" }, { role: "user", content: "Because it is fast." }] })
      .returning();
    const ctx = { params: Promise.resolve({ id: interview!.id }) };
    const form = new FormData();
    form.set("text", RESUME);
    const calls: Record<string, () => Promise<Response>> = {
      assessments: async () => (await import("@/app/api/assessments/route")).POST(post({ skill: "Git" }), undefined),
      ideas: async () => (await import("@/app/api/ideas/route")).POST(post({ interest: "", difficulty: "beginner" }), undefined),
      insights: async () => (await import("@/app/api/insights/route")).POST(post({}), undefined),
      feedback: async () => (await import("@/app/api/interview/[id]/feedback/route")).POST(post({}), ctx),
      reply: async () => (await import("@/app/api/interview/[id]/reply/route")).POST(post({ answer: "Because it is fast and simple." }), ctx),
      match: async () => (await import("@/app/api/jobs/match/route")).POST(post({ jobDescription: RESUME }), undefined),
      resume: async () => (await import("@/app/api/resume/route")).POST(post(form), undefined),
      skills: async () => (await import("@/app/api/skills/route")).POST(post({ targetRole: "Backend Engineer" }), undefined),
    };
    await countRequest(db, LIMITS.aiDay(userId, 1));
    for (const call of Object.values(calls)) await expectLimited(await call(), "You've reached the limit of 1 AI requests a day.", 86_400);
    expect(await db.select().from(schema.llmCalls).where(eq(schema.llmCalls.userId, userId))).toHaveLength(0);
  });

  it("allows 3 messages to the coach a minute and 10 a day, apart from the other AI requests", async () => {
    await instance();
    const { coachQuota } = await import("@/lib/guards");
    const { id } = session.user;
    for (let i = 0; i < 3; i++) await coachQuota(id);
    await expect(coachQuota(id)).rejects.toMatchObject({ status: 429, message: expect.stringContaining("3 messages to the coach a minute") });
    // The refused one does not count towards the day.
    for (let i = 3; i < 10; i++) {
      await age(`coach:minute:${id}`, 60);
      await coachQuota(id);
    }
    await age(`coach:minute:${id}`, 60);
    await expect(coachQuota(id)).rejects.toMatchObject({ status: 429, message: expect.stringContaining("10 messages to the coach a day") });
    expect(await counter(`ai:day:${id}`)).toBeUndefined();
  });

  it("deletes a person's counters with their account", async () => {
    const { ideas, support } = await instance();
    await ideas();
    await support();
    await (await import("@/lib/guards")).coachQuota(session.user.id);
    await countRequest(db, LIMITS.support("someone-else"));
    const mine = () => db.select().from(t).where(like(t.key, `%${session.user.id}`));
    expect(await mine()).toHaveLength(5);
    const account = await import("@/app/api/account/profile/route");
    expect((await account.DELETE(new Request("http://localhost/api", { method: "DELETE" }), undefined)).status).toBe(200);
    expect(await mine()).toHaveLength(0);
    expect(await counter("support:someone-else")).toBeDefined();
  });
});
