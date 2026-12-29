import { readFileSync } from "node:fs";
import { and, eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, schema, type Database } from "@/lib/db";
import { recordClick, saveJob } from "@/lib/jobs/applications";
import type { Board } from "@/lib/jobs/boards";
import type { Listing } from "@/lib/jobs/normalise";
import { cleanUp, errorCode, JSEARCH_DAILY_CAP, plannedSearches, recheckStored, saveListings, searchOrder, syncJobs } from "@/lib/jobs/sync";

// The whole sync on an in-memory database, with recorded answers. Any request that is not expected fails the test.

const { jobs, jobSyncRuns: runs, jobApplications, jobClicks, llmCalls, appRateLimit, profiles, user } = schema;
const fixture = (name: string) => readFileSync(`tests/fixtures/jobs/${name}.json`, "utf8");
const BOARDS: Board[] = [
  { source: "greenhouse", token: "gh", company: "Acme" },
  { source: "lever", token: "lv", company: "Bolt" },
  { source: "ashby", token: "ash", company: "Cove" },
];
const HOSTS: Record<string, string> = { "boards-api.greenhouse.io": "greenhouse", "api.lever.co": "lever", "api.ashbyhq.com": "ashby", "jsearch.p.rapidapi.com": "jsearch" };

/** Answers like the real services. `over` replaces the answer of a source. */
function services(over: Record<string, () => Response> = {}) {
  const requests: { source: string; url: URL; headers: Headers }[] = [];
  const doFetch = (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const source = HOSTS[url.hostname];
    if (!source) throw new Error(`Unexpected request to ${url.hostname}`);
    requests.push({ source, url, headers: new Headers(init?.headers) });
    return over[source]?.() ?? new Response(fixture(source));
  }) as typeof fetch;
  return { fetch: doFetch, of: (source: string) => requests.filter((r) => r.source === source), requests };
}

let db: Database;
beforeAll(async () => {
  db = await getDb();
}, 60_000);
beforeEach(async () => {
  for (const table of [jobClicks, jobApplications, llmCalls, appRateLimit, runs, user]) await db.delete(table);
  await db.delete(jobs).where(sql`${jobs.source} <> 'demo'`);
});

const sync = (s = services(), over: Parameters<typeof syncJobs>[1] = {}) => syncJobs(db, { fetch: s.fetch, boards: BOARDS, jsearchKey: "test-key", retryAfterMs: [], ...over });
const real = () => db.select().from(jobs).where(sql`${jobs.source} <> 'demo'`);
const person = async (targetRoles: string[] = []) => {
  const [u] = await db.insert(user).values({ name: "Asha Rao", email: `${crypto.randomUUID()}@example.com` }).returning();
  await db.insert(profiles).values({ userId: u!.id, targetRoles });
  return u!.id;
};
const listing = (over: Partial<Listing> = {}): Listing => ({
  source: "greenhouse", sourceId: crypto.randomUUID(), dedupeKey: "acme|backend engineer|pune", title: "Backend Engineer", company: "Acme", role: "Backend Engineer", city: "Pune", location: "Pune",
  type: "full_time", skills: ["Java"], description: "We build payment systems and are looking for someone to join the team. ".repeat(3), publisher: "Acme", redirectUrl: "https://acme.example/1", postedAt: new Date("2026-12-01T00:00:00Z"), ...over,
});
const seen = (daysAgo: number, where = sql`true`) => db.update(jobs).set({ lastSeenAt: sql`now() - make_interval(days => ${daysAgo})` }).where(and(sql`${jobs.source} <> 'demo'`, where));

