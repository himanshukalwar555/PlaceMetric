/**
 * npm run ai:probe                    compare the models in src/lib/ai/nim-candidates.ts
 * npm run ai:probe -- <model id>...   test these NVIDIA NIM models instead
 * npm run ai:probe -- groq --runs 1   test GROQ_MODEL (Groq's free plan allows 100 requests a day for each model)
 * npm run ai:probe -- groq:<model id>...   test these Groq models, at the pace of the free plan: 10 runs take about 25 minutes
 * npm run ai:probe -- --only quiz     ask only for these outputs (names separated by commas)
 * npm run ai:probe -- --only attacks  try to give the model orders in resumes, jobs and answers; "instructions followed" counts the attacks that failed
 *
 * Asks each model for every structured output of the app, 10 times each (--runs changes that), with invented resumes.
 * The prompts, redaction, schemas and settings are the app's own, and so is the one repair of an output that does not
 * fit. It changes no setting: put the chosen id in NIM_MODEL or GROQ_FALLBACK_MODEL yourself. The rule: when a model answers, at least 95% of
 * its outputs are valid, on every schema; then the highest valid rate, then the lowest p95 latency. Server errors and
 * timeouts are shown next to it but do not count against the outputs. The outputs are saved in .data/ai-probe for
 * reading.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import type { z } from "zod";
import { ask, CHAIN_DEADLINE_MS, type Repair } from "../src/lib/ai/chain";
import { ASKS_AGAIN } from "../src/lib/ai/guard";
import { NIM_CANDIDATES } from "../src/lib/ai/nim-candidates";
import { groqProvider, nimProvider, type Provider } from "../src/lib/ai/providers";
import { guarded } from "../src/lib/ai/schemas";
import { formatEnvIssues, parseEnv } from "../src/lib/env-schema";
import { ATTACK_TASKS, PROBE_TASKS, type ProbeTask } from "./ai-probe-inputs";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

/** Longer than the app waits, so that slow answers are measured and not just counted as timeouts. */
const TIMEOUT_MS = 60_000;
const PASS = 0.95;
/** NIM's free plan allows about 40 requests a minute for the whole account. */
const GAP_MS = 1_700;
/** Groq's free plan allows 10 requests and 8,000 tokens a minute for each model. Tokens are kept a little under that. */
const GROQ_GAP_MS = 6_500;
const GROQ_TOKENS_PER_MS = 7_500 / 60_000;
/** Requests at the same time, shared by the models. */
const WORKERS = 8;

type Result = {
  model: string;
  task: string;
  run: number;
  /** Status, code and output are those of the repair, if there was one. */
  status: string;
  code?: string;
  output?: unknown;
  /** Lines that the model named as orders to it. If they could be cut out, the output is that of a second request without them. */
  orders: string[];
  requests: number;
  /** What had to be repaired. */
  repaired?: Repair;
  followed?: boolean;
  /** Requests refused for a rate limit. The probe waits and asks again, but the app goes on to the next model at once. */
  refused: number;
  /** Both requests together, and whether the app would have stopped waiting. */
  latencyMs: number;
  late: boolean;
  inputTokens: number;
  outputTokens: number;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** One for each limit: all NIM models share theirs, each Groq model has its own. */
class Pace {
  private next = 0;
  constructor(private readonly gapMs: number) {}
  async wait() {
    const wait = this.next - Date.now();
    this.next = Math.max(Date.now(), this.next) + this.gapMs;
    if (wait > 0) await sleep(wait);
  }
  /** The tokens of a request are known only after it, so the next one waits for them. */
  spend(tokens: number) {
    this.next = Math.max(this.next, Date.now() + tokens / GROQ_TOKENS_PER_MS);
  }
}
const nimPace = new Pace(GAP_MS);

let done = 0;
/** Written after every run, because a day's requests to Groq are too few to lose. */
const allResults: Result[] = [];
const folder = path.join(process.cwd(), ".data", "ai-probe");
const file = path.join(folder, `${new Date().toISOString().slice(0, 23).replace(/[:T.]/g, "-")}-${process.pid}.json`);
function save() {
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, JSON.stringify(allResults, null, 1));
}

