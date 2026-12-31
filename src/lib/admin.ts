/**
 * What the admin page counts: AI requests and job syncs. It reads only `llm_calls` and `job_sync_runs`, and returns
 * totals: never a user id, a name or anything that a person wrote.
 */
import { and, count, desc, gte, isNotNull, like, max, ne, sql } from "drizzle-orm";
import type { Database } from "./db";
import { jobSyncRuns as runs, llmCalls as calls } from "./db/schema";
import type { AIProviderName } from "./env-schema";
import { BOARD_SOURCES } from "./jobs/boards";

export const RANGES = [1, 7, 30, 90] as const;
/** Groq's free plan, for each model and for the whole app. */
export const GROQ_DAILY_REQUESTS = 100;
export const GROQ_DAILY_TOKENS = 200_000;
/** Two syncs a day are planned, and GitHub can start one hours late. */
export const SYNC_OVERDUE_HOURS = 24;
const LAST_RUNS = 24;

const HOUR = 3_600_000;
const ago = (now: Date, hours: number) => new Date(+now - hours * HOUR);
const n = (value: ReturnType<typeof sql>) => sql<number>`(${value})::int`;
const having = (condition: ReturnType<typeof sql>) => n(sql`count(*) filter (where ${condition})`);
const day = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);

export type Answerer = AIProviderName | "offline";

/** One row for each request, whatever number of attempts it took. The last one that worked gave the answer. */
const requestsSince = (db: Database, since: Date) =>
  db
    .select({
      task: sql<string>`min(${calls.task})`.as("request_task"),
      day: sql<string>`to_char(min(${calls.createdAt}) at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`.as("day"),
      answeredBy: sql<Answerer | null>`(array_agg(${calls.provider} order by ${calls.createdAt} desc) filter (where ${calls.status} = 'ok'))[1]`.as("answered_by"),
      repaired: sql<boolean>`bool_or(${calls.attempt} = 2)`.as("repaired"),
      ms: sql<number>`sum(${calls.latencyMs})`.as("ms"),
    })
    .from(calls)
    .where(gte(calls.createdAt, since))
    .groupBy(calls.requestId)
    .as("requests");

export async function aiStats(db: Database, days: (typeof RANGES)[number], now = new Date()) {
  const since = ago(now, days * 24);
  const r = requestsSince(db, since);
  const p95 = sql<number | null>`percentile_cont(0.95) within group (order by ${r.ms})::int`;
  const speed = (share: number) => sql<number | null>`(percentile_cont(${sql.raw(String(share))}) within group (order by ${calls.latencyMs}) filter (where ${calls.status} = 'ok'))::int`;
  const [total, answeredBy, tasks, perDay, models, failures] = await Promise.all([
    db.select({ requests: count(), repaired: having(sql`${r.repaired}`), p95 }).from(r),
    db.select({ provider: r.answeredBy, requests: count() }).from(r).groupBy(r.answeredBy),
    db.select({ task: r.task, requests: count(), offline: having(sql`${r.answeredBy} = 'offline'`), repaired: having(sql`${r.repaired}`), p95 }).from(r).groupBy(r.task).orderBy(sql`2 desc, 1`),
    db.select({ day: r.day, requests: count() }).from(r).groupBy(r.day),
    db
      .select({
        provider: sql<AIProviderName>`${calls.provider}`,
        model: sql<string>`${calls.model}`,
        attempts: count(),
        ok: having(sql`${calls.status} = 'ok'`),
        invalid: having(sql`${calls.status} = 'invalid_output'`),
        limited: having(sql`${calls.status} = 'rate_limited'`),
        failed: having(sql`${calls.status} in ('timeout', 'model_gone', 'error')`),
        p50: speed(0.5),
        p95: speed(0.95),
      })
      .from(calls)
      .where(and(gte(calls.createdAt, since), isNotNull(calls.model)))
      .groupBy(calls.provider, calls.model)
      .orderBy(calls.provider, calls.model),
    db
      .select({ model: sql<string>`${calls.model}`, status: calls.status, code: calls.errorCode, times: count() })
      .from(calls)
      .where(and(gte(calls.createdAt, since), ne(calls.status, "ok"), isNotNull(calls.model)))
      .groupBy(calls.model, calls.status, calls.errorCode)
      .orderBy(sql`4 desc, 1, 3`)
      .limit(10),
  ]);
  const byDay = new Map(perDay.map((d) => [d.day, d.requests]));
  return {
    ...total[0]!,
    /** `null` is a request that nothing answered, such as a chat that broke off. */
    answeredBy: answeredBy.sort((a, b) => b.requests - a.requests),
    tasks,
    models,
    failures,
    /** Every day in India since the first with a request, days without one included. */
    perDay: Array.from({ length: days + 1 }, (_, i) => day(ago(now, (days - i) * 24)))
      .map((d) => ({ day: d, requests: byDay.get(d) ?? 0 }))
      .filter((d) => perDay.some((p) => p.day <= d.day)),
  };
}

/**
 * Requests to each Groq model in the last 24 hours, counted by this database only: probes and other uses of the same
 * key are not in it. A refused request does not count towards Groq's limit.
 */
export async function groqUse(db: Database, configured: string[], now = new Date()) {
  const rows = await db
    .select({ model: sql<string>`${calls.model}`, requests: having(sql`${calls.status} <> 'rate_limited'`), refused: having(sql`${calls.status} = 'rate_limited'`), tokens: n(sql`coalesce(sum(${calls.inputTokens}), 0) + coalesce(sum(${calls.outputTokens}), 0)`) })
    .from(calls)
    .where(and(gte(calls.createdAt, ago(now, 24)), like(calls.provider, "groq-%"), isNotNull(calls.model)))
    .groupBy(calls.model);
  const used = new Map(rows.map((r) => [r.model, r]));
  return [...new Set([...configured, ...used.keys()])].map((model) => used.get(model) ?? { model, requests: 0, refused: 0, tokens: 0 });
}

export async function syncStats(db: Database, now = new Date()) {
  const sources = [...BOARD_SOURCES, "jsearch"] as const;
  const month = sql`date_trunc('month', ${now.toISOString()}::timestamptz at time zone 'utc') at time zone 'utc'`;
  const today = sql`date_trunc('day', ${now.toISOString()}::timestamptz at time zone 'utc') at time zone 'utc'`;
  const [last, good, jsearch] = await Promise.all([
    db
      .select({ id: runs.id, source: runs.source, status: runs.status, startedAt: runs.startedAt, finishedAt: runs.finishedAt, queries: runs.queries, fetched: runs.fetched, inserted: runs.inserted, updated: runs.updated, error: runs.error })
      .from(runs)
      .orderBy(desc(runs.startedAt))
      .limit(LAST_RUNS),
    db.select({ source: runs.source, at: max(runs.finishedAt) }).from(runs).where(sql`${runs.status} = 'ok'`).groupBy(runs.source),
    db
      .select({ month: n(sql`coalesce(sum(${runs.queries}) filter (where ${runs.startedAt} >= ${month}), 0)`), today: n(sql`coalesce(sum(${runs.queries}) filter (where ${runs.startedAt} >= ${today}), 0)`) })
      .from(runs)
      .where(sql`${runs.source} = 'jsearch'`),
  ]);
  const lastGood = sources.map((source) => ({ source, at: good.find((g) => g.source === source)?.at ?? null }));
  return { runs: last, jsearch: jsearch[0]!, overdue: lastGood.filter(({ at }) => !at || at < ago(now, SYNC_OVERDUE_HOURS)) };
}
