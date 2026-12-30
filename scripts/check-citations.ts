/**
 * npm run citations:check: whether every source cited in a saved learning path, job match or interview is an item of the
 * knowledge base, of the right kind. The pages leave out an id that is not, so nobody would notice one there.
 *
 * Reads DATABASE_URL_DIRECT in a read-only session. Prints counts and unknown ids only, never whose report it is or what
 * it says. Exits with 1 if an id is unknown.
 */
import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "../src/lib/db/schema";
import { isNeonPooledUrl } from "../src/lib/env-schema";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

type Report = { ids: string[]; createdAt: Date };

async function main() {
  const url = process.env.DATABASE_URL_DIRECT?.trim();
  if (!url) throw new Error("DATABASE_URL_DIRECT is not set.");
  if (isNeonPooledUrl(url)) throw new Error("DATABASE_URL_DIRECT is Neon's pooled string (host contains -pooler). Use the direct one.");
  const pool = new pg.Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 15_000, options: "-c default_transaction_read_only=on" });
  pool.on("error", () => {});
  const db = drizzle(pool, { schema });
  const { skillGapReports: paths, jobMatches: matches, interviewSessions: interviews, knowledgeItems: items } = schema;
  try {
    const [known, savedPaths, savedMatches, savedInterviews] = await Promise.all([
      db.select({ id: items.id, kind: items.kind, url: items.url }).from(items),
      db.select({ result: paths.result, createdAt: paths.createdAt }).from(paths),
      db.select({ result: matches.result, createdAt: matches.createdAt }).from(matches),
      db.select({ ids: interviews.questionIds, createdAt: interviews.createdAt }).from(interviews),
    ]);
    const byId = new Map(known.map((k) => [k.id, k]));
    const groups: [string, "resource" | "question", Report[]][] = [
      // Reports from before citations have { title, kind } objects instead of ids, shown without a link.
      ["learning paths", "resource", savedPaths.map((r) => ({ createdAt: r.createdAt, ids: r.result.roadmap.flatMap((p) => p.resources.filter((x) => typeof x === "string")) }))],
      ["job matches", "resource", savedMatches.map((r) => ({ createdAt: r.createdAt, ids: r.result.resources?.map((x) => x.resource) ?? [] }))],
      ["interviews", "question", savedInterviews],
    ];
    let unknown = 0;
    for (const [name, kind, reports] of groups) {
      const citing = reports.filter((r) => r.ids.length);
      const ids = citing.flatMap((r) => r.ids);
      const bad = ids.filter((id) => byId.get(id)?.kind !== kind || (kind === "resource" && !byId.get(id)!.url?.startsWith("https://")));
      unknown += bad.length;
      const latest = citing.map((r) => r.createdAt.toISOString()).sort().at(-1);
      console.log(`${bad.length ? "FAIL" : "ok  "} ${name}: ${reports.length} saved, ${citing.length} with citations${latest ? ` (latest ${latest})` : ""}; ${ids.length} citations of ${new Set(ids).size} items, ${bad.length} unknown${bad.length ? `: ${[...new Set(bad)].join(", ")}` : ""}`);
    }
    return unknown;
  } finally {
    await pool.end();
  }
}

main().then(
  (unknown) => process.exit(unknown ? 1 : 0),
  (err: unknown) => {
    // A database error can name the host, so only its code is printed.
    const code = ((err as { cause?: { code?: string } })?.cause ?? (err as { code?: string }))?.code;
    console.error(code ? `Database error ${code}` : err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
