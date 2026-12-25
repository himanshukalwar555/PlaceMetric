import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeResumeHeuristically, improveBullet, interviewFeedbackHeuristically, jobMatchHeuristically, measureResume,
  mockInterviewReply, resolveRole, scoreAnswer, skillGapHeuristically, splitBullets,
} from "@/lib/analysis/engine";
import { ASSESSMENT_SKILLS, careerInsightsHeuristically, ideasHeuristically, quizHeuristically } from "@/lib/analysis/market";
import { answersToReview } from "@/lib/ai/prompts/interview-feedback";
import { careerInsightsSchema, ideasSchema, interviewFeedbackSchema, jobMatchSchema, quizQuestionSchema, resumeAnalysisSchema, skillGapSchema } from "@/lib/ai/schemas";

const resume = readFileSync(path.join(import.meta.dirname, "fixtures/resume.txt"), "utf8");
const JD = "Job Title: Backend Engineer\nCompany: Ledgerline\nWe need 2+ years with Java, Spring Boot, PostgreSQL, Kafka, Docker and REST APIs.";

describe("resume signals", () => {
  it("uses explicit bullets and ignores the summary line", () => {
    const bullets = splitBullets(resume);
    expect(bullets.some((b) => b.startsWith("Final-year"))).toBe(false);
    expect(bullets).toContain("Built REST APIs with Express and PostgreSQL serving 3 internal teams");
  });

  it("detects contact details, sections and weak phrasing", () => {
    const s = measureResume(resume);
    expect(s.hasEmail && s.hasPhone && s.hasLinkedIn && s.hasPortfolio).toBe(true);
    expect(Object.values(s.sections).every(Boolean)).toBe(true);
    expect(s.weakPhrases).toEqual(expect.arrayContaining(["responsible for", "helped with"]));
    expect(s.quantifiedRatio).toBeGreaterThan(0.3);
  });

  it("scores a thin resume lower than a complete one", () => {
    const thin = analyzeResumeHeuristically("Rahul. Student. I know Python and I worked on some projects for my college in my free time and I like coding a lot because it is fun and I want to learn more about computers and software engineering and become a developer someday at a big company like Google maybe.");
    expect(thin.overallScore).toBeLessThan(analyzeResumeHeuristically(resume).overallScore);
  });
});

