/**
 * npm run knowledge:sync              dry run: show what would change in DATABASE_URL_DIRECT; writes nothing, embeds nothing
 * npm run knowledge:sync -- --apply   copy /knowledge into it and embed new and changed texts with Cloudflare Workers AI
 *
 * GitHub Actions runs it after each merge. It exits with 1 if a text has no vector, although search still finds that
 * text by its words: running it again fills in the vector.
 */
import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { createEmbedder } from "../src/lib/ai/embeddings";
import type { Database } from "../src/lib/db";
import * as schema from "../src/lib/db/schema";
import { DEFAULT_EMBEDDING_MODEL, isNeonPooledUrl } from "../src/lib/env-schema";
import { loadKnowledge } from "../src/lib/knowledge/load";
import { planSync, syncKnowledge, type SyncPlan } from "../src/lib/knowledge/sync";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

const describe = (p: SyncPlan) => `${p.items} items in ${p.chunks} texts: ${p.changed} new or changed, ${p.toEmbed} to embed, ${p.removed.length} to remove${p.removed.length ? ` (${p.removed.join(", ")})` : ""}`;

async function main() {
  const { knowledge, problems } = loadKnowledge();
  if (problems.length) throw new Error(`The files have ${problems.length} problems; see npm run knowledge:check -- --offline.`);
  const url = process.env.DATABASE_URL_DIRECT?.trim();
  if (!url) throw new Error("DATABASE_URL_DIRECT is not set. The sync uses Neon's direct (non-pooled) connection string.");
  if (isNeonPooledUrl(url)) throw new Error("DATABASE_URL_DIRECT is Neon's pooled string (host contains -pooler). Use the direct one.");
  const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  const embedder = createEmbedder({ CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID?.trim(), CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN?.trim(), EMBEDDING_MODEL }, schema.EMBEDDING_DIMENSIONS);

  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000, keepAlive: true });
  // Without a listener, a connection that drops between two queries would crash the process.
  client.on("error", () => {});
  await client.connect();
  const db = drizzle(client, { schema }) as unknown as Database;
  try {
    if (!process.argv.includes("--apply")) {
      await client.query("set default_transaction_read_only = on");
      console.log(describe((await planSync(db, knowledge, EMBEDDING_MODEL)).plan));
      console.log("\nDry run: nothing was changed. Re-run with --apply to sync.");
      return;
    }
    const done = await syncKnowledge(db, knowledge, embedder, EMBEDDING_MODEL);
    console.log(describe(done));
    if (done.withoutVector) {
      const why = embedder ? "Cloudflare gave no answer for them" : "CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not set";
      throw new Error(`Saved, but ${done.withoutVector} texts have no vector: ${why}. Until the next run, search finds them by keyword only.`);
    }
  } finally {
    await client.end();
  }
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    // Our own messages are safe to print. A database error can name the host, so only its code is.
    const cause = err instanceof Error && err.cause ? err.cause : err;
    const code = (cause as { code?: string } | null)?.code;
    const message = `Knowledge sync failed: ${code ? `database error ${code}${code === "42P01" ? " (the tables are missing: run the migrations first)" : ""}` : err instanceof Error ? err.message : "unknown"}`;
    console.error(process.env.GITHUB_ACTIONS ? `::error::${message}` : message);
    process.exit(1);
  },
);
