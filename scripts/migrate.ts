/**
 * npm run db:migrate              dry run: show the target and each pending migration's SQL; changes nothing
 * npm run db:migrate -- --apply   apply the pending migrations
 *
 * When GITHUB_OUTPUT is set (GitHub Actions), it also writes `pending=<count>` there.
 *
 * Uses DATABASE_URL_DIRECT (Neon's direct, non-pooled connection). The app never
 * migrates a remote database itself; this script, run on purpose, is the only way.
 */
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { isNeonPooledUrl } from "../src/lib/env-schema";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

const FOLDER = path.join(process.cwd(), "drizzle");
type Journal = { entries: { idx: number; when: number; tag: string }[] };

function fail(message: string): never {
  console.error(`\x1b[31m${message}\x1b[0m`);
  process.exit(1);
}

async function lastApplied(client: pg.Client) {
  const exists = await client.query<{ t: string | null }>("select to_regclass('drizzle.__drizzle_migrations')::text as t");
  if (!exists.rows[0]?.t) return { count: 0, lastWhen: null as number | null };
  const r = await client.query<{ n: number; last: string | null }>("select count(*)::int as n, max(created_at)::text as last from drizzle.__drizzle_migrations");
  return { count: r.rows[0]?.n ?? 0, lastWhen: r.rows[0]?.last ? Number(r.rows[0].last) : null };
}

function statements(tag: string) {
  return readFileSync(path.join(FOLDER, `${tag}.sql`), "utf8")
    .split("--> statement-breakpoint")
    .map((s) => s.split("\n").filter((l) => !l.trim().startsWith("--")).join(" ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

async function main() {
  const apply = process.argv.includes("--apply");
  const url = process.env.DATABASE_URL_DIRECT?.trim();
  if (!url) fail("DATABASE_URL_DIRECT is not set. Migrations use Neon's direct (non-pooled) connection string.");
  if (isNeonPooledUrl(url)) fail("DATABASE_URL_DIRECT is Neon's pooled string (host contains -pooler). Use the direct one.");

  const journal = JSON.parse(readFileSync(path.join(FOLDER, "meta", "_journal.json"), "utf8")) as Journal;
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    const { rows } = await client.query<{ db: string }>("select current_database() as db");
    console.log(`Target:  ${new URL(url).hostname} / ${rows[0]?.db}`);
    const before = await lastApplied(client);
    // Same rule as drizzle's migrator: a migration is pending if it is newer than the last one applied.
    const pending = journal.entries.filter((e) => before.lastWhen === null || e.when > before.lastWhen);
    // In GitHub Actions, expose the count so the workflow can gate the migrate job on it.
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `pending=${pending.length}\n`);
    console.log(`Applied: ${before.count} of ${journal.entries.length}`);
    if (!pending.length) {
      console.log("Pending: none. The database is up to date.");
      return;
    }
    console.log(`Pending: ${pending.length}`);
    for (const m of pending) {
      console.log(`  ${m.tag}`);
      for (const s of statements(m.tag)) console.log(`    ${s.length > 150 ? `${s.slice(0, 147)}...` : s}`);
    }
    if (!apply) {
      console.log("\nDry run: nothing was changed. Re-run with --apply to apply these migrations.");
      return;
    }
    await migrate(drizzle(client), { migrationsFolder: FOLDER });
    const after = await lastApplied(client);
    console.log(`\nApplied ${after.count - before.count} migration(s). Now at ${after.count} of ${journal.entries.length}.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => fail(`Migration failed: ${err instanceof Error ? err.message : String(err)}`));
