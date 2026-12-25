import "server-only";
import { generateText, Output, streamText, type LanguageModel } from "ai";
import type { z } from "zod";
import { logger } from "../logger";
import {
  analyzeResumeHeuristically,
  interviewFeedbackHeuristically,
  jobMatchHeuristically,
  measureResume,
  mockInterviewReply,
  nextMockQuestion,
  resolveRole,
  scoreSignals,
  skillGapHeuristically,
} from "../analysis/engine";
import { careerInsightsHeuristically, ideasHeuristically, quizHeuristically } from "../analysis/market";
import type { ChatMessage, Profile } from "../db/schema";
import { PROMPTS } from "./prompts";
import { redact, type RedactedPrompt } from "./redact";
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

export type ProviderName = "groq" | "nim" | "offline";

/**
 * Until the provider chain lands, every task runs on the offline engine: no user data
 * leaves the server. The model-backed paths below stay unused.
 */
function resolveProvider(): { name: ProviderName; model?: LanguageModel } {
  return { name: "offline" };
}

const provider = resolveProvider();
export const activeProvider: ProviderName = provider.name;

export type AIResult<T> = { result: T; provider: ProviderName };

/** The signed-in user. Only the name is used, to take it out of the prompt and put it back in the result. */
type Candidate = { name: string };

/**
 * Runs a structured LLM call, falling back to the deterministic engine on any failure,
 * so a provider outage degrades quality instead of breaking the product. The prompt is
 * built inside the try: if redaction itself fails, nothing is sent.
 */
async function structured<S extends z.ZodType>(task: string, schema: S, prompt: () => RedactedPrompt, fallback: () => z.infer<S>): Promise<AIResult<z.infer<S>>> {
  if (!provider.model) return { result: fallback(), provider: "offline" };
  const started = Date.now();
  try {
    const { id, version, system, messages, redactions, restore } = prompt();
    const { output } = await generateText({
      model: provider.model,
      system,
      messages: [...messages],
      output: Output.object({ schema }),
      maxRetries: 2,
      abortSignal: AbortSignal.timeout(60_000),
    });
    logger.info("ai_call", { task, prompt: `${id}@${version}`, provider: provider.name, ms: Date.now() - started, redactions });
    return { result: restore(schema.parse(output)), provider: provider.name };
  } catch (err) {
    logger.error("ai_call_failed_using_fallback", { task, provider: provider.name, error: err instanceof Error ? err.message : String(err) });
    return { result: fallback(), provider: "offline" };
  }
}

export function analyzeResume(resumeText: string, candidate: Candidate) {
  const signals = measureResume(resumeText);
  return structured(
    "resume_analysis",
    resumeAnalysisSchema,
    () => redact(PROMPTS.resumeAnalysis, { resumeText, signals, scores: scoreSignals(signals) }, candidate),
    () => analyzeResumeHeuristically(resumeText),
  );
}

export function skillGap(resumeText: string, targetRole: string, candidate: Candidate) {
  const baseline = skillGapHeuristically(resumeText, targetRole);
  return structured(
    "skill_gap",
    skillGapSchema,
    () => redact(PROMPTS.skillGap, { resumeText, targetRole, role: resolveRole(targetRole), readiness: baseline.readiness }, candidate),
    () => baseline,
  );
}

export function jobMatch(resumeText: string, jobDescription: string, candidate: Candidate) {
  return structured(
    "job_match",
    jobMatchSchema,
    () => redact(PROMPTS.jobMatch, { resumeText, jobDescription }, candidate),
    () => jobMatchHeuristically(resumeText, jobDescription),
  );
}

export function careerInsights(resumeText: string, profile: Profile | null, candidate: Candidate) {
  return structured(
    "career_insights",
    careerInsightsSchema,
    () => redact(PROMPTS.careerInsights, { resumeText, profile }, candidate),
    () => careerInsightsHeuristically(resumeText, profile?.targetRoles[0] ?? null),
  );
}

export async function generateQuiz(skill: string, level: string, candidate: Candidate) {
  const r = await structured(
    "quiz",
    quizSchema,
    () => redact(PROMPTS.quiz, { skill, level }, candidate),
    () => ({ questions: quizHeuristically(skill) }),
  );
  return { questions: r.result.questions, provider: r.provider };
}

export async function generateIdeas(resumeText: string, interest: string, difficulty: ProjectIdea["difficulty"], candidate: Candidate) {
  const r = await structured(
    "ideas",
    ideasSchema,
    () => redact(PROMPTS.ideas, { resumeText, interest, difficulty }, candidate),
    () => ({ ideas: ideasHeuristically(resumeText, interest, difficulty) }),
  );
  return { ideas: r.result.ideas, provider: r.provider };
}

// ── Interview ───────────────────────────────────────────
export function openingQuestion(role: string, mode: InterviewMode) {
  const label = { behavioral: "behavioural", technical: "technical", system_design: "system design" }[mode];
  return `Welcome — this is a ${label} practice interview for a ${role} role. Answer as you would in the real thing; I'll coach you after each answer.\n\nNext question: ${nextMockQuestion(mode, 0)}`;
}

/** Streams the interviewer's next turn as plain text. Calls `onDone` with the full reply for persistence. */
export function interviewTurn(
  role: string,
  mode: InterviewMode,
  history: ChatMessage[],
  candidate: Candidate,
  onDone: (text: string) => Promise<void>,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const asked = history.filter((m) => m.role === "assistant").length;
  const offlineReply = () => mockInterviewReply(mode, history.at(-1)?.content ?? "", asked);
  const model = provider.model;

  if (!model) {
    const reply = offlineReply();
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

  return new ReadableStream({
    async start(controller) {
      let full = "";
      const send = (text: string) => {
        if (!text) return;
        full += text;
        controller.enqueue(encoder.encode(text));
      };
      try {
        const { system, messages, restoreStream } = redact(PROMPTS.interviewTurn, { role, mode, history }, candidate);
        const result = streamText({ model, system, messages: [...messages], maxRetries: 1, abortSignal: AbortSignal.timeout(60_000) });
        const restored = restoreStream();
        for await (const delta of result.textStream) send(restored.push(delta));
        send(restored.flush());
      } catch (err) {
        logger.error("interview_stream_failed", { error: err instanceof Error ? err.message : String(err) });
        if (!full) send(offlineReply());
      }
      await onDone(full);
      controller.close();
    },
  });
}

export function interviewFeedback(role: string, mode: InterviewMode, history: ChatMessage[], candidate: Candidate) {
  return structured(
    "interview_feedback",
    interviewFeedbackSchema,
    () => redact(PROMPTS.interviewFeedback, { role, mode, history }, candidate),
    () => interviewFeedbackHeuristically(history),
  );
}
