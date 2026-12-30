import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { createEmbedder, type Embedder } from "../src/lib/ai/embeddings";
import type { Database } from "../src/lib/db";
import * as schema from "../src/lib/db/schema";
import { DEFAULT_EMBEDDING_MODEL, isNeonPooledUrl } from "../src/lib/env-schema";
import { loadKnowledge } from "../src/lib/knowledge/load";
import { planSync } from "../src/lib/knowledge/sync";

/** What `search:eval` and `search:tune` share: the measures, and a read-only connection to the tables of Neon. */

type Labelled = { relevant: string[] };

/** The share of right answers in the first `k`; with more than `k` right answers, `k` of them are enough. */
export const recall = (found: string[], { relevant }: Labelled, k: number) => found.slice(0, k).filter((id) => relevant.includes(id)).length / Math.min(k, relevant.length);
/** 1 / the place of the first right answer among the first five. */
export const reciprocal = (found: string[], { relevant }: Labelled) => {
  const place = found.slice(0, 5).findIndex((id) => relevant.includes(id));
  return place < 0 ? 0 : 1 / (place + 1);
};
export const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
export const percent = (n: number) => `${(n * 100).toFixed(1)}%`;
export const table = (rows: Record<string, string | number>[]) => [Object.keys(rows[0]!), Object.keys(rows[0]!).map(() => "---"), ...rows.map(Object.values)].map((r) => `| ${r.join(" | ")} |`).join("\n");

type Search = {
  db: Database;
  embedder: Embedder;
  model: string;
  /** How many texts are in the tables. */
  chunks: number;
  /** Runs `work` for each query with its vector, four at a time, and keeps the order. */
  each<Q extends { query: string }, R>(queries: Q[], work: (query: Q, vector: number[]) => Promise<R>): Promise<R[]>;
};

export async function withSearch(work: (search: Search) => Promise<void>) {
  loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });
  const url = process.env.DATABASE_URL_DIRECT?.trim();
  if (!url) throw new Error("DATABASE_URL_DIRECT is not set.");
  if (isNeonPooledUrl(url)) throw new Error("DATABASE_URL_DIRECT is Neon's pooled string (host contains -pooler). Use the direct one.");
  const model = process.env.EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  const embedder = createEmbedder({ CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID?.trim(), CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN?.trim(), EMBEDDING_MODEL: model }, schema.EMBEDDING_DIMENSIONS);
  if (!embedder) throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not set.");

  const pool = new pg.Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 15_000, options: "-c default_transaction_read_only=on" });
  pool.on("error", () => {});
  const db = drizzle(pool, { schema }) as unknown as Database;
  try {
    const { plan } = await planSync(db, loadKnowledge().knowledge, model);
    if (plan.changed || plan.toEmbed || plan.removed.length) throw new Error("The tables do not hold the present files. Run npm run knowledge:sync first.");
    await work({
      db,
      embedder,
      model,
      chunks: plan.chunks,
      async each<Q extends { query: string }, R>(queries: Q[], run: (query: Q, vector: number[]) => Promise<R>) {
        const out: R[] = [];
        const queue = queries.map((q, i) => ({ q, i }));
        const worker = async () => {
          for (let next = queue.shift(); next; next = queue.shift()) {
            // A missing vector would count as a wrong answer, so it stops the measurement instead.
            const vector = (await embedder.query(next.q.query)) ?? (await embedder.query(next.q.query));
            if (!vector) throw new Error("Cloudflare did not answer; run it again.");
            out[next.i] = await run(next.q, vector);
          }
        };
        await Promise.all(Array.from({ length: 4 }, worker));
        return out;
      },
    });
  } finally {
    await pool.end();
  }
}

export function stop(err: unknown): never {
  // A database error can name the host, so only its code is printed.
  const code = ((err as { cause?: { code?: string } })?.cause ?? (err as { code?: string }))?.code;
  console.error(code ? `Database error ${code}` : err instanceof Error ? err.message : err);
  process.exit(1);
}
