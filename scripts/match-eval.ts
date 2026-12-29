/**
 * npm run match:eval: which openings Best match puts first for the invented resumes of match-eval-inputs.ts, against
 * skills alone and text alone. About a minute the first time; the vectors are then kept in .data/match-eval.
 *
 * Copies the open listings from DATABASE_URL_DIRECT, in a read-only session, into an in-memory database, and runs the
 * app's own search there. Sends the listings and the invented resumes to Cloudflare Workers AI.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { loadEnvConfig } from "@next/env";
import { eq } from "drizzle-orm";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import pg from "pg";
import { createEmbedder, type Embedder } from "../src/lib/ai/embeddings";
import { extractSkills } from "../src/lib/analysis/taxonomy";
import type { Database } from "../src/lib/db";
import * as schema from "../src/lib/db/schema";
import { DEFAULT_EMBEDDING_MODEL, isNeonPooledUrl } from "../src/lib/env-schema";
import { embedJobs, resumeText } from "../src/lib/jobs/match";
import { PAGE_SIZE, searchJobs, type JobFilters } from "../src/lib/jobs/search";
import { MATCH_CASES } from "./match-eval-inputs";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

const OUT = join(".data", "match-eval");
/** Everything open, so that the ranking does the work and not a filter. */
const ALL: JobFilters = { q: "", roles: [], city: null, mode: null, type: null, exp: "any", posted: "any", salary: null, source: null };
/** The resume goes in as a query, as the model means it for searches, or as a document like the listings. */
const WAYS = ["skills", "text (query)", "text (document)", "best match (query)", "best match (document)"] as const;
const FIRST = 10;

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const percent = (n: number) => `${(n * 100).toFixed(0)}%`;
const table = (rows: Record<string, string | number>[]) => [Object.keys(rows[0]!), Object.keys(rows[0]!).map(() => "---"), ...rows.map(Object.values)].map((r) => `| ${r.join(" | ")} |`).join("\n");

/** Keeps the vectors on disk, so that a second run costs nothing. */
function cached(embedder: Embedder): Embedder & { save(): void } {
  const file = join(OUT, `vectors-${embedder.model.replace(/\W+/g, "-")}.json`);
  const store: Record<string, number[]> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const key = (kind: string, text: string) => createHash("sha256").update(`${kind}\n${text}`).digest("hex");
  return {
    model: embedder.model,
    async query(text) {
      const k = key("query", text);
      const found = store[k] ?? (await embedder.query(text));
      if (found) store[k] = found;
      return found;
    },
    async documents(texts) {
      const missing = texts.filter((t) => !store[key("document", t)]);
      (missing.length ? await embedder.documents(missing) : []).forEach((v, i) => v && (store[key("document", missing[i]!)] = v));
      return texts.map((t) => store[key("document", t)] ?? null);
    },
    save: () => writeFileSync(file, JSON.stringify(store)),
  };
}

async function main() {
  const url = process.env.DATABASE_URL_DIRECT?.trim();
  if (!url) throw new Error("DATABASE_URL_DIRECT is not set.");
  if (isNeonPooledUrl(url)) throw new Error("DATABASE_URL_DIRECT is Neon's pooled string (host contains -pooler). Use the direct one.");
  const model = process.env.EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL;
  const real = createEmbedder({ CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID?.trim(), CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN?.trim(), EMBEDDING_MODEL: model }, schema.EMBEDDING_DIMENSIONS);
  if (!real) throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are not set.");
  mkdirSync(OUT, { recursive: true });
  const embedder = cached(real);

  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000, options: "-c default_transaction_read_only=on" });
  client.on("error", () => {});
  await client.connect();
  const listings = await drizzlePg(client).select().from(schema.jobs).where(eq(schema.jobs.isActive, true)).finally(() => client.end());

  const pglite = drizzle(new PGlite({ extensions: { vector } }), { schema });
  await migrate(pglite, { migrationsFolder: "drizzle" });
  const db = pglite as unknown as Database;
  for (let i = 0; i < listings.length; i += 100) await db.insert(schema.jobs).values(listings.slice(i, i + 100));
  const start = Date.now();
  const { embedded, missing } = await embedJobs(db, embedder);
  embedder.save();
  if (missing) throw new Error(`${missing} listings have no vector; run it again.`);
  console.log(`${embedded} listings embedded in ${((Date.now() - start) / 1000).toFixed(0)} s`);

  const [user] = await db.insert(schema.user).values({ name: "Asha Rao", email: "asha@example.com" }).returning();
  const cards = new Map<string, Set<string>>();
  for (const l of listings) cards.set(l.role, (cards.get(l.role) ?? new Set()).add(l.dedupeKey));
  const roleOf = new Map(listings.map((l) => [l.id, l.role]));

  const results: { id: string; way: string; right: number; near: number; top: string[]; ms: number }[] = [];
  for (const c of MATCH_CASES) {
    const text = resumeText(c.text, user!.name);
    const skills = new Set(extractSkills(c.text).map((s) => s.name));
    const vectors = { query: await embedder.query(text), document: (await embedder.documents([text]))[0] };
    if (!vectors.query || !vectors.document) throw new Error("Cloudflare did not answer; run it again.");
    const [resume] = await db.insert(schema.resumes).values({ userId: user!.id, content: c.text }).returning();
    for (const way of WAYS) {
      await db.delete(schema.resumeEmbeddings);
      if (way !== "skills") await db.insert(schema.resumeEmbeddings).values({ resumeId: resume!.id, embeddingModel: model, embedding: way.includes("query") ? vectors.query : vectors.document });
      const began = performance.now();
      // Without any skill, every listing matches equally badly, and only the text decides.
      const page = await searchJobs(db, user!.id, ALL, 1, way.startsWith("text") ? new Set() : skills, { resumeId: resume!.id, model });
      const top = page.groups.slice(0, FIRST).map((g) => g.openings[0]!);
      const share = (roles: string[]) => top.filter((o) => roles.includes(roleOf.get(o.id)!)).length / Math.min(FIRST, roles.reduce((n, r) => n + (cards.get(r)?.size ?? 0), 0));
      results.push({ id: c.id, way, right: share(c.right), near: share([...c.right, ...c.near]), top: top.map((o) => `${o.title} (${o.fit ?? "-"}%)`), ms: performance.now() - began });
    }
  }
  embedder.save();
  const of = (way: string) => results.filter((r) => r.way === way);
  const report = [
    `${MATCH_CASES.length} invented resumes on ${listings.length} open listings, ${model}, first ${FIRST} of a page of ${PAGE_SIZE}`,
    table(WAYS.map((way) => ({ order: way, "right role": percent(mean(of(way).map((r) => r.right))), "right or near role": percent(mean(of(way).map((r) => r.near))), "ms (PGlite)": mean(of(way).map((r) => r.ms)).toFixed(0) }))),
    table(MATCH_CASES.map((c) => ({ "right role, by resume": c.id, ...Object.fromEntries(WAYS.map((way) => [way, percent(of(way).find((r) => r.id === c.id)!.right)])) }))),
    ...MATCH_CASES.map((c) => [`### ${c.id}`, ...WAYS.filter((w) => !w.startsWith("text")).map((way) => `${way}: ${of(way).find((r) => r.id === c.id)!.top.slice(0, 5).join("; ")}`)].join("\n")),
  ].join("\n\n");
  console.log(report);
  const file = join(OUT, `results-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.md`);
  writeFileSync(file, `${report}\n`);
  console.log(`\nWritten to ${file}`);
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
