import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output, streamText, type LanguageModel } from "ai";
import type { z } from "zod";
import { env } from "../env";
import { logger } from "../logger";
import {
  analyzeResumeHeuristically,
  interviewFeedbackHeuristically,
  jobMatchHeuristically,
  measureResume,
  mockInterviewReply,
  nextMockQuestion,
  scoreSignals,
  skillGapHeuristically,
} from "../analysis/engine";
import { careerInsightsHeuristically, ideasHeuristically, MARKET, quizHeuristically, TRENDING } from "../analysis/market";
import { resolveRole } from "../analysis/engine";
import type { ChatMessage } from "../db/schema";
import {
  careerInsightsSchema,
  ideasSchema,
  interviewFeedbackSchema,
  jobMatchSchema,
  quizSchema,
  resumeAnalysisSchema,
  skillGapSchema,
  type InterviewMode,
  type ProjectIdea,
} from "./schemas";

export type ProviderName = "anthropic" | "openai" | "mock";

function resolveProvider(): { name: ProviderName; model?: LanguageModel } {
  const wanted = env.AI_PROVIDER;
  if ((wanted === "anthropic" || wanted === "auto") && env.ANTHROPIC_API_KEY) {
    return { name: "anthropic", model: createAnthropic({ apiKey: env.ANTHROPIC_API_KEY })(env.AI_MODEL || "claude-sonnet-5-5") };
  }
  if ((wanted === "openai" || wanted === "auto") && env.OPENAI_API_KEY) {
    return { name: "openai", model: createOpenAI({ apiKey: env.OPENAI_API_KEY })(env.AI_MODEL || "gpt-5-mini") };
  }
  if (wanted !== "auto" && wanted !== "mock") logger.warn("ai_provider_missing_key", { wanted });
  return { name: "mock" };
}

const provider = resolveProvider();
export const activeProvider: ProviderName = provider.name;

const SYSTEM = `You are PlaceMetric, a senior career coach and technical recruiter who has screened thousands of resumes for Indian and global tech employers.
Be specific, evidence-based and kind but direct. Never invent experience the candidate does not have.
Use Indian context where relevant (campus placements, CTC in LPA). Write in plain, concise English.`;

export type AIResult<T> = { result: T; provider: ProviderName };

/**
 * Runs a structured LLM call, falling back to the deterministic engine on any failure,
 * so a provider outage degrades quality instead of breaking the product.
 */
