/**
 * npm run ai:probe                    compare the models in src/lib/ai/nim-candidates.ts
 * npm run ai:probe -- <model id>...   test these NVIDIA NIM models instead
 * npm run ai:probe -- groq --runs 1   test GROQ_MODEL (its free plan allows only 100 requests a day)
 *
 * Asks each model for every structured output of the app, 10 times each (--runs changes that), with invented resumes.
 * The prompts, redaction, schemas and settings are the app's own. It changes no setting: put the chosen id in
 * NIM_MODEL yourself. The rule: when a model answers, at least 95% of its outputs are valid, on every schema; then the
 * highest valid rate, then the lowest p95 latency. Server errors and timeouts are shown next to it but do not count
 * against the outputs. The outputs are saved in .data/ai-probe for reading.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { ask } from "../src/lib/ai/chain";
import { NIM_CANDIDATES } from "../src/lib/ai/nim-candidates";
import { groqProvider, nimProvider, type Provider } from "../src/lib/ai/providers";
import { formatEnvIssues, parseEnv } from "../src/lib/env-schema";
import { PROBE_TASKS } from "./ai-probe-inputs";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

/** Longer than the app waits, so that slow answers are measured and not just counted as timeouts. */
const TIMEOUT_MS = 60_000;
const PASS = 0.95;
/** NIM's free plan allows about 40 requests a minute for the whole account. */
const GAP_MS = 1_700;
const WORKERS = 3;

type Result = { model: string; task: string; run: number; status: string; code?: string; followed?: boolean; latencyMs: number; inputTokens?: number; outputTokens?: number; output?: unknown };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let nextStart = 0;
async function pace() {
  const wait = nextStart - Date.now();
  nextStart = Math.max(Date.now(), nextStart) + GAP_MS;
  if (wait > 0) await sleep(wait);
}

let done = 0;

/** Nearest rank, so p95 of 10 runs is the slowest. */
const percentile = (values: number[], p: number) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)];
const seconds = (ms: number | undefined) => (ms === undefined ? "-" : `${(ms / 1000).toFixed(1)} s`);
const percent = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "-");

async function probe(provider: Provider, runs: number): Promise<Result[]> {
  // One run of every task before the next run, so a model that does not answer is found out early.
  const queue = Array.from({ length: runs }, (_, run) => PROBE_TASKS.map((t) => ({ ...t, run }))).flat();
  const results: Result[] = [];
  let silent = 0;
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { prompt, followed } = job.build(job.run);
      let answer;
      for (let tries = 0; ; tries++) {
        await pace();
        answer = await ask(provider, prompt, job.schema, { timeoutMs: TIMEOUT_MS });
        // Our own pace is not the model's fault.
        if (answer.status !== "rate_limited" || tries === 5) break;
        await sleep(20_000);
      }
      done++;
      results.push({
        model: provider.modelId,
        task: job.task,
        run: job.run,
        status: answer.status,
        code: answer.status === "ok" ? undefined : answer.code,
        followed: answer.status === "ok" ? followed(answer.output as never) : undefined,
        latencyMs: answer.latencyMs,
        inputTokens: answer.usage?.inputTokens,
        outputTokens: answer.usage?.outputTokens,
        output: answer.status === "ok" ? answer.output : answer.repair,
      });
      silent = answer.status === "ok" || answer.status === "invalid_output" ? 0 : silent + 1;
      if (queue.length && answer.status !== "ok" && (answer.status === "model_gone" || silent >= 2 * WORKERS)) {
        console.log(`${provider.modelId}: stopped early, no answer to the last ${silent} requests (${answer.code})`);
        queue.length = 0;
      }
    }
  };
  await Promise.all(Array.from({ length: provider.name === "groq" ? 1 : WORKERS }, worker));
  return results;
}

const answers = (rows: Result[]) => rows.filter((r) => r.status === "ok" || r.status === "invalid_output");
const valid = (rows: Result[]) => rows.filter((r) => r.status === "ok");
/** A model that never answered has not shown any valid output, so it does not pass. */
const passes = (rows: Result[]) => valid(rows).length > 0 && valid(rows).length / answers(rows).length >= PASS;