describe("a sync", () => {
  it("stores the listings of every source and records each run", async () => {
    const s = services();
    const report = await sync(s);
    expect(report.errors).toEqual([]);
    const rows = await real();
    expect(Object.fromEntries(["greenhouse", "lever", "ashby", "jsearch"].map((src) => [src, rows.filter((r) => r.source === src).length]))).toEqual({ greenhouse: 3, lever: 4, ashby: 3, jsearch: 8 });
    const recorded = await db.select().from(runs);
    expect(recorded).toHaveLength(4);
    for (const r of recorded) expect(r).toMatchObject({ status: "ok", error: null, finishedAt: expect.any(Date) });
    expect(recorded.find((r) => r.source === "lever")).toMatchObject({ queries: 1, fetched: 5, inserted: 4, updated: 0 });
    expect(recorded.find((r) => r.source === "jsearch")!.queries).toBe(s.of("jsearch").length);
  });

  it("embeds the listings, and reports those left without a vector but keeps them", async () => {
    const vectorOf = Array.from({ length: 1024 }, (_, i) => (i ? 0 : 1));
    const down = await sync(services(), { embedder: { model: "m", query: async () => null, documents: async (t) => t.map(() => null) } });
    expect(down.errors).toEqual(["vectors: 18 listings have none yet"]);
    expect(await real()).toHaveLength(18);
    const up = await sync(services(), { embedder: { model: "m", query: async () => null, documents: async (t) => t.map(() => vectorOf) } });
    expect(up).toMatchObject({ errors: [], vectors: { missing: 0 } });
    expect((await db.select().from(schema.jobEmbeddings)).length).toBeGreaterThanOrEqual(18);
  });

  it("refreshes what it knows instead of adding it again", async () => {
    await sync();
    const before = await real();
    await seen(5);
    const report = await sync();
    const after = await real();
    expect(after.map((r) => r.id).sort()).toEqual(before.map((r) => r.id).sort());
    expect(report.sources.map((r) => r.inserted)).toEqual([0, 0, 0, 0]);
    expect(report.sources.find((r) => r.source === "greenhouse")).toMatchObject({ updated: 3 });
    for (const r of after) expect(Date.now() - +r.lastSeenAt).toBeLessThan(60_000);
    for (const r of after) expect(r.firstSeenAt).toEqual(before.find((b) => b.id === r.id)!.firstSeenAt);
  });

  it("sends the key only to JSearch, and nothing about people anywhere", async () => {
    const id = await person(["Data Analyst"]);
    const s = services();
    await sync(s);
    for (const r of s.requests) {
      expect(r.headers.get("x-rapidapi-key")).toBe(r.source === "jsearch" ? "test-key" : null);
      expect(`${r.url} ${JSON.stringify([...r.headers])}`).not.toMatch(new RegExp(`Asha|${id}|example\\.com`));
    }
    expect(s.of("jsearch")[0]!.url.searchParams.get("query")).toBe("Data Analyst jobs in Bengaluru");
  });
});

describe("a source that fails", () => {
  it("is reported and recorded, and the others still run", async () => {
    const report = await sync(services({ lever: () => new Response("", { status: 404 }) }));
    expect(report.errors).toEqual(["lever: lv: http_404"]);
    expect(report.cleanup).not.toBeNull();
    expect(new Set((await real()).map((r) => r.source))).toEqual(new Set(["greenhouse", "ashby", "jsearch"]));
    const [failed] = await db.select().from(runs).where(eq(runs.source, "lever"));
    expect(failed).toMatchObject({ status: "failed", error: "lv: http_404" });
  });

  it("keeps the good board of a source when the other one is gone", async () => {
    let calls = 0;
    const report = await sync(services({ lever: () => (calls++ ? new Response(fixture("lever")) : new Response("", { status: 404 })) }), { boards: [{ source: "lever", token: "gone", company: "Gone" }, BOARDS[1]!] });
    expect(report.errors).toEqual(["lever: gone: http_404"]);
    expect(report.sources.find((r) => r.source === "lever")!.inserted).toBe(4);
  });

  it("is an error when entries cannot be read or the JSearch key is missing", async () => {
    const odd = await sync(services({ ashby: () => new Response('{"jobs":[{"id":1}]}') }));
    expect(odd.errors).toEqual(["ashby: ash: 1 of 1 unreadable"]);
    expect((await sync(services(), { jsearchKey: undefined })).errors).toEqual(["jsearch: JSEARCH_API_KEY_missing"]);
  });

  it("never puts a query or its values in the code", () => {
    expect(errorCode(Object.assign(new Error("insert into x values ('secret')"), { cause: { code: "23505" } }))).toBe("database_23505");
    expect(errorCode(new TypeError("https://user:password@host"))).toBe("TypeError");
  });
});

