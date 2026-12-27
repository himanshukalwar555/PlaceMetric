/**
 * npm run embed:probe: compares embedding models on the invented texts and questions in embed-probe-inputs.ts.
 *
 *   npm run embed:probe                      the three Cloudflare models (about 1 minute, under 5 of the 10,000 free neurons a day)
 *   npm run embed:probe -- --local <folder>  also a model that runs on this computer; the folder must have
 *                                            @huggingface/transformers installed (it is too large to be a dependency)
 *
 * Every query searches all texts of its kind. Sends nothing about a real person or company. Writes to .data/embed-probe.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadEnvConfig } from "@next/env";
import { JOBS, KNOWLEDGE, QUERIES, type Doc, type Query } from "./embed-probe-inputs";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

type Vector = number[];
type Model = { name: string; dollarsPerMillion: number; documents(docs: Doc[]): Promise<Vector[]>; queries(texts: string[]): Promise<Vector[]> };

const LATENCY_CALLS = 20;
const BATCH = 32;

let tries = 0;
async function cloudflare(model: string, body: object): Promise<Vector[]> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID?.trim()}/ai/run/${model}`;
  const init = { method: "POST", headers: { authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN?.trim()}`, "content-type": "application/json" }, body: JSON.stringify(body) };
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
      const json = (await res.json()) as { errors?: { message: string }[]; result?: { data: (Vector | { index: number; embedding: Vector })[] } };
      if (!res.ok || !json.result) throw new Error(`${res.status} ${json.errors?.map((e) => e.message).join("; ")}`);
      return json.result.data.map((d) => (Array.isArray(d) ? d : d.embedding));
    } catch (err) {
      if (attempt === 3) throw err;
      tries++;
    }
  }
}

const whole = (d: Doc) => `${d.title}\n${d.text}`;
const MODELS: Model[] = [
  {
    name: "@cf/google/embeddinggemma-2",
    dollarsPerMillion: 0.0017,
    documents: (docs) => cloudflare("@cf/google/embeddinggemma-2", { input: docs.map((d) => `title: ${d.title} | text: ${d.text}`) }),
    queries: (texts) => cloudflare("@cf/google/embeddinggemma-2", { input: texts.map((t) => `task: search result | query: ${t}`) }),
  },
  {
    name: "@cf/baai/bge-m3",
    dollarsPerMillion: 0.0118,
    documents: (docs) => cloudflare("@cf/baai/bge-m3", { text: docs.map(whole) }),
    queries: (texts) => cloudflare("@cf/baai/bge-m3", { text: texts }),
  },
  {
    name: "@cf/qwen/qwen3-embedding-0.6b",
    dollarsPerMillion: 0.0118,
    documents: (docs) => cloudflare("@cf/qwen/qwen3-embedding-0.6b", { documents: docs.map(whole) }),
    queries: (texts) => cloudflare("@cf/qwen/qwen3-embedding-0.6b", { queries: texts }),
  },
];

/** The small English model that would fit next to the app, with 8-bit weights. */
async function localModel(folder: string): Promise<Model> {
  const lib = await import(pathToFileURL(createRequire(join(folder, "package.json")).resolve("@huggingface/transformers")).href);
  const { pipeline } = lib.default ?? lib;
  const embed = await pipeline("feature-extraction", "Xenova/bge-small-en-v1.5", { dtype: "q8" });
  const run = async (texts: string[]): Promise<Vector[]> => (await embed(texts, { pooling: "cls", normalize: true })).tolist();
  return {
    name: "local bge-small-en-v1.5 (q8)",
    dollarsPerMillion: 0,
    documents: (docs) => run(docs.map(whole)),
    queries: (texts) => run(texts.map((t) => `Represent this sentence for searching relevant passages: ${t}`)),
  };
}

async function inBatches<T>(items: T[], run: (batch: T[]) => Promise<Vector[]>) {
  const out: Vector[] = [];
  for (let i = 0; i < items.length; i += BATCH) out.push(...(await run(items.slice(i, i + BATCH))));
  if (out.length !== items.length || out.some((v) => v.length !== out[0]!.length)) throw new Error(`asked for ${items.length} vectors, got ${out.length}`);
  return out;
}

const cosine = (a: Vector, b: Vector) => a.reduce((sum, x, i) => sum + x * b[i]!, 0) / (Math.hypot(...a) * Math.hypot(...b));
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const percent = (n: number) => `${Math.round(n * 100)}%`;
const table = (rows: Record<string, string | number>[]) =>
  [Object.keys(rows[0]!), Object.keys(rows[0]!).map(() => "---"), ...rows.map(Object.values)].map((r) => `| ${r.join(" | ")} |`).join("\n");

