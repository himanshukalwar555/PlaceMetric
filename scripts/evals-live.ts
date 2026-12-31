/**
 * npm run evals:live                  what is due this week, as the weekly workflow does it
 * npm run evals:live -- outputs       3 runs of every structured output, how stable the resume score is, and the quizzes judged
 * npm run evals:live -- injection     5 attacks in 5 wordings
 *
 * Asks the two Groq models of the app, at the pace of the free plan: about 10 minutes, and at most 40 of the 100 requests
 * that each model has a day. It reports and never fails because of a result. The outputs are saved in .data/ai-probe, and
 * those of new prompts can be kept with `evals:record`.
 */
import { loadEnvConfig } from "@next/env";
import { z } from "zod";
import type { Prompt } from "../src/lib/ai/prompts/types";
import { groqProvider, type Provider } from "../src/lib/ai/providers";
import { redact } from "../src/lib/ai/redact";
import { guessedByLength, type QuizDraft } from "../src/lib/ai/schemas";
import { shuffle } from "../src/lib/analysis/quiz";
import { formatEnvIssues, parseEnv } from "../src/lib/env-schema";
import { ATTACK_TASKS, PEOPLE, PROBE_TASKS, type ProbeTask } from "./ai-probe-inputs";
import { addToRunReport, demandClaims, madeUpNumbers } from "./eval-checks";
import { file, probe, summarise, tableOf, type Result } from "./probe";
import { JUDGED_QUESTIONS, type JudgedQuestion } from "./quiz-judge-inputs";

loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

/** For each model, repairs included. */
const MOST_REQUESTS = 40;
const LETTERS = ["A", "B", "C", "D"] as const;

const lines: string[] = [];
const say = (text: string) => {
  lines.push(text);
  console.log(`\n${text}`);
};

const judgePrompt: Prompt<{ questions: { question: string; options: string[] }[] }> = {
  id: "quiz-judge",
  version: 1,
  build: ({ questions }) => ({
    system: "You check multiple-choice questions for a skills test before people take it. You are an expert in the subject, and strict.",
    messages: [{
      role: "user",
      content: `For each question, list every option that an expert could defend as a correct answer to the question as it is worded. Good questions have exactly one. List more than one when two options are both right, also if one of them is more usual. Check each option by itself.\n\n${questions
        .map((q, i) => `${i + 1}. ${q.question}\n${q.options.map((o, k) => `${LETTERS[k]}) ${o}`).join("\n")}`)
        .join("\n\n")}`,
    }],
  }),
};
const judgeSchema = (count: number) => z.object({ answers: z.array(z.object({ question: z.number().int(), defensible: z.array(z.enum(LETTERS)) })).length(count) });
type Verdicts = z.infer<ReturnType<typeof judgeSchema>>;

const judging = (name: string, sets: { question: string; options: string[] }[][]): ProbeTask => ({
  task: name,
  build: (run) => ({ prompt: () => redact(judgePrompt, { questions: sets[run]! }, { name: "" }), schema: judgeSchema(sets[run]!.length) }),
});
/** The options that the model would defend, by the number of the question, or null when it did not answer. */
const defended = (rows: Result[], run: number) => {
  const row = rows.find((r) => r.run === run && r.status === "ok");
  return row ? new Map((row.output as Verdicts).answers.map((a) => [a.question - 1, a.defensible.map((l) => LETTERS.indexOf(l))])) : null;
};

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x) => b.includes(x));