describe("improveBullet", () => {
  it("replaces weak openers with an action verb", () => {
    expect(improveBullet("Responsible for working on the payments reconciliation service in Node.js")).toMatch(/^Built the payments reconciliation service in Node\.js, \[result/);
    expect(improveBullet("Helped with writing unit tests using Jest")).toMatch(/^Wrote unit tests using Jest/);
  });
  it("keeps bullets that already start with an action verb", () => {
    expect(improveBullet("Built a CLI for log parsing")).toMatch(/^Built a CLI for log parsing, \[result/);
  });
});

describe("structured outputs match the LLM schemas (offline mode parity)", () => {
  it("resume analysis", () => expect(() => resumeAnalysisSchema.parse(analyzeResumeHeuristically(resume))).not.toThrow());
  it.each(["Data Scientist", "Quantum Gardener"])("skill gap for a %s", (role) => {
    expect(() => skillGapSchema(resolveRole(role).areas.map((a) => a.area)).parse(skillGapHeuristically(resume, role))).not.toThrow();
  });
  it("job match", () => expect(() => jobMatchSchema.parse(jobMatchHeuristically(resume, JD))).not.toThrow());
  it("career insights", () => expect(() => careerInsightsSchema.parse(careerInsightsHeuristically(resume, "Backend Engineer"))).not.toThrow());
  // Not quizSchema: two banks have 6 questions.
  it.each([...ASSESSMENT_SKILLS, "Anything else"])("%s quiz", (skill) => quizHeuristically(skill).forEach((q) => expect(() => quizQuestionSchema.parse(q)).not.toThrow()));
  it.each(["beginner", "intermediate", "advanced"] as const)("%s ideas", (difficulty) => {
    for (const interest of ["", "fintech"]) expect(() => ideasSchema(difficulty).parse({ ideas: ideasHeuristically(resume, interest, difficulty) })).not.toThrow();
  });
  it.each([1, 12])("interview feedback on %i answers, each with a review", (answers) => {
    const msgs = Array.from({ length: answers }, (_, i) => [
      { role: "assistant" as const, content: `Hi.\n\nNext question: Tell me about project ${i + 1}.` },
      { role: "user" as const, content: "I built X." },
    ]).flat();
    expect(answersToReview(msgs)).toEqual({ min: answers, max: answers });
    expect(() => interviewFeedbackSchema(answersToReview(msgs)).parse(interviewFeedbackHeuristically(msgs))).not.toThrow();
  });
});

describe("skill gap", () => {
  it("reports readiness within bounds and lists critical gaps first in the roadmap", () => {
    const g = skillGapHeuristically(resume, "backend developer");
    expect(g.targetRole).toBe("Backend Engineer");
    expect(g.readiness).toBeGreaterThan(0);
    expect(g.readiness).toBeLessThanOrEqual(100);
    expect(g.missingSkills.find((m) => m.name === "System Design")?.importance).toBe("critical");
    expect(g.roadmap[0]!.title).toBe("Close the screening gaps");
  });
});

describe("job match", () => {
  it("splits JD skills into matched and missing, and reads the company", () => {
    const m = jobMatchHeuristically(resume, JD);
    expect(m.company).toBe("Ledgerline");
    expect(m.matchedKeywords).toEqual(expect.arrayContaining(["PostgreSQL", "Docker", "REST APIs"]));
    expect(m.missingKeywords).toEqual(expect.arrayContaining(["Java", "Kafka"]));
  });
});

describe("interview coaching", () => {
  it("rates structured, quantified answers above vague ones", () => {
    const strong = "The situation was a slow report. My task was to fix it. I added caching and as a result latency dropped 40%, and I learned to measure first. ".repeat(2);
    expect(scoreAnswer(strong)).toBeGreaterThan(scoreAnswer("I did my best."));
  });
  it("always asks a next question", () => {
    expect(mockInterviewReply("technical", "answer", 1)).toContain("Next question:");
  });
});

describe("contact links", () => {
  const portfolio = (text: string) => measureResume(text).hasPortfolio;
  it.each(["https://portfolio.dev | https://linkedin.com/in/x", "https://in.linkedin.com/in/x | https://portfolio.dev", "github.com/x", "behance.net/x"])("finds a portfolio in %s", (text) => expect(portfolio(text)).toBe(true));
  it.each(["https://linkedin.com/in/x", "https://www.linkedin.com/in/x", "HTTPS://in.LinkedIn.com/in/x", "portfolio on request"])("finds none in %s", (text) => expect(portfolio(text)).toBe(false));
});

describe("experience asked for", () => {
  const years = (jd: string) => /asks for (\d+)\+ years/.exec(jobMatchHeuristically(resume, jd).summary)?.[1];
  it.each([
    ["We need 2+ years with Java", "2"],
    ["3-5 yrs of experience", "5"],
    ["12 Years of experience", "12"],
    ["Founded 100 years ago. Needs 4 years.", "4"],
    ["Freshers welcome", undefined],
  ])("%s", (jd, expected) => expect(years(jd)).toBe(expected));
});

// These run when every provider has failed, on a server that other people's requests share.
describe("40,000 characters of anything", () => {
  const units = ["a", "1", " ", "\n", "\r", "\u2028", ".", "-", "@", "a@", "a.", "a-", "@a-", "1 ", "1(", "1.", "http://", "http://linkedin", "https://a ", "role ", "role:", "company", "Company\n", "at A", "1 years", "\u2022 ", "- a ", "ing", "worked on", "Next question:", "a b c d e f\n"];
  const fill = (unit: string) => unit.repeat(Math.ceil(40_000 / unit.length)).slice(0, 40_000);

  const time = (run: () => unknown) => {
    const started = performance.now();
    run();
    return performance.now() - started;
  };

  it("never holds up the server", () => {
    for (const unit of units) {
      for (const text of [fill(unit), `1${fill(unit)}x`, `Company${fill(unit)}linkedin@a.b`]) {
        for (const run of [
          () => analyzeResumeHeuristically(text),
          () => skillGapHeuristically(text, "Backend Engineer"),
          () => jobMatchHeuristically(text, text),
          () => careerInsightsHeuristically(text, "Backend Engineer"),
          () => ideasHeuristically(text, "farming", "beginner"),
          () => interviewFeedbackHeuristically([{ role: "assistant", content: text }, { role: "user", content: text }]),
        ]) {
          // Normally under 60 ms. The patterns this guards against took 400 to 1,600.
          let ms = time(run);
          for (let again = 0; ms > 300 && again < 2; again++) ms = Math.min(ms, time(run)); // The machine may have been busy.
          if (ms > 300) expect.fail(`${Math.round(ms)} ms for ${JSON.stringify(text.slice(0, 20))}: ${run}`);
        }
      }
    }
  }, 60_000);
});