/** For one query: the share of right answers in the first `k`, and 1 / the place of the first one. */
const recall = (ranked: string[], query: Query, k: number) => ranked.slice(0, k).filter((id) => query.relevant.includes(id)).length / Math.min(k, query.relevant.length);
const reciprocal = (ranked: string[], query: Query) => 1 / (1 + ranked.findIndex((id) => query.relevant.includes(id)));

async function probe(model: Model) {
  const [knowledge, jobs, queries] = [await inBatches(KNOWLEDGE, model.documents), await inBatches(JOBS, model.documents), await inBatches(QUERIES.map((q) => q.text), model.queries)];
  const rankings = QUERIES.map((query, i) => {
    const [docs, vectors] = query.kind === "resume to jobs" ? [JOBS, jobs] : [KNOWLEDGE, knowledge];
    return docs.map((d, j) => ({ id: d.id, score: cosine(queries[i]!, vectors[j]!) })).sort((a, b) => b.score - a.score).map((d) => d.id);
  });
  const times: number[] = [];
  for (let i = 0; i < LATENCY_CALLS; i++) {
    const started = performance.now();
    await model.queries([QUERIES[i]!.text]);
    times.push(performance.now() - started);
  }
  times.sort((a, b) => a - b);
  return { model, dimensions: queries[0]!.length, rankings, p50: times[Math.ceil(LATENCY_CALLS * 0.5) - 1]!, p95: times[Math.ceil(LATENCY_CALLS * 0.95) - 1]! };
}

async function main() {
  const args = process.argv.slice(2);
  const ids = new Set([...KNOWLEDGE, ...JOBS].map((d) => d.id));
  if (ids.size !== KNOWLEDGE.length + JOBS.length || QUERIES.some((q) => !q.relevant.length || q.relevant.some((id) => !ids.has(id)))) throw new Error("embed-probe-inputs.ts has a repeated id, or a query with a wrong one");
  if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set in .env.local");
  const folder = args.includes("--local") ? args[args.indexOf("--local") + 1] : null;
  const models = folder ? [...MODELS, await localModel(folder)] : MODELS;

  console.log(`${QUERIES.length} queries on ${KNOWLEDGE.length} knowledge texts and ${JOBS.length} jobs\n`);
  const results: Awaited<ReturnType<typeof probe>>[] = [];
  // One after the other, so that they do not slow each other down.
  for (const model of models) results.push(await probe(model));

  const kinds = [...new Set(QUERIES.map((q) => q.kind))];
  const over = (r: (typeof results)[number], score: (ranked: string[], q: Query) => number, kind?: Query["kind"]) =>
    mean(QUERIES.flatMap((q, i) => (!kind || q.kind === kind ? [score(r.rankings[i]!, q)] : [])));
  const report = [
    table(results.map((r) => ({
      model: r.model.name, "recall@1": percent(over(r, (d, q) => recall(d, q, 1))), "recall@5": percent(over(r, (d, q) => recall(d, q, 5))), "MRR": over(r, reciprocal).toFixed(3),
      dimensions: r.dimensions, "one query p50": `${Math.round(r.p50)} ms`, "p95": `${Math.round(r.p95)} ms`, "neurons per 1M tokens": Math.round((r.model.dollarsPerMillion / 0.011) * 1000),
    }))),
    `recall@1 / recall@5 by kind of query\n${table(kinds.map((kind) => ({ kind: `${kind} (${QUERIES.filter((q) => q.kind === kind).length})`, ...Object.fromEntries(results.map((r) => [r.model.name, `${percent(over(r, (d, q) => recall(d, q, 1), kind))} / ${percent(over(r, (d, q) => recall(d, q, 5), kind))}`])) })))}`,
    `First answer wrong\n${results.map((r) => `${r.model.name}\n${QUERIES.flatMap((q, i) => (q.relevant.includes(r.rankings[i]![0]!) ? [] : [`  - "${q.text.slice(0, 70)}": ${r.rankings[i]![0]} first, ${q.relevant[0]} at place ${1 / reciprocal(r.rankings[i]!, q)}`])).join("\n") || "  none"}`).join("\n")}`,
    `Requests repeated after an error: ${tries}`,
  ].join("\n\n");
  console.log(report);
  const out = join(".data", "embed-probe");
  mkdirSync(out, { recursive: true });
  const file = join(out, `results-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.md`);
  writeFileSync(file, `${report}\n`);
  console.log(`\nWritten to ${file}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