describe("the JSearch cap", () => {
  it("leaves room in the month and is spread over two runs a day", async () => {
    expect(JSEARCH_DAILY_CAP).toBe(5);
    const counts: number[] = [];
    for (let i = 0; i < 4; i++) {
      const s = services();
      await sync(s);
      counts.push(s.of("jsearch").length);
    }
    expect(counts).toEqual([3, 2, 0, 0]);
  });

  it("starts again the next day and goes on with the next searches", async () => {
    const first = await plannedSearches(db);
    await sync();
    await db.update(runs).set({ startedAt: sql`now() - interval '1 day'` });
    const next = await plannedSearches(db);
    expect(next).toHaveLength(3);
    expect([...first, ...next]).toEqual(searchOrder([]).slice(0, 6));
  });

  it("counts a run that failed or was cut off, and stops at the first failure", async () => {
    const s = services({ jsearch: () => new Response("", { status: 429 }) });
    const report = await sync(s);
    expect(s.of("jsearch")).toHaveLength(1);
    expect(report.errors).toEqual(['jsearch: "Frontend Engineer jobs in Bengaluru": http_429']);
    await db.insert(runs).values({ source: "jsearch", queries: 3 });
    expect(await plannedSearches(db)).toHaveLength(1);
    await sync();
    expect((await db.select().from(runs).where(eq(runs.error, "interrupted")))[0]).toMatchObject({ status: "failed", queries: 3 });
  });

  it("searches every role in every city, those that people chose first", async () => {
    const all = searchOrder(["Data Analyst", "Product Designer", "Astronaut"]);
    expect(new Set(all.map((s) => `${s.role}|${s.city}`)).size).toBe(70);
    expect(all).toHaveLength(70);
    expect(all.slice(0, 3)).toEqual([{ role: "Data Analyst", city: "Bengaluru" }, { role: "Product Designer", city: "Bengaluru" }, { role: "Data Analyst", city: "Hyderabad" }]);
    await person(["Mobile Developer", "Data Analyst"]);
    await person(["Data Analyst"]);
    expect((await plannedSearches(db)).map((s) => s.role)).toEqual(["Data Analyst", "Mobile Developer", "Data Analyst"]);
  });
});

describe("one opening from two sources", () => {
  const recorded = "natwest digital x|software engineer|bengaluru";
  const fromJsearch = async () => (await db.select().from(jobs).where(and(eq(jobs.source, "jsearch"), eq(jobs.dedupeKey, recorded))))[0];

  it("is not added from JSearch when a board has it", async () => {
    await saveListings(db, [listing({ dedupeKey: recorded })]);
    await sync();
    expect(await fromJsearch()).toBeUndefined();
  });

  it("is added when the board's listing is closed", async () => {
    await saveListings(db, [listing({ dedupeKey: recorded })]);
    await db.update(jobs).set({ isActive: false }).where(eq(jobs.dedupeKey, recorded));
    await sync();
    expect(await fromJsearch()).toMatchObject({ isActive: true });
  });

  it("closes the JSearch listing when a board publishes it later", async () => {
    await sync();
    expect(await fromJsearch()).toMatchObject({ isActive: true });
    await saveListings(db, [listing({ dedupeKey: recorded })]);
    await sync();
    expect(await fromJsearch()).toMatchObject({ isActive: false });
  });

  it("is stored once when JSearch has it under two ids, in one answer or over two runs", async () => {
    const body = JSON.parse(fixture("jsearch")) as { data: { jobs: Record<string, unknown>[] } };
    const twin = (id: string) => ({ ...body.data.jobs[1], job_id: id, job_publisher: "Indeed" });
    await sync(services({ jsearch: () => new Response(JSON.stringify({ data: { jobs: [...body.data.jobs, twin("another-id-1")] } })) }));
    await sync(services({ jsearch: () => new Response(JSON.stringify({ data: { jobs: [twin("another-id-2")] } })) }));
    expect(await db.select().from(jobs).where(eq(jobs.dedupeKey, recorded))).toHaveLength(1);
  });

  it("keeps two openings with the same title on one board", async () => {
    await saveListings(db, [listing(), listing()]);
    expect(await real()).toHaveLength(2);
  });
});

describe("saving listings", () => {
  it("takes changes, opens a closed listing again and keeps the date when the source has none", async () => {
    const l = listing({ sourceId: "x" });
    expect(await saveListings(db, [l, l])).toEqual({ inserted: 1, updated: 0 });
    await db.update(jobs).set({ isActive: false }).where(eq(jobs.sourceId, "x"));
    expect(await saveListings(db, [{ ...l, title: "Senior Backend Engineer", salaryMinLpa: 12, postedAt: null }])).toEqual({ inserted: 0, updated: 1 });
    expect((await real())[0]).toMatchObject({ title: "Senior Backend Engineer", salaryMinLpa: 12, isActive: true, postedAt: l.postedAt });
    await saveListings(db, [{ ...l, postedAt: new Date("2026-12-20T00:00:00Z") }]);
    expect((await real())[0]).toMatchObject({ salaryMinLpa: null, postedAt: new Date("2026-12-20T00:00:00Z") });
  });

  it("writes more than one batch", async () => expect(await saveListings(db, Array.from({ length: 230 }, () => listing()))).toEqual({ inserted: 230, updated: 0 }));
});