async function structured<S extends z.ZodType>(task: string, schema: S, prompt: string, fallback: () => z.infer<S>): Promise<AIResult<z.infer<S>>> {
  if (!provider.model) return { result: fallback(), provider: "mock" };
  const started = Date.now();
  try {
    const { output } = await generateText({
      model: provider.model,
      system: SYSTEM,
      prompt,
      output: Output.object({ schema }),
      maxRetries: 2,
      abortSignal: AbortSignal.timeout(60_000),
    });
    logger.info("ai_call", { task, provider: provider.name, ms: Date.now() - started });
    return { result: schema.parse(output), provider: provider.name };
  } catch (err) {
    logger.error("ai_call_failed_using_fallback", { task, provider: provider.name, error: err instanceof Error ? err.message : String(err) });
    return { result: fallback(), provider: "mock" };
  }
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n…[truncated]` : s);

export function analyzeResume(text: string) {
  const signals = measureResume(text);
  const measured = scoreSignals(signals);
  return structured(
    "resume_analysis",
    resumeAnalysisSchema,
    `Analyse this resume.

Measured signals (treat as ground truth; keep your scores within ±10 of these unless the text clearly justifies otherwise):
${JSON.stringify({ ...measured, wordCount: signals.wordCount, quantifiedBulletRatio: signals.quantifiedRatio.toFixed(2), weakPhrases: signals.weakPhrases, sectionsFound: signals.sections, detectedSkills: signals.skills.map((s) => s.name) })}

Score sections named exactly: Impact, Clarity, Structure, Keywords, Contact & links.
For bulletRewrites, quote the original bullet verbatim and use [X%]/[N] placeholders where a metric is unknown — never fabricate numbers.

<resume>
${clip(text, 14_000)}
</resume>`,
    () => analyzeResumeHeuristically(text),
  );
}

export function skillGap(resumeText: string, targetRole: string) {
  const baseline = skillGapHeuristically(resumeText, targetRole);
  const profile = resolveRole(targetRole);
  return structured(
    "skill_gap",
    skillGapSchema,
    `Build a skill-gap report and learning roadmap for a candidate targeting: "${targetRole}".

Reference profile for this role: ${JSON.stringify({ critical: profile.critical, important: profile.important, niceToHave: profile.niceToHave, areas: profile.areas.map((a) => a.area) })}
Baseline readiness from keyword analysis: ${baseline.readiness}. Use the same radar areas.
Roadmap: 3-4 phases, realistic for someone studying ~10 hours/week, each with a portfolio project. Prefer free, well-known resources (official docs, freeCodeCamp, NPTEL, Coursera audit).

<resume>
${clip(resumeText, 12_000)}
</resume>`,
    () => baseline,
  );
}

export function jobMatch(resumeText: string, jobDescription: string) {
  return structured(
    "job_match",
    jobMatchSchema,
    `Compare the resume against the job description. Score fit 0-100 the way a recruiter would at the screening stage.
matchedKeywords/missingKeywords: concrete skills or requirements from the JD. The cover letter opener must reference the specific company/role and one real achievement from the resume.

<job_description>
${clip(jobDescription, 10_000)}
</job_description>

<resume>
${clip(resumeText, 10_000)}
</resume>`,
    () => jobMatchHeuristically(resumeText, jobDescription),
  );
}

export function careerInsights(resumeText: string, profile: { targetRole?: string | null; experience: string; branch?: string | null; graduationYear?: number | null }) {
  return structured(
    "career_insights",
    careerInsightsSchema,
    `Produce career intelligence for this person.
Profile: ${JSON.stringify(profile)}
Indicative Indian market data to stay consistent with (CTC, LPA): ${JSON.stringify(MARKET)}
Trending skills: ${JSON.stringify(TRENDING)}
Recommend 3 paths ranked by fit. action hrefs must be one of /resume /skills /learning /interview /jobs /assessments /ideas.

<resume>
${clip(resumeText, 10_000)}
</resume>`,
    () => careerInsightsHeuristically(resumeText, profile.targetRole),
  );
}

export async function generateQuiz(skill: string, level: string) {
  const r = await structured(
    "quiz",
    quizSchema,
    `Write 8 multiple-choice questions assessing ${level}-level knowledge of ${skill}, as asked in Indian campus placement tests and technical screens.
Each has exactly 4 options and one unambiguous correct answer. Vary the position of the correct answer. Explanations: one sentence.`,
    () => ({ questions: quizHeuristically(skill) }),
  );
  return { questions: r.result.questions, provider: r.provider };
}

export async function generateIdeas(resumeText: string, interest: string, difficulty: ProjectIdea["difficulty"]) {
  const r = await structured(
    "ideas",
    ideasSchema,
    `Suggest 3 original portfolio project ideas at ${difficulty} level that would make this candidate stand out to recruiters.
${interest ? `They're interested in: ${interest}.` : ""} Ideas should solve a real problem (ideally relevant to Indian students or local businesses), avoid clichés like to-do apps or weather apps, and use skills they have plus one stretch skill.
The resumeBullet should use [X%]/[N] placeholders for metrics.

<resume>
${clip(resumeText, 6_000)}
</resume>`,
    () => ({ ideas: ideasHeuristically(resumeText, interest, difficulty) }),
  );
  return { ideas: r.result.ideas, provider: r.provider };
}

// ── Interview ───────────────────────────────────────────
const MODE_BRIEF: Record<InterviewMode, string> = {
  behavioral: "a behavioural interview using STAR-style follow-ups",
  technical: "a technical interview on fundamentals, debugging and trade-offs for this role",
  system_design: "a system design interview, probing requirements, APIs, data models, scaling and trade-offs",
};

function interviewerSystem(role: string, mode: InterviewMode) {
  return `${SYSTEM}
You are conducting ${MODE_BRIEF[mode]} for a ${role} candidate.
Rules: ask exactly one question at a time. After each answer, give 1-2 sentences of candid coaching, then ask the next question on its own line starting with "Next question:". Keep turns under 120 words. Never answer the question for the candidate.`;
}

export function openingQuestion(role: string, mode: InterviewMode) {
  const label = { behavioral: "behavioural", technical: "technical", system_design: "system design" }[mode];
  return `Welcome — this is a ${label} practice interview for a ${role} role. Answer as you would in the real thing; I'll coach you after each answer.\n\nNext question: ${nextMockQuestion(mode, 0)}`;
}

/** Streams the interviewer's next turn as plain text. Calls `onDone` with the full reply for persistence. */
export function interviewTurn(role: string, mode: InterviewMode, history: ChatMessage[], onDone: (text: string) => Promise<void>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const asked = history.filter((m) => m.role === "assistant").length;

  if (!provider.model) {
    const reply = mockInterviewReply(mode, history.at(-1)?.content ?? "", asked);
    return new ReadableStream({
      async start(controller) {
        for (const chunk of reply.match(/\S+\s*/g) ?? []) {
          controller.enqueue(encoder.encode(chunk));
          await new Promise((r) => setTimeout(r, 18));
        }
        await onDone(reply);
        controller.close();
      },
    });
  }

  const result = streamText({
    model: provider.model,
    system: interviewerSystem(role, mode),
    messages: history.map((m) => ({ role: m.role, content: m.content })),
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(60_000),
  });

  return new ReadableStream({
    async start(controller) {
      let full = "";
      try {
        for await (const delta of result.textStream) {
          full += delta;
          controller.enqueue(encoder.encode(delta));
        }
      } catch (err) {
        logger.error("interview_stream_failed", { error: err instanceof Error ? err.message : String(err) });
        if (!full) {
          full = mockInterviewReply(mode, history.at(-1)?.content ?? "", asked);
          controller.enqueue(encoder.encode(full));
        }
      }
      await onDone(full);
      controller.close();
    },
  });
}

export function interviewFeedback(role: string, mode: InterviewMode, messages: ChatMessage[]) {
  return structured(
    "interview_feedback",
    interviewFeedbackSchema,
    `Review this ${mode} practice interview for a ${role} role. Rate each answered question 1-5 and score the overall performance 0-100.

<transcript>
${clip(messages.map((m) => `${m.role === "assistant" ? "Interviewer" : "Candidate"}: ${m.content}`).join("\n\n"), 16_000)}
</transcript>`,
    () => interviewFeedbackHeuristically(messages),
  );
}
