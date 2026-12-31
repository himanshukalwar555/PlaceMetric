/**
 * One sync: the company boards, then JSearch within its daily cap, then the cleanup. Each source has its own row in
 * `job_sync_runs`, and one that fails does not stop the others. The first run of a week also takes the market snapshot,
 * and every run embeds new and changed listings for Best match. Run by scripts/sync-jobs.ts, which makes sure that
 * two never run at once.
 */
import { and, eq, getTableColumns, gte, inArray, lt, ne, notExists, sql } from "drizzle-orm";
import { ROLES } from "../analysis/taxonomy";
import type { Embedder } from "../ai/embeddings";
import type { Database } from "../db";
import { jobApplications, jobs, jobSyncRuns, llmCalls, profiles } from "../db/schema";
import { deleteStaleConversations } from "../coach/store";
import { deleteOldCounters } from "../limits";
import { LOCATION_OPTIONS } from "../profile/rules";
import { BOARDS, BOARD_SOURCES, type Board } from "./boards";
import { embedJobs, type Embedded } from "./match";
import { agreesWithPay, isAbroad, isPlaceholder, PLAUSIBLE_LPA, roleForTitle, type Listing } from "./normalise";
import { takeSnapshot, type Snapshot } from "./snapshot";
import { fetchBoard, searchJsearch, searchText, SourceError, type Search } from "./sources";

type Source = Listing["source"];

/** Requests of the free plan. */
export const JSEARCH_MONTHLY_QUOTA = 200;
/** Four fifths of it over 31 days leaves some for `doctor --jsearch`. */
export const JSEARCH_DAILY_CAP = Math.floor((JSEARCH_MONTHLY_QUOTA * 0.8) / 31);
/** Half the day's requests, rounded up, so that the second run of the day has some left. */
const JSEARCH_PER_RUN = Math.ceil(JSEARCH_DAILY_CAP / 2);

const CLOSE_AFTER_DAYS = 14;
const DELETE_AFTER_DAYS = 45;
const KEEP_LLM_CALLS_DAYS = 90;

const daysAgo = (days: number) => sql`now() - make_interval(days => ${days})`;

/** Safe to store and to print in a public log: never the message, which can quote a request or a row. */
export function errorCode(err: unknown): string {
  if (err instanceof SourceError) return err.code;
  const cause = err instanceof Error ? ((err.cause as { code?: unknown } | undefined)?.code ?? (err as { code?: unknown }).code) : undefined;
  if (typeof cause === "string" && /^\w{1,40}$/.test(cause)) return `database_${cause}`;
  return err instanceof Error ? err.name : "unknown";
}

// ── JSearch: what to search for ──────────────────────────────────────────────

/** Every role in every city once: roles that people chose come first, the most chosen at the top. */
export function searchOrder(wanted: string[]): Search[] {
  const roles = ROLES.map((r) => r.title);
  const chosen = wanted.filter((r) => roles.includes(r));
  const rest = roles.filter((r) => !chosen.includes(r));
  return [chosen, rest].flatMap((group) => LOCATION_OPTIONS.flatMap((city) => group.map((role) => ({ role, city }))));
}

/** The searches of this run. The number of requests ever sent says how far the rotation has come. */
export async function plannedSearches(db: Database): Promise<Search[]> {
  const today = sql`date_trunc('day', now() at time zone 'utc') at time zone 'utc'`;
  const [count] = await db
    .select({ all: sql<number>`coalesce(sum(${jobSyncRuns.queries}), 0)::int`, today: sql<number>`coalesce(sum(${jobSyncRuns.queries}) filter (where ${gte(jobSyncRuns.startedAt, today)}), 0)::int` })
    .from(jobSyncRuns)
    .where(eq(jobSyncRuns.source, "jsearch"));
  const role = sql<string>`unnest(${profiles.targetRoles})`;
  // Only the names of the roles leave the database, never whose they are.
  const wanted = await db.select({ role: role.as("role"), n: sql<number>`count(*)::int`.as("n") }).from(profiles).groupBy(sql`1`).orderBy(sql`2 desc, 1`);
  const order = searchOrder(wanted.map((w) => w.role));
  const left = Math.max(0, Math.min(JSEARCH_PER_RUN, JSEARCH_DAILY_CAP - count!.today));
  return Array.from({ length: left }, (_, i) => order[(count!.all + i) % order.length]!);
}

