import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeResumeHeuristically, improveBullet, interviewFeedbackHeuristically, jobMatchHeuristically, measureResume,
  mockInterviewReply, scoreAnswer, skillGapHeuristically, splitBullets,
} from "@/lib/analysis/engine";
import { careerInsightsHeuristically, ideasHeuristically, quizHeuristically } from "@/lib/analysis/market";
import { careerInsightsSchema, interviewFeedbackSchema, jobMatchSchema, projectIdeaSchema, quizQuestionSchema, resumeAnalysisSchema, skillGapSchema } from "@/lib/ai/schemas";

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
  it("skill gap", () => expect(() => skillGapSchema.parse(skillGapHeuristically(resume, "Data Scientist"))).not.toThrow());
  it("skill gap for an unknown role", () => expect(() => skillGapSchema.parse(skillGapHeuristically(resume, "Quantum Gardener"))).not.toThrow());
  it("job match", () => expect(() => jobMatchSchema.parse(jobMatchHeuristically(resume, JD))).not.toThrow());
  it("career insights", () => expect(() => careerInsightsSchema.parse(careerInsightsHeuristically(resume, "Backend Engineer"))).not.toThrow());
  it("quiz", () => quizHeuristically("SQL").forEach((q) => expect(() => quizQuestionSchema.parse(q)).not.toThrow()));
  it("ideas", () => ideasHeuristically(resume, "fintech", "advanced").forEach((i) => expect(() => projectIdeaSchema.parse(i)).not.toThrow()));
  it("interview feedback", () => {
    const msgs = [{ role: "assistant" as const, content: "Hi.\n\nNext question: Tell me about a project." }, { role: "user" as const, content: "I built X." }];
    expect(() => interviewFeedbackSchema.parse(interviewFeedbackHeuristically(msgs))).not.toThrow();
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
