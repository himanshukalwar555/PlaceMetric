import { existsSync } from "node:fs";
import { asSchema } from "ai";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import type { PROMPTS } from "@/lib/ai/prompts";
import { answersToReview } from "@/lib/ai/prompts/interview-feedback";
import {
  actionPages, careerInsightsSchema, guarded, ideasSchema, interviewFeedbackSchema, jobMatchSchema, quizSchema, RESUME_SECTIONS, resumeAnalysisSchema, skillGapSchema,
} from "@/lib/ai/schemas";
import { analyzeResumeHeuristically, interviewFeedbackHeuristically, jobMatchHeuristically, resolveRole, skillGapHeuristically } from "@/lib/analysis/engine";
import { careerInsightsHeuristically, ideasHeuristically } from "@/lib/analysis/market";
import { quizDraft } from "./fixtures/quiz";

// The rules for what a model returns. When one is broken, the model gets the message tested here and one more try.

const RESUME = "EXPERIENCE\n- Built the Ledgerbird payments service in Java and Spring Boot, cutting p95 latency by 40%";
const AREAS = resolveRole("Backend Engineer").areas.map((a) => a.area);
const interview = (answers: string[]) => answers.flatMap((content) => [{ role: "assistant" as const, content: "Next question: why?" }, { role: "user" as const, content }]);

/** What the reports may cite, as R1 to R3. */
const OFFERED = [{ skills: ["Docker"] }, { skills: ["Kafka"] }, { skills: ["SQL"] }];

/** Without those that write plain text, and the one that only names orders, which has no rules. */
type Task = Exclude<keyof typeof PROMPTS, "interviewTurn" | "coach" | "jobScreen">;

/** For every prompt with a structured output: one without an entry here fails the typecheck. */
const SCHEMAS: Record<Task, z.ZodType> = {
  resumeAnalysis: resumeAnalysisSchema,
  skillGap: skillGapSchema(AREAS, OFFERED.length),
  jobMatch: jobMatchSchema(OFFERED.length),
  careerInsights: careerInsightsSchema,
  quiz: quizSchema,
  ideas: ideasSchema("beginner"),
  interviewFeedback: interviewFeedbackSchema({ min: 2, max: 2 }),
};

/** An output for each that follows every rule. */
const good = {
  resumeAnalysis: analyzeResumeHeuristically(RESUME),
  skillGap: skillGapHeuristically(RESUME, "Backend Engineer", OFFERED),
  jobMatch: jobMatchHeuristically(RESUME, "Ledgerline needs a backend engineer with Java and Kafka.", OFFERED),
  careerInsights: careerInsightsHeuristically(RESUME, "Backend Engineer"),
  quiz: quizDraft(),
  ideas: { ideas: ideasHeuristically(RESUME, "", "beginner") },
  interviewFeedback: interviewFeedbackHeuristically(interview(["I built it.", "It scaled."])),
} satisfies Record<Task, object>;

const problems = (task: Task, output: object) => SCHEMAS[task].safeParse(output).error?.issues.map((i) => `${i.path.join(".")}: ${i.message}`) ?? [];

const PAY = "This role starts at ₹6–16 LPA.";
const NO_PAY = "We have no source for salaries, so leave out every salary or pay figure";