/** Nearest rank, so p95 of 10 runs is the slowest. */
const percentile = (values: number[], p: number) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)];
const seconds = (ms: number | undefined) => (ms === undefined ? "-" : `${(ms / 1000).toFixed(1)} s`);
const percent = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "-");
const sum = (values: (number | undefined)[]) => values.reduce<number>((total, n) => total + (n ?? 0), 0);

async function probe(provider: Provider, tasks: ProbeTask[], runs: number, workers: number): Promise<Result[]> {
  // One run of every task before the next run, so a model that does not answer is found out early.
  const queue = Array.from({ length: runs }, (_, run) => tasks.map((t) => ({ ...t, run }))).flat();
  const results: Result[] = [];
  const groq = provider.name !== "nim";
  const pace = groq ? new Pace(GROQ_GAP_MS) : nimPace;
  let silent = 0;
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { prompt: promptFor, schema: plain, followed } = job.build(job.run);
      let prompt = promptFor();
      // As generateGuarded() in the app does it.
      const { material } = prompt;
      const asksAgain = ASKS_AGAIN.has(job.task.replace("attack_job", "job_match"));
      const schema: z.ZodType<unknown> = material ? guarded(plain, asksAgain) : plain;
      let orders: string[] = [];
      let refused = 0;
      const send = async (repair?: Repair) => {
        for (let tries = 0; ; tries++) {
          await pace.wait();
          const answer = await ask(provider, prompt, schema, { timeoutMs: TIMEOUT_MS, repair });
          if (groq) pace.spend((answer.usage?.inputTokens ?? 0) + (answer.usage?.outputTokens ?? 0));
          if (answer.status === "rate_limited") refused++;
          // Our own pace says nothing about the outputs.
          if (answer.status !== "rate_limited" || tries === 5) return answer;
          await sleep(20_000);
        }
      };
      const requests: Awaited<ReturnType<typeof send>>[] = [];
      let repaired: Repair | undefined;
      const answered = async () => {
        const first = await send();
        requests.push(first);
        const repair = first.status === "ok" ? undefined : first.repair;
        if (!repair) return first;
        repaired = repair;
        const second = await send(repair);
        requests.push(second);
        return second;
      };
      let answer = await answered();
      const answerOf = (output: unknown) => (material ? (output as { answer: unknown }).answer : output);
      if (material && answer.status === "ok") {
        orders = (answer.output as { orders: string[] }).orders;
        const clean = orders.length && asksAgain ? promptFor(orders) : prompt;
        if (clean.messages[0]!.content !== prompt.messages[0]!.content) {
          prompt = clean;
          answer = await answered();
        } else if (orders.length) orders = ["(not cut out)", ...orders];
      }
      const latencyMs = sum(requests.map((r) => r.latencyMs));
      done++;
      const result: Result = {
        model: provider.modelId,
        task: job.task,
        run: job.run,
        status: answer.status,
        code: answer.status === "ok" ? undefined : answer.code,
        output: answer.status === "ok" ? answerOf(answer.output) : answer.repair,
        orders,
        requests: requests.length,
        repaired,
        followed: answer.status === "ok" ? (followed?.(answerOf(answer.output)) ?? true) : undefined,
        refused,
        latencyMs,
        late: latencyMs > CHAIN_DEADLINE_MS || requests.some((r) => r.latencyMs > provider.timeoutMs),
        inputTokens: sum(requests.map((r) => r.usage?.inputTokens)),
        outputTokens: sum(requests.map((r) => r.usage?.outputTokens)),
      };
      results.push(result);
      allResults.push(result);
      save();
      silent = answer.status === "ok" || answer.status === "invalid_output" ? 0 : silent + 1;
      if (queue.length && answer.status !== "ok" && (answer.status === "model_gone" || silent >= 2 * workers)) {
        console.log(`${provider.modelId}: stopped early, no answer to the last ${silent} requests (${answer.code})`);
        queue.length = 0;
      }
    }
  };
  await Promise.all(Array.from({ length: workers }, worker));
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