// ── Writing listings ─────────────────────────────────────────────────────────

const BATCH = 100;

/** Adds new listings and refreshes known ones, which also opens a closed one again. */
export async function saveListings(db: Database, listings: Listing[]) {
  const columns = getTableColumns(jobs);
  const kept = ["id", "source", "sourceId", "postedAt", "firstSeenAt", "lastSeenAt", "isActive"];
  const refresh = Object.fromEntries(Object.entries(columns).filter(([name]) => !kept.includes(name)).map(([name, column]) => [name, sql.raw(`excluded."${column.name}"`)]));
  // One statement cannot write the same row twice.
  const rows = [...new Map(listings.map((l) => [l.sourceId, l])).values()];
  const result = { inserted: 0, updated: 0 };
  for (let i = 0; i < rows.length; i += BATCH) {
    // The two groups differ in whether the source knows the date: without one, the stored date stays.
    for (const dated of [true, false]) {
      const batch = rows.slice(i, i + BATCH).filter((l) => (l.postedAt !== null) === dated);
      if (!batch.length) continue;
      const written = await db
        .insert(jobs)
        .values(batch.map(({ postedAt, ...l }) => (postedAt ? { ...l, postedAt } : l)))
        .onConflictDoUpdate({
          target: [jobs.source, jobs.sourceId],
          set: { ...refresh, ...(dated && { postedAt: sql`excluded."posted_at"` }), lastSeenAt: sql`now()`, isActive: true },
        })
        // xmax is 0 only in a row that this statement added.
        .returning({ isNew: sql<boolean>`(xmax = 0)` });
      const added = written.filter((w) => w.isNew).length;
      result.inserted += added;
      result.updated += written.length - added;
    }
  }
  return result;
}

/** JSearch repeats what the boards have, and lists one opening once per site. The board wins, then the listing we already have. */
async function withoutKnown(db: Database, listings: Listing[]) {
  if (!listings.length) return [];
  const open = await db
    .select({ key: jobs.dedupeKey, source: jobs.source, sourceId: jobs.sourceId })
    .from(jobs)
    .where(and(eq(jobs.isActive, true), ne(jobs.source, "demo"), inArray(jobs.dedupeKey, listings.map((l) => l.dedupeKey))));
  const owner = new Map<string, string>();
  for (const j of open) if (j.source !== "jsearch" || !owner.has(j.key)) owner.set(j.key, j.source === "jsearch" ? j.sourceId : "board");
  return listings.filter((l) => {
    if (!owner.has(l.dedupeKey)) owner.set(l.dedupeKey, l.sourceId);
    return owner.get(l.dedupeKey) === l.sourceId;
  });
}

/** Closes a JSearch listing when a board has since published the same opening. */
async function closeRepeats(db: Database) {
  await db.execute(sql`
    update jobs set is_active = false
    where source = 'jsearch' and is_active and exists (
      select 1 from jobs board where board.source in ('greenhouse', 'lever', 'ashby') and board.is_active and board.dedupe_key = jobs.dedupe_key)`);
}

/**
 * Judges the open listings that this run did not refresh by today's rules. The normaliser drops what it no longer accepts,
 * which would otherwise leave the stored row open, and a JSearch listing may never come up in a search again.
 */