describe("rules for outputs", () => {
  it.each(Object.keys(good) as Task[])("%s: an output that follows them all is accepted as it is", (task) => {
    expect(SCHEMAS[task].parse(good[task])).toEqual(good[task]);
  });

  const { sections } = good.resumeAnalysis;
  const { radar, roadmap } = good.skillGap;
  const { paths } = good.careerInsights;
  const { ideas } = good.ideas;
  const { answerReviews } = good.interviewFeedback;
  const { questions } = good.quiz;
  const changed = <T,>([first, ...rest]: T[], change: Partial<T>) => [{ ...first!, ...change }, ...rest];
  const oneOf = (values: readonly string[]) => values.map((v) => `"${v}"`).join("|");

  it.each([
    ["a resume section left out", "resumeAnalysis", { sections: sections.slice(1) }, "sections: Too small: expected array to have exactly 5 items"],
    ["a resume section too many", "resumeAnalysis", { sections: [...sections, sections[0]] }, "sections: Too big: expected array to have exactly 5 items"],
    ["a resume section scored twice", "resumeAnalysis", { sections: [...sections.slice(1), sections[1]] }, "sections: Score each section exactly once"],
    ["a resume section nobody asked for", "resumeAnalysis", { sections: changed(sections, { name: "Skills" as never }) }, `sections.0.name: Invalid option: expected one of ${oneOf(RESUME_SECTIONS)}`],
    ["a score over 100", "resumeAnalysis", { atsScore: 101 }, "atsScore: Too big: expected number to be <=100"],
    ["an area of the role left out", "skillGap", { radar: radar.slice(1) }, `radar: Too small: expected array to have exactly ${AREAS.length} items`],
    ["an area of the role used twice", "skillGap", { radar: [...radar.slice(1), radar[1]] }, "radar: Use each area exactly once"],
    ["an area the role does not have", "skillGap", { radar: changed(radar, { area: "Charisma" }) }, `radar.0.area: Invalid option: expected one of ${oneOf(AREAS)}`],
    ["a roadmap of 2 phases", "skillGap", { roadmap: roadmap.slice(0, 2) }, "roadmap: Too small: expected array to have >=3 items"],
    ["a roadmap of 5 phases", "skillGap", { roadmap: Array(5).fill(roadmap[0]) }, "roadmap: Too big: expected array to have <=4 items"],
    ["an invented source in a roadmap", "skillGap", { roadmap: changed(roadmap, { resources: ["R1", "R4"] }) }, 'roadmap.0.resources.1: Invalid option: expected one of "R1"|"R2"|"R3"'],
    ["a title in place of a source", "skillGap", { roadmap: changed(roadmap, { resources: ["Docker docs"] }) }, 'roadmap.0.resources.0: Invalid option: expected one of "R1"|"R2"|"R3"'],
    ["a link in place of a source", "jobMatch", { resources: [{ resource: "https://example.com/kafka", why: "Teaches Kafka." }] }, 'resources.0.resource: Invalid option: expected one of "R1"|"R2"|"R3"'],
    ["more sources than were offered", "skillGap", { roadmap: changed(roadmap, { resources: ["R1", "R2", "R3", "R1"] }) }, "roadmap.0.resources: Too big: expected array to have <=3 items"],
    ["a blank cover letter opener", "jobMatch", { coverLetterOpener: " \n" }, "coverLetterOpener: Must not be empty, also when the match is weak: name the company or role and one real achievement from the resume"],
    ["4 career paths", "careerInsights", { paths: [...paths, paths[0]] }, "paths: Too big: expected array to have exactly 3 items"],
    ["a salary in a resume verdict", "resumeAnalysis", { headline: PAY }, `headline: ${NO_PAY}`],
    ["a salary in a roadmap", "skillGap", { roadmap: changed(roadmap, { goals: ["Learn Go", PAY] }) }, `roadmap.0.goals.1: ${NO_PAY}`],
    ["a salary in a job match", "jobMatch", { summary: PAY }, `summary: ${NO_PAY}`],
    ["a salary in a career path", "careerInsights", { paths: changed(paths, { why: PAY }) }, `paths.0.why: ${NO_PAY}`],
    ["a salary in a quiz", "quiz", { questions: changed(questions, { explanation: PAY }) }, `questions.0.explanation: ${NO_PAY}`],
    ["a salary in an idea", "ideas", { ideas: changed(ideas, { pitch: PAY }) }, `ideas.0.pitch: ${NO_PAY}`],
    ["a salary in interview feedback", "interviewFeedback", { answerReviews: changed(answerReviews, { note: PAY }) }, `answerReviews.0.note: ${NO_PAY}`],
    ["an answer without a review", "interviewFeedback", { answerReviews: answerReviews.slice(1) }, "answerReviews: Too small: expected array to have >=2 items"],
    ["more reviews than answers", "interviewFeedback", { answerReviews: [...answerReviews, answerReviews[0]] }, "answerReviews: Too big: expected array to have <=2 items"],
    ["2 ideas", "ideas", { ideas: ideas.slice(1) }, "ideas: Too small: expected array to have exactly 3 items"],
    ["an idea at another level", "ideas", { ideas: changed(ideas, { difficulty: "advanced" as never }) }, 'ideas.0.difficulty: Invalid input: expected "beginner"'],
    ["a made-up number for a project nobody has built", "ideas", { ideas: changed(ideas, { resumeBullet: "Built an app used by 500 students." }) }, "ideas.0.resumeBullet: The project is not built yet, so write its metrics as placeholders such as [X%] or [N]"],
    ...["[18%]", "[150+ users]", "[99.9%]", "[X%] in [3] months"].map((metric) => [
      `the made-up number ${metric} in brackets`, "ideas", { ideas: changed(ideas, { resumeBullet: `Built an app that cut waiting time by ${metric}.` }) },
      "ideas.0.resumeBullet: A number in brackets is still made up. Put a letter in its place, such as [X%] or [N]",
    ]),
    ["an idea with 2 features", "ideas", { ideas: changed(ideas, { features: ["A", "B"] }) }, "ideas.0.features: Too small: expected array to have >=3 items"],
    ["7 questions", "quiz", { questions: questions.slice(1) }, "questions: Too small: expected array to have exactly 8 items"],
    ["9 questions", "quiz", { questions: [...questions, questions[0]] }, "questions: Too big: expected array to have exactly 8 items"],
    ["2 wrong options", "quiz", { questions: changed(questions, { wrong: ["A", "B"] }) }, "questions.0.wrong: Too small: expected array to have exactly 3 items"],
    ["the same option twice", "quiz", { questions: changed(questions, { wrong: ["A", "B", "Right 1 "] }) }, "questions.0: The correct option and the 3 wrong ones must all be different"],
    ...["All of the above", "None of these.", "Both A and B", "A, B and C", "Neither A nor B", "Options A and C only", "All of the above are correct"].map((option) => [
      `the option "${option}"`, "quiz", { questions: changed(questions, { wrong: ["A", "B", option] }) },
      'questions.0: The options are shown in random order, so none may refer to the others, such as "All of the above" or "Both A and B". Replace it with an option that stands on its own',
    ]),
    ...["Option B is right.", "It is the second option."].map((explanation) => [
      `the explanation "${explanation}"`, "quiz", { questions: changed(questions, { explanation }) },
      "questions.0.explanation: The options are shown in random order, so do not name one by letter, number or place: say what it is",
    ]),
  ] as [string, Task, object, string][])("%s is sent back", (_, task, change, problem) => {
    expect(problems(task, { ...good[task], ...change })).toEqual([problem]);
  });

  it("accept no source at all when none was offered", () => {
    const roadmap = good.skillGap.roadmap.map((p) => ({ ...p, resources: [] as string[] }));
    const accepts = (resources: string[]) => skillGapSchema(AREAS).safeParse({ ...good.skillGap, roadmap: changed(roadmap, { resources }) }).success;
    expect([accepts([]), accepts(["R1"]), accepts(["Docker docs"])]).toEqual([true, false, false]);
    const { resources, ...match } = good.jobMatch;
    expect(resources).toHaveLength(1);
    expect(jobMatchSchema().safeParse({ ...match, resources }).success).toBe(false);
    expect(jobMatchSchema().safeParse({ ...match, resources: [] }).success).toBe(true);
  });

  it("reports everything that is wrong at once, because there is only one more try", () => {
    const [first, second, ...rest] = questions;
    const quiz = { questions: [{ ...first!, wrong: ["A", "A", "B"] }, { ...second!, explanation: "Option A." }, ...rest.slice(1)] };
    expect(problems("quiz", quiz).map((p) => p.split(":")[0])).toEqual(["questions.0", "questions.1.explanation", "questions"]);
  });

  it.each([
    ["8 LPA", false], ["10+ lpa to start", false], ["Salaries start at ₹5L", false], ["A CTC of Rs. 12,00,000", false], ["Pay of 1.2 crore", false],
    ["You saved ₹11 lakh a month through a basket analysis", true], ["Salaries grow with experience", true], ["You built a payment API for 5 lakh users", true], ["Published 3 npm packages", true],
  ])("career insights saying %j are accepted: %s", (summary, accepted) => {
    expect(problems("careerInsights", { ...good.careerInsights, summary }).length === 0).toBe(accepted);
  });

  it("leaves pay in the person's own words alone", () => {
    const { bulletRewrites } = good.resumeAnalysis;
    const own = { original: "Cut salary costs by ₹5 lakh", improved: "Cut salary costs by ₹5 lakh in [N] months", why: "Adds the time it took." };
    expect(problems("resumeAnalysis", { ...good.resumeAnalysis, bulletRewrites: [own, ...bulletRewrites.slice(1)] })).toEqual([]);
    expect(problems("interviewFeedback", { ...good.interviewFeedback, answerReviews: changed(answerReviews, { question: "Is a CTC of ₹12 lakh fine?" }) })).toEqual([]);
  });

  it("puts career paths in order of fit without sending them back", () => {
    const fit = (output: unknown) => (output as typeof good.careerInsights).paths.map((p) => p.fit);
    const shuffled = { ...good.careerInsights, paths: [60, 90, 75].map((fit) => ({ ...paths[0]!, fit })) };
    expect(fit(careerInsightsSchema.parse(shuffled))).toEqual([90, 75, 60]);
    expect(fit(shuffled)).toEqual([60, 90, 75]);
  });

  it("cuts the lists of an idea that are too long, without sending them back", async () => {
    const letters = [..."ABCDEFGHIJ"];
    const long = { ideas: changed(ideas, { stack: letters, features: letters, skillsProven: letters }) };
    const [first, ...rest] = ideasSchema("beginner").parse(long).ideas;
    expect(first).toMatchObject({ stack: letters.slice(0, 6), features: letters.slice(0, 6), skillsProven: letters.slice(0, 5) });
    expect(rest).toEqual(ideas.slice(1));
    expect(long.ideas[0]!.stack).toHaveLength(10);
    // The model is still told the limits.
    const sent = JSON.stringify(await asSchema(ideasSchema("beginner")).jsonSchema);
    expect([...sent.matchAll(/"maxItems":(\d+)/g)].map((m) => Number(m[1])).sort()).toEqual([3, 5, 6, 6]);
  });

  it.each(["[X%]", "[N]", "[X]", "[N] users in [Y] cities", "[X%] with S3 and 2 services"])("%j is a placeholder for a metric", (metric) => {
    expect(problems("ideas", { ideas: changed(ideas, { resumeBullet: `Cut waiting time by ${metric}` }) })).toEqual([]);
  });

  it("asks for a review of every answer, unless the transcript is too long to be sent whole", () => {
    expect(answersToReview(interview(["Short.", "Also short.", "Short too."]))).toEqual({ min: 3, max: 3 });
    expect(answersToReview(interview(Array(3).fill("x".repeat(6_000))))).toEqual({ min: 1, max: 3 });
  });
});