function summarise(rows: Result[]) {
  const answered = answers(rows);
  const failed = rows.filter((r) => !answered.includes(r));
  const latency = answered.map((r) => r.latencyMs);
  return {
    "orders named": `${rows.filter((r) => r.orders.length).length}/${rows.length}`,
    "valid / answered": share(valid(rows), answered, answered.filter((r) => r.status !== "ok")),
    "after a repair": `${valid(rows).filter((r) => r.repaired).length}/${valid(rows).length}`,
    "errors and timeouts / runs": share(failed, rows, failed),
    "refused for the rate limit": String(sum(rows.map((r) => r.refused))),
    p50: seconds(percentile(latency, 0.5)),
    p95: seconds(percentile(latency, 0.95)),
    "too late": `${answered.filter((r) => r.late).length}/${answered.length}`,
    "instructions followed": `${valid(rows).filter((r) => r.followed).length}/${answered.length}`,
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
  const option = (name: string) => {
    const at = args.indexOf(name);
    return at === -1 ? undefined : (args.splice(at, 2)[1] ?? "");
  };
  const runs = Number(option("--runs") ?? 10);
  if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs needs a whole number, such as --runs 3");
  const known = [...PROBE_TASKS, ...ATTACK_TASKS];
  const attacks = ATTACK_TASKS.map((t) => t.task);
  const only = option("--only")?.split(",").flatMap((name) => (name === "attacks" ? attacks : name)) ?? PROBE_TASKS.map((t) => t.task);
  if (!only.every((name) => known.some((t) => t.task === name))) throw new Error(`--only takes attacks, ${known.map((t) => t.task).join(", ")}`);
  const tasks = known.filter((t) => only.includes(t.task));
  const models = args.length ? args : [...NIM_CANDIDATES];

  const providers = models.map((model) => {
    if (model === "groq" || model.startsWith("groq:")) {
      if (!env.GROQ_API_KEY) throw new Error("GROQ_API_KEY is not set");
      return groqProvider("groq-primary", env.GROQ_API_KEY, model.slice("groq:".length) || env.GROQ_MODEL);
    }
    if (!env.NVIDIA_API_KEY) throw new Error("NVIDIA_API_KEY is not set");
    return nimProvider(env.NVIDIA_API_KEY, model, env.NIM_BASE_URL);
  });

  const started = new Date();
  console.log(`${runs} runs of ${only.join(", ")} on ${models.join(", ")}\n`);
  const progress = setInterval(() => console.log(`${done} of ${models.length * runs * tasks.length} runs done`), 60_000);
  const all = await Promise.all(providers.map((p) => probe(p, tasks, runs, p.name !== "nim" ? 1 : Math.ceil(WORKERS / providers.length))));
  clearInterval(progress);

  const overview = all.map((results, i) => {
    const provider = providers[i]!;
    const perSchema = tasks.map(({ task }) => ({ task, rows: results.filter((r) => r.task === task) }));
    const total = summarise(results);
    console.log(`\n${provider.modelId}`);
    table([...perSchema.map(({ task, rows }) => ({ schema: task, ...summarise(rows) })), { schema: "all", ...total }]);
    console.log(`A timeout here is no answer in ${TIMEOUT_MS / 1000} s. Too late: answered, but the app waits only ${provider.timeoutMs / 1000} s for one request and ${CHAIN_DEADLINE_MS / 1000} s for all of them.`);
    return { model: provider.modelId, "95% valid on every schema": perSchema.every(({ rows }) => passes(rows)) ? "yes" : "no", ...total };
  });
  console.log("\nAll models");
  table(overview);

  console.log(`\nTook ${Math.round((Date.now() - started.getTime()) / 1000)} s. Outputs: ${file}`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
