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
import { loadEnvConfig } from "@next/env";
import { CHAIN_DEADLINE_MS } from "../src/lib/ai/chain";
import { NIM_CANDIDATES } from "../src/lib/ai/nim-candidates";
import { groqProvider, nimProvider } from "../src/lib/ai/providers";
import { formatEnvIssues, parseEnv } from "../src/lib/env-schema";
import { ATTACK_TASKS, PROBE_TASKS } from "./ai-probe-inputs";
import { file, passes, probe, progress, summarise, tableOf, TIMEOUT_MS, WORKERS } from "./probe";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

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
  const ticks = setInterval(() => console.log(`${progress.done} of ${models.length * runs * tasks.length} runs done`), 60_000);
  const all = await Promise.all(providers.map((p) => probe(p, tasks, runs, p.name !== "nim" ? 1 : Math.ceil(WORKERS / providers.length))));
  clearInterval(ticks);

  const overview = all.map((results, i) => {
    const provider = providers[i]!;
    const perSchema = tasks.map(({ task }) => ({ task, rows: results.filter((r) => r.task === task) }));
    const total = summarise(results);
    console.log(`\n${provider.modelId}`);
    console.log(tableOf([...perSchema.map(({ task, rows }) => ({ schema: task, ...summarise(rows) })), { schema: "all", ...total }]));
    console.log(`A timeout here is no answer in ${TIMEOUT_MS / 1000} s. Too late: answered, but the app waits only ${provider.timeoutMs / 1000} s for one request and ${CHAIN_DEADLINE_MS / 1000} s for all of them.`);
    return { model: provider.modelId, "95% valid on every schema": perSchema.every(({ rows }) => passes(rows)) ? "yes" : "no", ...total };
  });
  console.log("\nAll models");
  console.log(tableOf(overview));

  console.log(`\nTook ${Math.round((Date.now() - started.getTime()) / 1000)} s. Outputs: ${file}`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
