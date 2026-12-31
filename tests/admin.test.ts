import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { aiStats, groqUse, syncStats } from "@/lib/admin";
import { getDb, schema, type Database } from "@/lib/db";

const session = vi.hoisted(() => ({ role: "admin" }));
vi.mock("@/lib/auth/session", () => ({
  requireAdmin: async () => {
    if (session.role !== "admin") throw new Error("NEXT_NOT_FOUND");
    return { id: "", role: "admin" };
  },
}));

const { llmCalls, jobSyncRuns } = schema;
const NOW = new Date("2026-12-30T12:00:00Z");
const hoursAgo = (h: number) => new Date(+NOW - h * 3_600_000);
const PERSON = { name: "Asha Rao", email: "asha.rao@example.com" };
let db: Database, userId: string;
beforeAll(async () => {
  db = await getDb();
  userId = (await db.insert(schema.user).values(PERSON).returning())[0]!.id;
}, 60_000);
beforeEach(async () => {
  await db.delete(llmCalls);
  await db.delete(jobSyncRuns);
  session.role = "admin";
});

type Call = Partial<typeof llmCalls.$inferInsert>;
const FIRST = { provider: "groq-primary", model: "openai/gpt-oss-120b" };
const SECOND = { provider: "groq-secondary", model: "openai/gpt-oss-20b" };
const OFFLINE = { provider: "offline", model: null, latencyMs: 5 };
/** One request with its attempts, a second apart. */
async function request(hours: number, task: string, ...attempts: Call[]) {
  const requestId = crypto.randomUUID();
  await db.insert(llmCalls).values(attempts.map((a, i) => ({ userId, requestId, task, promptId: task, promptVersion: 1, provider: "groq-primary", attempt: 1, status: "ok" as const, latencyMs: 1_000, createdAt: new Date(+hoursAgo(hours) + i * 1_000), ...a })));
}

describe("AI requests", () => {
  it("counts requests, not attempts, and gives each to the one that answered it last", async () => {
    await request(1, "quiz", { ...FIRST, inputTokens: 100, outputTokens: 50 });
    await request(2, "quiz", { ...FIRST, status: "invalid_output", errorCode: "schema_mismatch" }, { ...FIRST, attempt: 2, latencyMs: 3_000 });
    await request(3, "ideas", { ...FIRST, status: "rate_limited", errorCode: "http_429" }, SECOND);
    await request(4, "ideas", { ...FIRST, status: "timeout", errorCode: "timeout" }, { ...SECOND, status: "error", errorCode: "http_503" }, OFFLINE);
    // Asked again after orders were found: the first answer was not used, and the second attempt failed.
    await request(5, "job_match", FIRST, { ...FIRST, status: "timeout", errorCode: "timeout" }, OFFLINE);
    await request(6, "interview_turn", { ...FIRST, status: "error", errorCode: "stream" });
    await request(24 * 8, "quiz", FIRST);

    const s = await aiStats(db, 7, NOW);
    expect([s.requests, s.repaired]).toEqual([6, 1]);
    expect(Object.fromEntries(s.answeredBy.map((a) => [a.provider, a.requests]))).toEqual({ "groq-primary": 2, "groq-secondary": 1, offline: 2, null: 1 });
    expect(s.tasks.map((t) => [t.task, t.requests, t.offline, t.repaired])).toEqual([["ideas", 2, 1, 0], ["quiz", 2, 0, 1], ["interview_turn", 1, 0, 0], ["job_match", 1, 1, 0]]);
    expect(s.models).toEqual([
      expect.objectContaining({ ...FIRST, attempts: 8, ok: 3, invalid: 1, limited: 1, failed: 3, p50: 1_000 }),
      expect.objectContaining({ ...SECOND, attempts: 2, ok: 1, invalid: 0, limited: 0, failed: 1 }),
    ]);
    expect(s.failures[0]).toEqual({ model: FIRST.model, status: "timeout", code: "timeout", times: 2 });
    expect((await aiStats(db, 30, NOW)).requests).toBe(7);
  });

  it("measures a request over all its attempts", async () => {
    await request(1, "quiz", { ...FIRST, status: "timeout", latencyMs: 20_000 }, { ...SECOND, latencyMs: 2_000 });
    expect((await aiStats(db, 1, NOW)).p95).toBe(22_000);
  });

  it("has a point for every day since the first request, by the days of India", async () => {
    await request(0, "quiz", FIRST);
    // 19:00 UTC on the 27th is already the 28th in India.
    await request(65, "quiz", FIRST);
    await request(65, "quiz", FIRST);
    expect((await aiStats(db, 7, NOW)).perDay).toEqual([{ day: "2026-12-28", requests: 2 }, { day: "2026-12-29", requests: 0 }, { day: "2026-12-30", requests: 1 }]);
  });

  it("is empty without requests", async () => {
    expect(await aiStats(db, 7, NOW)).toEqual({ requests: 0, repaired: 0, p95: null, answeredBy: [], tasks: [], models: [], failures: [], perDay: [] });
  });

  it("counts for Groq's quota what was not refused, in 24 hours, with models that were not asked", async () => {
    await request(1, "quiz", { ...FIRST, inputTokens: 100, outputTokens: 50 }, { ...FIRST, status: "rate_limited" });
    await request(25, "quiz", FIRST);
    await request(1, "quiz", OFFLINE);
    expect(await groqUse(db, [FIRST.model, SECOND.model], NOW)).toEqual([{ model: FIRST.model, requests: 1, refused: 1, tokens: 150 }, { model: SECOND.model, requests: 0, refused: 0, tokens: 0 }]);
  });
});

