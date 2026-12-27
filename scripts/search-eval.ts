/**
 * npm run search:eval: how often the search of the knowledge base finds the right answers of search-eval-inputs.ts, by
 * keyword, by vector and with both. About half a minute.
 *
 * Reads DATABASE_URL_DIRECT in a read-only session, so the tables must hold the present files (npm run knowledge:sync),
 * and embeds 100 short invented queries. Writes to .data/search-eval.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { createEmbedder } from "../src/lib/ai/embeddings";
import type { Database } from "../src/lib/db";
import * as schema from "../src/lib/db/schema";
import { DEFAULT_EMBEDDING_MODEL, isNeonPooledUrl } from "../src/lib/env-schema";
import { loadKnowledge } from "../src/lib/knowledge/load";
import { searchKeywords, searchKnowledge, searchVectors } from "../src/lib/knowledge/search";
import { planSync } from "../src/lib/knowledge/sync";
import { EVAL_QUERIES, type EvalQuery } from "./search-eval-inputs";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

const WAYS = ["keyword", "vector", "hybrid"] as const;
type Way = (typeof WAYS)[number];
type Row = EvalQuery & { found: Record<Way, string[]> };

/** The share of right answers in the first `k`; with more than `k` right answers, `k` of them are enough. */
const recall = (found: string[], { relevant }: EvalQuery, k: number) => found.slice(0, k).filter((id) => relevant.includes(id)).length / Math.min(k, relevant.length);
/** 1 / the place of the first right answer among the first five. */
const reciprocal = (found: string[], { relevant }: EvalQuery) => {
  const place = found.slice(0, 5).findIndex((id) => relevant.includes(id));
  return place < 0 ? 0 : 1 / (place + 1);
};
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const percent = (n: number) => `${(n * 100).toFixed(1)}%`;
const table = (rows: Record<string, string | number>[]) => [Object.keys(rows[0]!), Object.keys(rows[0]!).map(() => "---"), ...rows.map(Object.values)].map((r) => `| ${r.join(" | ")} |`).join("\n");

function report(rows: Row[]) {
  const groups = [...new Set(rows.map((r) => r.group))];
  const score = (way: Way, list: Row[]) => mean(list.map((r) => recall(r.found[way], r, 5)));
  const against = (other: Way) => {
    const diff = rows.map((r) => recall(r.found.hybrid, r, 5) - recall(r.found[other], r, 5));
    return `Hybrid against ${other}, recall@5: better for ${diff.filter((d) => d > 0).length} queries, worse for ${diff.filter((d) => d < 0).length}, the same for ${diff.filter((d) => d === 0).length}`;
  };
  return [
    table(WAYS.map((way) => ({ search: way, "recall@5": percent(score(way, rows)), "recall@1": percent(mean(rows.map((r) => recall(r.found[way], r, 1)))), "MRR@5": mean(rows.map((r) => reciprocal(r.found[way], r))).toFixed(3), "nothing right in 5": rows.filter((r) => !reciprocal(r.found[way], r)).length }))),
    table(groups.map((g) => {
      const list = rows.filter((r) => r.group === g);
      return { "recall@5 for": `${g} (${list.length})`, ...Object.fromEntries(WAYS.map((way) => [way, percent(score(way, list))])) };
    })),
    `${against("keyword")}\n${against("vector")}`,
    `Not all found in the first 5 by hybrid\n${rows.filter((r) => recall(r.found.hybrid, r, 5) < 1).map((r) => `- "${r.query}": missing ${r.relevant.filter((id) => !r.found.hybrid.slice(0, 5).includes(id)).join(", ")}; found ${r.found.hybrid.slice(0, 5).join(", ")} (keyword ${percent(recall(r.found.keyword, r, 5))}, vector ${percent(recall(r.found.vector, r, 5))})`).join("\n")}`,
  ].join("\n\n");
}

async function main() {
  const url = process.env.DATABASE_URL_DIRECT?.trim();
  if (!url) throw new Error("DATABASE_URL_DIRECT is not set.");
  if (isNeonPooledUrl(url)) throw new Error("DATABASE_URL_DIRECT is Neon's pooled string (host contains -pooler). Use the direct one.");
  const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  const embedder = createEmbedder({ CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID?.trim(), CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN?.trim(), EMBEDDING_MODEL }, schema.EMBEDDING_DIMENSIONS);
  if (!embedder) throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not set.");

  const pool = new pg.Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 15_000, options: "-c default_transaction_read_only=on" });
  pool.on("error", () => {});
  const db = drizzle(pool, { schema }) as unknown as Database;
  try {
    const { plan } = await planSync(db, loadKnowledge().knowledge, EMBEDDING_MODEL);
    if (plan.changed || plan.toEmbed || plan.removed.length) throw new Error("The tables do not hold the present files. Run npm run knowledge:sync first.");

    const rows: Row[] = [];
    const queue = EVAL_QUERIES.map((q, i) => ({ q, i }));
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const { q, i } = next;
        // A missing vector would count as a wrong answer, so it stops the measurement instead.
        const vector = (await embedder.query(q.query)) ?? (await embedder.query(q.query));
        if (!vector) throw new Error("Cloudflare did not answer; run it again.");
        const ids = (hits: { id: string }[]) => hits.map((h) => h.id);
        rows[i] = {
          ...q,
          found: {
            keyword: ids(await searchKeywords(db, q)),
            vector: ids(await searchVectors(db, vector, EMBEDDING_MODEL, q)),
            // The function that the app calls, with the same vector.
            hybrid: ids((await searchKnowledge(db, { ...embedder, query: async () => vector }, q)).hits),
          },
        };
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    const text = `${EVAL_QUERIES.length} queries on ${plan.chunks} texts, ${EMBEDDING_MODEL}\n\n${report(rows)}`;
    console.log(text);
    const out = join(".data", "search-eval");
    mkdirSync(out, { recursive: true });
    const file = join(out, `results-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.md`);
    writeFileSync(file, `${text}\n`);
    console.log(`\nWritten to ${file}`);
  } finally {
    await pool.end();
  }
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    // A database error can name the host, so only its code is printed.
    const code = ((err as { cause?: { code?: string } })?.cause ?? (err as { code?: string }))?.code;
    console.error(code ? `Database error ${code}` : err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
