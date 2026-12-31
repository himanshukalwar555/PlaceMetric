/**
 * npm run jobs:sync              dry run: read the company boards and show what would be kept, and the JSearch
 *                                searches that are next; writes nothing and spends no JSearch request
 * npm run jobs:sync -- --apply   sync DATABASE_URL_DIRECT: update the listings, clean up, embed new and changed ones with
 *                                Cloudflare Workers AI, and once a week take the market snapshot
 *
 * GitHub Actions runs it twice a day (.github/workflows/sync-jobs.yml). It exits with 1 if any source failed.
 */
import { appendFileSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { createEmbedder } from "../src/lib/ai/embeddings";
import type { Database } from "../src/lib/db";
import * as schema from "../src/lib/db/schema";
import { DEFAULT_EMBEDDING_MODEL, isNeonPooledUrl } from "../src/lib/env-schema";
import { BOARDS, BOARD_SOURCES } from "../src/lib/jobs/boards";
import { searchText } from "../src/lib/jobs/sources";
import { errorCode, plannedSearches, readBoards, syncJobs, type SourceReport } from "../src/lib/jobs/sync";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

/** Any number, as long as nothing else locks it. */
const LOCK = 7_270_001;

const row = (r: SourceReport) => [r.source, r.errors.length ? "FAILED" : "ok", r.queries, r.fetched, r.kept, r.inserted, r.updated];
const HEAD = ["source", "status", "requests", "fetched", "kept", "new", "refreshed"];

function print(sources: SourceReport[], extra: string[], errors: string[]) {
  for (const line of [HEAD, ...sources.map(row)]) console.log(line.map((cell) => String(cell).padEnd(11)).join(""));
  for (const line of extra) console.log(line);
  // In GitHub Actions, `::error::` puts the line on the page of the run.
  for (const e of errors) console.error(process.env.GITHUB_ACTIONS ? `::error::${e}` : `\x1b[31m${e}\x1b[0m`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const table = [HEAD, HEAD.map(() => "---"), ...sources.map(row)].map((cells) => `| ${cells.join(" | ")} |`);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${[...table, "", ...extra, ...errors.map((e) => `- **${e}**`)].join("\n")}\n`);
  }
}

async function main() {
  const apply = process.argv.includes("--apply");
  const url = process.env.DATABASE_URL_DIRECT?.trim();
  if (!url) throw new Error("DATABASE_URL_DIRECT is not set. The sync uses Neon's direct (non-pooled) connection string.");
  if (isNeonPooledUrl(url)) throw new Error("DATABASE_URL_DIRECT is Neon's pooled string (host contains -pooler). Use the direct one.");

  // One connection, because the lock belongs to it.
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000, keepAlive: true });
  // Without a listener, a connection that drops between two queries would crash the process.
  client.on("error", () => {});
  await client.connect();
  const db = drizzle(client, { schema }) as unknown as Database;
  try {
    if (!apply) {
      await client.query("set default_transaction_read_only = on");
      const reports: SourceReport[] = [];
      for (const source of BOARD_SOURCES) {
        const report: SourceReport = { source, queries: 0, fetched: 0, kept: 0, inserted: 0, updated: 0, errors: [] };
        await readBoards(BOARDS.filter((b) => b.source === source), report, {});
        reports.push(report);
      }
      const next = (await plannedSearches(db)).map(searchText);
      print(reports, [`JSearch, next: ${next.join("; ") || "nothing, the daily cap is reached"}`, "", "Dry run: nothing was changed. Re-run with --apply to sync."], reports.flatMap((r) => r.errors));
      return reports.every((r) => !r.errors.length);
    }
    const lock = await client.query<{ ok: boolean }>("select pg_try_advisory_lock($1) as ok", [LOCK]);
    if (!lock.rows[0]?.ok) throw new Error("Another sync is running.");
    const embedder = createEmbedder(
      { CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID?.trim(), CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN?.trim(), EMBEDDING_MODEL: process.env.EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL },
      schema.EMBEDDING_DIMENSIONS,
    );
    const { sources, recheck, cleanup, snapshot, vectors, errors } = await syncJobs(db, { jsearchKey: process.env.JSEARCH_API_KEY?.trim(), embedder });
    if (!embedder) errors.push("vectors: CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not set");
    const done = cleanup ? `Cleanup: ${cleanup.closed} listings closed, ${cleanup.deleted} deleted, ${cleanup.llmCalls} AI call records, ${cleanup.counters} rate limit counters and ${cleanup.conversations} coach conversations deleted.` : "Cleanup did not finish.";
    const checked = recheck ? `Recheck: ${recheck.closed} listings closed and ${recheck.salaries} salaries removed under the current rules.` : "Recheck did not finish.";
    const market = !snapshot ? "Market snapshot was not taken." : snapshot.rows ? `Market snapshot for the week of ${snapshot.week}: ${snapshot.openings} openings in ${snapshot.rows} rows.` : `Market snapshot for the week of ${snapshot.week}: nothing to add.`;
    const embedded = vectors ? `Vectors: ${vectors.embedded} new or changed listings embedded.` : "Vectors were not made.";
    print(sources, [checked, done, market, embedded], errors);
    return !errors.length;
  } finally {
    await client.end();
  }
}

main().then(
  (ok) => process.exit(ok ? 0 : 1),
  (err: unknown) => {
    // Our own messages are safe to print. A database error can name the host, so only its code is.
    const own = err instanceof Error && err.constructor === Error && !("code" in err);
    print([], [], [`Sync failed: ${own ? err.message : errorCode(err)}`]);
    process.exit(1);
  },
);