describe("listings that the current rules no longer accept", () => {
  it("are closed or lose their salary, if the run did not refresh them", async () => {
    await saveListings(db, [
      listing({ sourceId: "fine", salaryMinLpa: 12, salaryMaxLpa: 18 }), listing({ sourceId: "creator", title: "Content Creator – Data Science" }), listing({ sourceId: "tbd", description: "TBD" }),
      listing({ sourceId: "bangkok", title: "Backend Engineer (Bangkok based, relocation provided)" }), listing({ sourceId: "hourly", title: "Data Scientist ($60–$120/hr)", salaryMinLpa: 76.8, salaryMaxLpa: 154 }),
    ]);
    const demo = (await db.select().from(jobs).where(and(eq(jobs.source, "demo"), eq(jobs.isActive, true)))).length;
    expect(await recheckStored(db, new Date(Date.now() - 60_000))).toEqual({ closed: 0, salaries: 0 });
    await seen(1);
    expect((await sync(services(), { boards: [] })).recheck).toEqual({ closed: 3, salaries: 1 });
    const rows = Object.fromEntries((await real()).filter((j) => j.source === "greenhouse").map((j) => [j.sourceId, [j.isActive, j.salaryMinLpa, j.salaryMaxLpa]]));
    expect(rows).toEqual({ fine: [true, 12, 18], creator: [false, null, null], tbd: [false, null, null], bangkok: [false, null, null], hourly: [true, null, null] });
    expect(await db.select().from(jobs).where(and(eq(jobs.source, "demo"), eq(jobs.isActive, true)))).toHaveLength(demo);
  });
});

describe("cleanup", () => {
  it("closes listings after 14 days and deletes them after 45, but never the demo ones", async () => {
    await saveListings(db, ["d13", "d15", "d44", "d46"].map((sourceId) => listing({ sourceId })));
    for (const days of [13, 15, 44, 46]) await seen(days, eq(jobs.sourceId, `d${days}`));
    const demo = (await db.select().from(jobs).where(eq(jobs.source, "demo"))).length;
    await db.update(jobs).set({ lastSeenAt: sql`now() - interval '100 days'` }).where(eq(jobs.source, "demo"));
    expect(await cleanUp(db)).toMatchObject({ closed: 3, deleted: 1 });
    expect(Object.fromEntries((await real()).map((j) => [j.sourceId, j.isActive]))).toEqual({ d13: true, d15: false, d44: false });
    expect(await db.select().from(jobs).where(and(eq(jobs.source, "demo"), eq(jobs.isActive, true)))).toHaveLength(demo);
  });

  it("never deletes a listing in anyone's tracker, whatever its status", async () => {
    const statuses = schema.applicationStatus.enumValues;
    const userId = await person();
    await saveListings(db, [...statuses, "free"].map((sourceId) => listing({ sourceId })));
    for (const j of await real()) {
      if (j.sourceId === "free") continue;
      expect(await saveJob(db, userId, j.id)).toBe(true);
      await db.update(jobApplications).set({ status: j.sourceId as (typeof statuses)[number] }).where(eq(jobApplications.jobId, j.id));
    }
    await seen(400);
    expect(await cleanUp(db)).toMatchObject({ deleted: 1 });
    expect((await real()).map((j) => j.sourceId).sort()).toEqual([...statuses].sort());
    expect(await db.select().from(jobApplications)).toHaveLength(statuses.length);
  });

  it("deletes a listing that was only opened, and the record of it", async () => {
    const userId = await person();
    await saveListings(db, [listing({ sourceId: "opened" })]);
    await recordClick(db, userId, (await real())[0]!.id);
    await seen(46);
    expect(await cleanUp(db)).toMatchObject({ deleted: 1 });
    expect(await db.select().from(jobClicks)).toEqual([]);
  });

  it("deletes AI call records after 90 days and counters after 2", async () => {
    const userId = await person();
    const call = (days: number) => ({ userId, requestId: crypto.randomUUID(), task: "quiz", promptId: "quiz", promptVersion: days, provider: "offline", attempt: 1, status: "ok" as const, latencyMs: 1, createdAt: new Date(Date.now() - days * 86_400_000) });
    await db.insert(llmCalls).values([call(89), call(91)]);
    await db.insert(appRateLimit).values([1, 3].map((days) => ({ key: `day-${days}`, count: 1, windowStart: new Date(Date.now() - days * 86_400_000) })));
    expect(await cleanUp(db)).toMatchObject({ llmCalls: 1, counters: 1 });
    expect((await db.select().from(llmCalls)).map((c) => c.promptVersion)).toEqual([89]);
    expect((await db.select().from(appRateLimit)).map((c) => c.key)).toEqual(["day-1"]);
  });
});