export async function recheckStored(db: Database, since: Date) {
  const rows = await db
    .select({ id: jobs.id, title: jobs.title, description: jobs.description, type: jobs.type, min: jobs.salaryMinLpa, max: jobs.salaryMaxLpa })
    .from(jobs)
    .where(and(eq(jobs.isActive, true), ne(jobs.source, "demo"), lt(jobs.lastSeenAt, since)));
  const unfit = rows.filter((j) => !roleForTitle(j.title) || isPlaceholder(j.description) || isAbroad(j.title, j.description));
  const implausible = (n: number | null) => n !== null && (n < PLAUSIBLE_LPA.min || n > PLAUSIBLE_LPA.max);
  const mispaid = rows.filter((j) => (j.min !== null || j.max !== null) && (j.type === "contract" || implausible(j.min) || implausible(j.max) || !agreesWithPay(`${j.title}\n${j.description}`)));
  if (unfit.length) await db.update(jobs).set({ isActive: false }).where(inArray(jobs.id, unfit.map((j) => j.id)));
  if (mispaid.length) await db.update(jobs).set({ salaryMinLpa: null, salaryMaxLpa: null }).where(inArray(jobs.id, mispaid.map((j) => j.id)));
  return { closed: unfit.length, salaries: mispaid.length };
}

// ── Cleanup ──────────────────────────────────────────────────────────────────

/** Deletes listings not seen for 45 days, but never one in anyone's tracker, whatever its status there. */
async function deleteOldJobs(db: Database) {
  const tracked = db.select({ one: sql`1` }).from(jobApplications).where(eq(jobApplications.jobId, jobs.id));
  return db.transaction(async (tx) => {
    // Locked first and checked again in a second statement, so that someone saving a job right now keeps it.
    const old = await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(and(ne(jobs.source, "demo"), lt(jobs.lastSeenAt, daysAgo(DELETE_AFTER_DAYS)), notExists(tracked)))
      .for("update", { skipLocked: true });
    if (!old.length) return 0;
    return (await tx.delete(jobs).where(and(inArray(jobs.id, old.map((j) => j.id)), notExists(tracked))).returning({ id: jobs.id })).length;
  });
}

export type Cleanup = { closed: number; deleted: number; llmCalls: number; counters: number; conversations: number };

export async function cleanUp(db: Database): Promise<Cleanup> {
  const closed = await db
    .update(jobs)
    .set({ isActive: false })
    .where(and(eq(jobs.isActive, true), ne(jobs.source, "demo"), lt(jobs.lastSeenAt, daysAgo(CLOSE_AFTER_DAYS))))
    .returning({ id: jobs.id });
  const deleted = await deleteOldJobs(db);
  const calls = await db.delete(llmCalls).where(lt(llmCalls.createdAt, daysAgo(KEEP_LLM_CALLS_DAYS))).returning({ id: llmCalls.id });
  return { closed: closed.length, deleted, llmCalls: calls.length, counters: await deleteOldCounters(db), conversations: await deleteStaleConversations(db) };
}

// ── The run ──────────────────────────────────────────────────────────────────

export type SourceReport = { source: Source; queries: number; fetched: number; kept: number; inserted: number; updated: number; errors: string[] };
export type SyncReport = { sources: SourceReport[]; recheck: { closed: number; salaries: number } | null; cleanup: Cleanup | null; snapshot: Snapshot | null; vectors: Embedded | null; errors: string[] };

type Options = { fetch?: typeof fetch; jsearchKey?: string; boards?: Board[]; retryAfterMs?: number[]; embedder?: Embedder | null };

const AT_ONCE = 4;

/** Runs one source and records how it went, whatever happens. */
async function record(db: Database, source: Source, work: (report: SourceReport, runId: string) => Promise<void>): Promise<SourceReport> {
  const report: SourceReport = { source, queries: 0, fetched: 0, kept: 0, inserted: 0, updated: 0, errors: [] };
  try {
    // Only one sync runs at a time, so a run that is still open was cut off.
    await db.update(jobSyncRuns).set({ status: "failed", finishedAt: sql`now()`, error: "interrupted" }).where(and(eq(jobSyncRuns.source, source), eq(jobSyncRuns.status, "running")));
    const [run] = await db.insert(jobSyncRuns).values({ source }).returning({ id: jobSyncRuns.id });
    try {
      await work(report, run!.id);
    } catch (err) {
      report.errors.push(errorCode(err));
    }
    const { queries, fetched, inserted, updated, errors } = report;
    await db
      .update(jobSyncRuns)
      .set({ status: errors.length ? "failed" : "ok", finishedAt: sql`now()`, queries, fetched, inserted, updated, error: errors.join("; ") || null })
      .where(eq(jobSyncRuns.id, run!.id));
  } catch (err) {
    report.errors.push(errorCode(err));
  }
  return report;
}