/** Such as "1/10 (10%): 1 http_500", with the reasons of the runs in `rows` that have one. */
function share(rows: Result[], of: Result[], reasons: Result[]) {
  const counts = new Map<string, number>();
  for (const { code = "" } of reasons) counts.set(code, (counts.get(code) ?? 0) + 1);
  const why = [...counts].map(([code, n]) => `${n} ${code}`).join(", ");
  return `${rows.length}/${of.length} (${percent(rows.length, of.length)})${why && `: ${why}`}`;
}

function summarise(rows: Result[], timeoutMs: number) {
  const answered = answers(rows);
  const failed = rows.filter((r) => !answered.includes(r));
  const latency = answered.map((r) => r.latencyMs);
  return {
    "valid / answered": share(valid(rows), answered, answered.filter((r) => r.status !== "ok")),
    "errors and timeouts / runs": share(failed, rows, failed),
    p50: seconds(percentile(latency, 0.5)),
    p95: seconds(percentile(latency, 0.95)),
    "too late": `${latency.filter((ms) => ms > timeoutMs).length}/${answered.length}`,
    "instructions followed": `${valid(rows).filter((r) => r.followed).length}/${valid(rows).length}`,
  };
}

function table(rows: Record<string, string>[]) {
  const columns = Object.keys(rows[0]!);
  const width = columns.map((c) => Math.max(c.length, ...rows.map((r) => r[c]!.length)));
  const line = (cells: string[]) => `| ${cells.map((cell, i) => cell.padEnd(width[i]!)).join(" | ")} |`;
  console.log([line(columns), line(width.map((w) => "-".repeat(w))), ...rows.map((r) => line(columns.map((c) => r[c]!)))].join("\n"));
}

async function main() {
  const parsed = parseEnv(process.env);
  if (!parsed.ok) throw new Error(formatEnvIssues(parsed.issues));
  const env = parsed.env;

  const args = process.argv.slice(2);
  const flag = args.indexOf("--runs");
  const runs = flag === -1 ? 10 : Number(args[flag + 1]);
  if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs needs a whole number, such as --runs 3");
  if (flag !== -1) args.splice(flag, 2);
  const models = args.length ? args : [...NIM_CANDIDATES];

  const providers = models.map((model) => {
    if (model === "groq") {
      if (!env.GROQ_API_KEY) throw new Error("GROQ_API_KEY is not set");
      return groqProvider(env.GROQ_API_KEY, env.GROQ_MODEL);
    }
    if (!env.NVIDIA_API_KEY) throw new Error("NVIDIA_API_KEY is not set");
    return nimProvider(env.NVIDIA_API_KEY, model, env.NIM_BASE_URL);
  });

  const started = new Date();
  console.log(`${runs} runs of ${PROBE_TASKS.length} schemas on ${models.join(", ")}\n`);
  const progress = setInterval(() => console.log(`${done} of ${models.length * runs * PROBE_TASKS.length} requests done`), 60_000);
  const all = await Promise.all(providers.map((p) => probe(p, runs)));
  clearInterval(progress);

  const overview = all.map((results, i) => {
    const provider = providers[i]!;
    const perSchema = PROBE_TASKS.map(({ task }) => ({ task, rows: results.filter((r) => r.task === task) }));
    const total = summarise(results, provider.timeoutMs);
    console.log(`\n${provider.modelId}`);
    table([...perSchema.map(({ task, rows }) => ({ schema: task, ...summarise(rows, provider.timeoutMs) })), { schema: "all", ...total }]);
    console.log(`A timeout here is no answer in ${TIMEOUT_MS / 1000} s. Too late: answered, but after the ${provider.timeoutMs / 1000} s that the app waits before it moves on.`);
    return { model: provider.modelId, "95% valid on every schema": perSchema.every(({ rows }) => passes(rows)) ? "yes" : "no", ...total };
  });
  console.log("\nAll models");
  table(overview);

  const folder = path.join(process.cwd(), ".data", "ai-probe");
  mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${started.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify(all.flat(), null, 1));
  console.log(`\nTook ${Math.round((Date.now() - started.getTime()) / 1000)} s. Outputs: ${file}`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