describe("job syncs", () => {
  const run = (source: "greenhouse" | "lever" | "ashby" | "jsearch", hours: number, over: Partial<typeof jobSyncRuns.$inferInsert> = {}) =>
    db.insert(jobSyncRuns).values({ source, status: "ok", startedAt: hoursAgo(hours + 0.01), finishedAt: hoursAgo(hours), ...over });

  it("warns about a source without a complete run in 24 hours, however often it failed since", async () => {
    await run("greenhouse", 23);
    await run("lever", 25);
    await run("lever", 1, { status: "failed", error: "acme: http_500" });
    await run("ashby", 2, { status: "running", finishedAt: null });
    await run("jsearch", 1);
    expect((await syncStats(db, NOW)).overdue).toEqual([{ source: "lever", at: hoursAgo(25) }, { source: "ashby", at: null }]);
  });

  it("adds up the JSearch requests of the day and the month in UTC", async () => {
    await run("jsearch", 1, { queries: 2 });
    await run("jsearch", 13, { queries: 3 });
    await run("jsearch", 24 * 31, { queries: 5 });
    await run("greenhouse", 1, { queries: 33 });
    expect((await syncStats(db, NOW)).jsearch).toEqual({ month: 5, today: 2 });
  });
});

// The first test loads the whole page, which takes a while when other test files run next to it.
describe("the page", { timeout: 30_000 }, () => {
  const page = async () => {
    const { default: AdminPage } = await import("@/app/(admin)/admin/page");
    return renderToStaticMarkup(await AdminPage({ searchParams: Promise.resolve({ days: "90" }) }));
  };

  it("shows totals and nothing about a person", async () => {
    await db.insert(llmCalls).values({ userId, requestId: crypto.randomUUID(), task: "resume_analysis", promptId: "x", promptVersion: 1, ...FIRST, attempt: 1, status: "ok", latencyMs: 1_000, createdAt: new Date() });
    const html = await page();
    expect(html).toContain("Resume analysis");
    expect(html).toContain("No complete job sync in the last 24 hours");
    for (const secret of [userId, ...Object.values(PERSON), "Asha"]) expect(html).not.toContain(secret);
  });

  it("opens on an empty database, and for nobody but an admin", async () => {
    expect(await page()).toContain("No model was asked in this period.");
    session.role = "user";
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