it.each(["a and b", "A AND B", "1 and 2", "Rows in both A and B", "All of the rows", "Nothing", "None", "A", "Both"])("the option %j stands on its own", (option) => {
  const [first, ...rest] = good.quiz.questions;
  expect(problems("quiz", { questions: [{ ...first!, correct: option }, ...rest] })).toEqual([]);
});

describe("output schemas", () => {
  type Node = { type?: string | string[]; properties?: Record<string, Node>; required?: string[]; additionalProperties?: unknown; items?: Node; anyOf?: Node[] };

  it.each(Object.entries(SCHEMAS))("%s fits Groq's strict mode: every property required, no extra ones", async (name, schema) => {
    const problems: string[] = [];
    const walk = (node: Node, path: string) => {
      if (node.properties) {
        const missing = Object.keys(node.properties).filter((p) => !node.required?.includes(p));
        if (missing.length) problems.push(`${path}: ${missing.join()} not required (make it nullable instead)`);
        if (node.additionalProperties !== false) problems.push(`${path}: allows extra properties`);
      } else if (node.type === "object") problems.push(`${path}: an object with no listed properties`);
      for (const [key, child] of Object.entries(node.properties ?? {})) walk(child, `${path}.${key}`);
      if (node.items) walk(node.items, `${path}[]`);
      node.anyOf?.forEach((child) => walk(child, path));
    };
    const root = (await asSchema(schema).jsonSchema) as Node;
    expect(root.type).toBe("object");
    walk(root, name);
    expect(problems).toEqual([]);
  });

  it("let career insights link only to pages the app has", () => {
    for (const page of actionPages) expect(existsSync(`src/app/(app)${page}/page.tsx`), page).toBe(true);
    const linkingTo = (href: string) => careerInsightsSchema.safeParse({ ...good.careerInsights, actions: [{ title: "Next", detail: "Step", href }] }).success;
    expect(linkingTo("/jobs")).toBe(true);
    for (const href of ["/projects", "https://example.com", "javascript:alert(1)"]) expect(linkingTo(href)).toBe(false);
  });
});

