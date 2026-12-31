import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { guessedByLength, quizSchema } from "@/lib/ai/schemas";
import { gradeAssessment, PASS_MARK } from "@/lib/analysis/grading";
import { arrangeQuiz } from "@/lib/analysis/quiz";
import { extractSkills } from "@/lib/analysis/taxonomy";
import { getDb } from "@/lib/db";
import { loadKnowledge } from "@/lib/knowledge/load";
import { searchKeywords } from "@/lib/knowledge/search";
import { syncKnowledge } from "@/lib/knowledge/sync";
import baselines from "../evals/baselines.json";
import { PROBE_TASKS } from "../scripts/ai-probe-inputs";
import { addToRunReport, demandClaims, madeUpNumbers, runOf, share, type Recording } from "../scripts/eval-checks";
import { EVAL_QUERIES } from "../scripts/search-eval-inputs";
import { mean, percent, recall } from "../scripts/search-metrics";
import { LABELLED_RESUMES } from "../scripts/skill-eval-inputs";
import { quizDraft } from "./fixtures/quiz";

// The evals that need no model. They run on every push, and a deploy waits for them. A number may not fall below the one
// in evals/baselines.json. If it falls for a good reason, or rises, change the file in the same commit.

const report: string[][] = [];
/** Four digits, as in the file. */
const round = (n: number) => Math.round(n * 1e4) / 1e4;
function atLeast(name: keyof typeof baselines, value: number) {
  report.push([name, percent(value), percent(baselines[name])]);
  expect(round(value), `${name} is worse than its baseline`).toBeGreaterThanOrEqual(baselines[name]);
}
afterAll(() => addToRunReport(["### Evals without a model", "| Measure | Now | Baseline |", "| --- | --- | --- |", ...report.map((r) => `| ${r.join(" | ")} |`)].join("\n")));

/** Always picks the longest option, and the first of several. */
const byLongest = (options: string[]) => options.findIndex((o) => o.length === Math.max(...options.map((x) => x.length)));

describe.each(PROBE_TASKS)("recorded outputs of $task", (task) => {
  const file = path.join("evals", "recorded", `${task.task}.json`);
  const { version, outputs } = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Recording) : { version: 0, outputs: [] };

  it("were made with the present prompt, by both models", () => {
    const { prompt } = runOf(task, 0);
    expect(version, `The prompt ${prompt.id} changed. Record its outputs again: see scripts/evals-record.ts.`).toBe(prompt.version);
    expect(new Set(outputs.map((o) => o.model)).size).toBe(2);
    expect(outputs.length).toBeGreaterThanOrEqual(8);
  });

  it("fit the present schema, with its rules on sources and pay, and make no claim about demand", () => {
    for (const { model, run, output } of outputs) {
      const checked = runOf(task, run).schema.safeParse(output);
      expect(checked.error?.issues.map((i) => `${i.path.join(".")}: ${i.message}`) ?? [], `${model}, run ${run}`).toEqual([]);
      expect(demandClaims(output), `${model}, run ${run}`).toEqual([]);
    }
  });
});

describe("quizzes", () => {
  const always = (length: string) => ({ questions: quizDraft().questions.map((q, i) => (i < 6 ? { ...q, correct: `${length} ${i}` } : q)) });

  it("cannot be passed by always choosing the longest option", () => {
    const { outputs } = JSON.parse(readFileSync("evals/recorded/quiz.json", "utf8")) as Recording;
    for (const { model, run, output } of outputs) {
      const questions = arrangeQuiz(quizSchema.parse(output).questions);
      expect(gradeAssessment(questions, questions.map((q) => byLongest(q.options))).score, `${model}, run ${run}`).toBeLessThan(PASS_MARK);
    }
  });

  it("are refused when the right option is the longest in 6 of 8 questions", () => {
    const quiz = always("The right option, which is much longer");
    expect(guessedByLength(quiz.questions)).toBe(6);
    expect(quizSchema.safeParse(quiz).error?.issues.map((i) => i.message)).toEqual([expect.stringContaining("make a wrong option longer than the correct one")]);
    expect(quizSchema.safeParse(always("Short")).success).toBe(true);
  });

  it("count options of the same length as a share", () => {
    expect(guessedByLength([{ correct: "aa", wrong: ["bb", "cc", "d"] }, { correct: "a", wrong: ["bb", "c", "d"] }])).toBeCloseTo(1 / 3);
  });
});

describe("the checks themselves", () => {
  it.each(["Kafka is in high demand", "a highly sought-after skill", "Demand for data engineers keeps growing", "one of the fastest-growing fields", "a booming job market", "trending skills"])(
    "find a claim about demand in %j", (summary) => expect(demandClaims({ paths: [{ why: summary }] })).toEqual([`paths.0.why: ${summary}`]),
  );
  it.each(["Handles 5,000 requests per second on demand", "Built a demand forecast for 210 stores", "Follow market prices for farmers", "Grew the team from 3 to 9"])(
    "leave %j alone", (summary) => expect(demandClaims({ summary })).toEqual([]),
  );
  it("find a number that the resume does not have, but not a placeholder", () => {
    const output = { bulletRewrites: [{ improved: "Cut latency from 900 ms to 210 ms for [N] users at 99.9% uptime" }] };
    expect(madeUpNumbers(output, "from 900 ms to 210 ms")).toEqual([expect.stringMatching(/^99\.9 in/)]);
    expect(madeUpNumbers({}, "")).toEqual([]);
  });
});

it("skills are found in the labelled resumes", () => {
  expect(LABELLED_RESUMES).toHaveLength(30);
  const found = LABELLED_RESUMES.map(({ text }) => extractSkills(text).map((s) => s.name));
  const right = found.flatMap((names, i) => names.filter((n) => LABELLED_RESUMES[i]!.skills.includes(n))).length;
  atLeast("skillPrecision", share(right, found.flat().length));
  atLeast("skillRecall", share(right, LABELLED_RESUMES.flatMap((r) => r.skills).length));
});

it("the keyword search finds the labelled answers", { timeout: 60_000 }, async () => {
  vi.stubEnv("DATABASE_URL", "");
  const db = await getDb();
  await syncKnowledge(db, loadKnowledge().knowledge, null, "none");
  const scores: number[] = [];
  for (const q of EVAL_QUERIES) scores.push(recall((await searchKeywords(db, q)).map((h) => h.id), q, 5));
  atLeast("keywordRecallAt5", mean(scores));
});