/** Reads all boards of one source, a few at a time. A board that fails is reported and the others still count. */
export async function readBoards(boards: Board[], report: SourceReport, options: Options): Promise<Listing[]> {
  const queue = [...boards];
  const found: Listing[] = [];
  const worker = async () => {
    for (let board = queue.shift(); board; board = queue.shift()) {
      report.queries++;
      try {
        const { total, listings, unreadable } = await fetchBoard(board, options.fetch, options.retryAfterMs);
        report.fetched += total;
        report.kept += listings.length;
        found.push(...listings);
        if (unreadable) report.errors.push(`${board.token}: ${unreadable} of ${total} unreadable`);
      } catch (err) {
        report.errors.push(`${board.token}: ${errorCode(err)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return found;
}

async function syncJsearch(db: Database, report: SourceReport, runId: string, { fetch, jsearchKey }: Options) {
  if (!jsearchKey) throw new SourceError("JSEARCH_API_KEY_missing");
  const found: Listing[] = [];
  for (const search of await plannedSearches(db)) {
    // Counted before it is sent, so that a run that is cut off still uses up the cap.
    report.queries++;
    await db.update(jobSyncRuns).set({ queries: report.queries }).where(eq(jobSyncRuns.id, runId));
    try {
      const { total, listings, unreadable } = await searchJsearch(search, jsearchKey, fetch);
      report.fetched += total;
      found.push(...listings);
      if (unreadable) report.errors.push(`"${searchText(search)}": ${unreadable} of ${total} unreadable`);
    } catch (err) {
      // The next request would most likely fail too, and each one costs quota.
      report.errors.push(`"${searchText(search)}": ${errorCode(err)}`);
      break;
    }
  }
  report.kept = found.length;
  Object.assign(report, await saveListings(db, await withoutKnown(db, found)));
}

export async function syncJobs(db: Database, options: Options = {}): Promise<SyncReport> {
  // The database's clock, because `last_seen_at` uses it.
  const { rows } = (await db.execute(sql`select now() as now`)) as unknown as { rows: { now: string | Date }[] };
  const started = new Date(rows[0]!.now);
  const result: SyncReport = { sources: [], recheck: null, cleanup: null, snapshot: null, vectors: null, errors: [] };
  for (const source of BOARD_SOURCES) {
    const boards = (options.boards ?? BOARDS).filter((b) => b.source === source);
    result.sources.push(await record(db, source, async (report) => void Object.assign(report, await saveListings(db, await readBoards(boards, report, options)))));
  }
  result.sources.push(await record(db, "jsearch", (report, runId) => syncJsearch(db, report, runId, options)));
  try {
    await closeRepeats(db);
    result.recheck = await recheckStored(db, started);
    result.cleanup = await cleanUp(db);
  } catch (err) {
    result.errors.push(`cleanup: ${errorCode(err)}`);
  }
  // Only after a full cleanup, so that no listing is counted that should be closed; the next run tries again. A source that
  // failed does not matter, because its listings stay open.
  if (result.cleanup) {
    try {
      result.snapshot = await takeSnapshot(db);
    } catch (err) {
      result.errors.push(`snapshot: ${errorCode(err)}`);
    }
  }
  // Last, because it needs another service. Without a vector, Best match ranks a listing by its skills until the next run.
  if (options.embedder) {
    try {
      result.vectors = await embedJobs(db, options.embedder);
      if (result.vectors.missing) result.errors.push(`vectors: ${result.vectors.missing} listings have none yet`);
    } catch (err) {
      result.errors.push(`vectors: ${errorCode(err)}`);
    }
  }
  result.errors.unshift(...result.sources.flatMap((s) => s.errors.map((e) => `${s.source}: ${e}`)));
  return result;
}