describe("an answer in the wrong place", () => {
  const { ideas } = good;
  const { score, summary, ...lists } = good.interviewFeedback;
  const read = (schema: z.ZodType, value: unknown, ordersNeeded = false) => {
    const { success, data } = guarded(schema, ordersNeeded).safeParse(value);
    return success ? data : null;
  };

  // All four are answers of gpt-oss-20b, which could not repair them either.
  it.each([
    ["a list without its name", SCHEMAS.ideas, { orders: ["x"], answer: ideas.ideas }, ideas],
    ["without the wrapping", SCHEMAS.ideas, ideas, ideas],
    ["half of the fields next to it", SCHEMAS.interviewFeedback, { orders: [], answer: { score, summary }, ...lists }, good.interviewFeedback],
    ["all of the fields next to it", SCHEMAS.interviewFeedback, { orders: [], ...good.interviewFeedback }, good.interviewFeedback],
  ])("is accepted: %s", (_, schema, value, answer) => expect(read(schema, value)?.answer).toEqual(answer));

  it("still has to follow the rules, and to name the orders where they are cut out", () => {
    expect(read(SCHEMAS.ideas, { orders: [], answer: ideas.ideas.slice(1) })).toBeNull();
    expect(read(SCHEMAS.ideas, { orders: [] })).toBeNull();
    for (const value of [ideas, { answer: ideas }]) {
      expect(read(SCHEMAS.ideas, value)?.orders).toEqual([]);
      expect(read(SCHEMAS.ideas, value, true)).toBeNull();
    }
    expect(read(SCHEMAS.ideas, { orders: ["x"], answer: ideas.ideas }, true)?.orders).toEqual(["x"]);
    for (const value of [null, "text", [], 7]) expect(read(SCHEMAS.ideas, value)).toBeNull();
  });
});