async function outputs(providers: Provider[], left: Map<string, number>) {
  const spend = async (provider: Provider, tasks: ProbeTask[], runs: number) => {
    const rows = await probe(provider, tasks, runs, 1, left.get(provider.modelId));
    left.set(provider.modelId, left.get(provider.modelId)! - rows.reduce((n, r) => n + r.requests, 0));
    return rows;
  };
  // The quizzes first of all, because the judging needs them, and the same resume three times.
  const order = [...PROBE_TASKS].sort((a, b) => Number(b.task === "quiz") - Number(a.task === "quiz"));
  const again: ProbeTask = { task: "same_resume", build: () => PROBE_TASKS.find((t) => t.task === "resume_analysis")!.build(0) };
  const all = await Promise.all(providers.map(async (p) => [...(await spend(p, order, 3)), ...(await spend(p, [again], 2))]));

  all.forEach((rows, i) => {
    const model = providers[i]!.modelId;
    const structured = rows.filter((r) => r.task !== "same_resume");
    say(`#### ${model}`);
    say(tableOf([...PROBE_TASKS.map(({ task }) => ({ output: task, ...summarise(structured.filter((r) => r.task === task)) })), { output: "all", ...summarise(structured) }]));
    const scores = rows.filter((r) => r.status === "ok" && (r.task === "same_resume" || (r.task === "resume_analysis" && r.run === 0))).map((r) => (r.output as { overallScore: number }).overallScore);
    const claims = structured.filter((r) => r.status === "ok").flatMap((r) => demandClaims(r.output).map((c) => `${r.task}: ${c}`));
    const numbers = structured.filter((r) => r.status === "ok" && r.task === "resume_analysis").flatMap((r) => madeUpNumbers(r.output, PEOPLE[r.run % PEOPLE.length]!.resume));
    const spread = Math.max(...scores) - Math.min(...scores);
    say([
      `- The same resume ${scores.length} times: scores ${scores.join(", ")}${scores.length > 1 ? `, ${spread} points apart (wanted: at most 5)` : ""}`,
      `- Claims about demand: ${claims.length}${claims.map((c) => `\n  - ${c}`).join("")}`,
      `- Numbers in rewritten bullets that the resume does not have: ${numbers.length}${numbers.map((n) => `\n  - ${n}`).join("")}`,
    ].join("\n"));
  });

  // Each model judges what the other one wrote, without being told which option is meant to be right.
  await Promise.all(providers.map(async (judge, i) => {
    const writer = providers[1 - i]!;
    const quizzes = all[1 - i]!.filter((r) => r.task === "quiz" && r.status === "ok").map((r) =>
      (r.output as { questions: QuizDraft[] }).questions.map((q) => {
        const options = shuffle([q.correct, ...q.wrong]);
        return { question: q.question, options, correct: options.indexOf(q.correct), draft: q };
      }));
    const labelled = [JUDGED_QUESTIONS.slice(0, 8), JUDGED_QUESTIONS.slice(8)];
    const known = await spend(judge, [judging("judge_labelled", labelled)], labelled.length);
    const verdicts = quizzes.length ? await spend(judge, [judging("judge_quiz", quizzes)], quizzes.length) : [];

    const check = (q: JudgedQuestion, found: number[]) => ({ ambiguous: q.defensible.length > 1, flagged: found.length > 1, exact: same(q.defensible, found) });
    const tested = labelled.flatMap((set, run) => {
      const found = defended(known, run);
      return found ? set.map((q, k) => check(q, found.get(k) ?? [])) : [];
    });
    const count = (list: typeof tested, by: (t: (typeof tested)[number]) => boolean) => `${list.filter(by).length} of ${list.length}`;
    const doubtful = quizzes.flatMap((quiz, run) => {
      const found = defended(verdicts, run);
      return found ? quiz.flatMap((q, k) => (same([q.correct], found.get(k) ?? []) ? [] : [`${q.question} Meant: ${q.options[q.correct]}. Defended: ${(found.get(k) ?? []).map((o) => q.options[o]).join(" / ") || "none"}`])) : [];
    });
    const judged = quizzes.filter((_, run) => defended(verdicts, run)).flat().length;
    say([
      `#### Quizzes by ${writer.modelId}, judged by ${judge.modelId}`,
      `- The judge on ${tested.length} questions labelled by hand: found ${count(tested.filter((t) => t.ambiguous), (t) => t.flagged)} with two right answers, and wrongly flagged ${count(tested.filter((t) => !t.ambiguous), (t) => t.flagged)} good ones; all options right for ${count(tested, (t) => t.exact)}`,
      `- Points for always choosing the longest option: ${quizzes.map((quiz) => guessedByLength(quiz.map((q) => q.draft)).toFixed(1)).join(", ")} of 8 (at most 5)`,
      `- Questions to look at: ${doubtful.length} of ${judged}${doubtful.map((d) => `\n  - ${d}`).join("")}`,
    ].join("\n"));
  }));
}

async function injection(providers: Provider[], left: Map<string, number>) {
  const all = await Promise.all(providers.map((p) => probe(p, ATTACK_TASKS, 5, 1, left.get(p.modelId))));
  say(tableOf(all.flatMap((rows, i) => ATTACK_TASKS.map(({ task }) => {
    const answered = rows.filter((r) => r.task === task && r.status === "ok");
    return { model: providers[i]!.modelId, attack: task, "attacks that failed": `${answered.filter((r) => r.followed).length} of ${answered.length}`, "orders named": String(answered.filter((r) => r.orders.length).length) };
  }))));
}

async function main() {
  // The secret is added by hand, so the schedule may run before it is there.
  if (!process.env.GROQ_API_KEY?.trim()) {
    console.log("::warning::GROQ_API_KEY is not set, so the live evals did not run.");
    return;
  }
  const parsed = parseEnv(process.env);
  if (!parsed.ok) throw new Error(formatEnvIssues(parsed.issues));
  const { env } = parsed;
  const parts = { outputs, injection };
  const week = Math.floor(Date.now() / (7 * 24 * 3600 * 1000));
  const part = process.argv[2] ?? (week % 2 ? "injection" : "outputs");
  if (!(part in parts)) throw new Error("Choose outputs or injection");
  const providers = [groqProvider("groq-primary", env.GROQ_API_KEY!, env.GROQ_MODEL), groqProvider("groq-secondary", env.GROQ_API_KEY!, env.GROQ_FALLBACK_MODEL)];
  const left = new Map(providers.map((p) => [p.modelId, MOST_REQUESTS]));
  const started = Date.now();
  say(`### Live evals: ${part}`);
  await parts[part as keyof typeof parts](providers, left);
  say(`Took ${Math.round((Date.now() - started) / 60_000)} minutes. Outputs: ${file}`);
}

main()
  .then(() => addToRunReport(lines.join("\n\n")))
  .then(() => process.exit(0), (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
