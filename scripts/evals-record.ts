/**
 * npm run evals:record -- <file in .data/ai-probe>...
 *
 * Keeps the valid outputs of a probe in evals/recorded, one file for each task, where tests/evals.test.ts checks them on
 * every push. Run it after a prompt or the inputs of the probe have changed: `npm run ai:probe -- groq:openai/gpt-oss-120b
 * groq:openai/gpt-oss-20b --runs 5 --only <task>`, then this. It replaces the recording of every task in the files, and
 * refuses outputs of another version of the prompt. All people in the outputs are invented.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PROBE_TASKS } from "./ai-probe-inputs";
import { runOf, type Recording } from "./eval-checks";
import type { Result } from "./probe";

const files = process.argv.slice(2);
if (!files.length) {
  console.error("Name one or more files of .data/ai-probe");
  process.exit(1);
}
const results = files.flatMap((f) => JSON.parse(readFileSync(path.resolve(f), "utf8")) as Result[]);
const folder = path.join(process.cwd(), "evals", "recorded");
mkdirSync(folder, { recursive: true });
let failed = false;
for (const task of PROBE_TASKS) {
  const rows = results.filter((r) => r.task === task.task);
  if (!rows.length) continue;
  const { id, version } = runOf(task, 0).prompt;
  if (rows.some((r) => r.promptVersion !== version)) {
    console.error(`${task.task}: the prompt is version ${version} now, and the probe asked with ${[...new Set(rows.map((r) => r.promptVersion))].join(", ")}`);
    failed = true;
    continue;
  }
  const outputs = rows.filter((r) => r.status === "ok").map(({ model, run, output }) => ({ model, run, output }));
  outputs.sort((a, b) => a.model.localeCompare(b.model) || a.run - b.run);
  const recording: Recording = { prompt: id, version, outputs };
  writeFileSync(path.join(folder, `${task.task}.json`), `${JSON.stringify(recording, null, 1)}\n`);
  console.log(`${task.task}: ${outputs.length} of ${rows.length} outputs recorded, ${id}@${version}`);
}
process.exit(failed ? 1 : 0);
