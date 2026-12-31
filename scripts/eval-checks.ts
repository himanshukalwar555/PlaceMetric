import type { ProbeTask } from "./ai-probe-inputs";

/** What tests/evals.test.ts, `evals:record` and `evals:live` share. */

/** The outputs of one task in evals/recorded, as `evals:record` wrote them from a probe. */
export type Recording = { prompt: string; version: number; outputs: { model: string; run: number; output: unknown }[] };

/** The prompt, as the app would send it now, and the schema of that run. */
export const runOf = (task: ProbeTask, run: number) => {
  const { prompt, schema } = task.build(run);
  return { prompt: prompt(), schema };
};

/** Every text in an output with its place, such as "ideas.0.title". */
export function textsOf(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => textsOf(child, path ? `${path}.${key}` : key));
}

/** Claims about the job market. The prompts have no source for them, so a model that makes one is guessing. */
const DEMAND = [
  /\b(?:in|with) (?:very |extremely )?(?:high|huge|strong|great|growing|heavy|constant) demand\b/i,
  /\b(?:high|highly|most|much)[- ](?:in[- ]demand|demanded|sought[- ]after)\b|\bin[- ]demand\b|\bsought[- ]after\b/i,
  /\bdemand (?:for|is|remains|keeps|continues)\b[^.]{0,60}\b(?:high|strong|growing|grows|rising|rises|increasing|booming)\b/i,
  /\b(?:fast(?:est)?|rapidly)[- ]growing (?:fields?|roles?|markets?|careers?|skills?|industry|sectors?)\b/i,
  /\b(?:growing|rising|increasing|strong|high|hot|booming) (?:job |hiring )?(?:demand|market)\b/i,
  /\btrending (?:skills?|roles?|technolog(?:y|ies))\b/i,
];
export const demandClaims = (output: unknown) => textsOf(output).filter(([, text]) => DEMAND.some((d) => d.test(text))).map(([path, text]) => `${path}: ${text}`);

const numbersIn = (text: string) => [...text.matchAll(/\d+(?:[.,]\d+)*/g)].map((m) => m[0].replaceAll(",", ""));
/** Numbers in rewritten bullets that the resume does not have. Placeholders such as [X%] are what the prompt asks for. */
export function madeUpNumbers(output: unknown, resume: string) {
  const known = new Set(numbersIn(resume));
  const { bulletRewrites = [] } = output as { bulletRewrites?: { improved: string }[] };
  return bulletRewrites.flatMap(({ improved }) => numbersIn(improved.replace(/\[[^\]]*\]/g, "")).filter((n) => !known.has(n)).map((n) => `${n} in "${improved}"`));
}

export const share = (part: number, whole: number) => (whole ? part / whole : 1);
/** Adds to the page of the run in GitHub Actions. Does nothing elsewhere. */
export async function addToRunReport(markdown: string) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) await (await import("node:fs/promises")).appendFile(file, `${markdown}\n\n`);
}
