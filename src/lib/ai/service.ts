import "server-only";
import type { z } from "zod";
import { env } from "../env";
import { errorForLog, logger } from "../logger";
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
import { arrangeQuiz } from "../analysis/quiz";
import type { ChatMessage, Profile } from "../db/schema";
import type { AIProviderName } from "../env-schema";
import { callLog, withoutGoneModels } from "./calls";
import { generate, stream } from "./chain";
import { PROMPTS } from "./prompts";
import { answersToReview } from "./prompts/interview-feedback";
import type { Prompt } from "./prompts/types";
import { providerChain, type Provider } from "./providers";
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

const providers = providerChain(env);
const chainName = (chain: readonly Provider[]) => chain.map((p) => p.name).join(",") || "offline";

/** The providers this server is set up to try, such as "groq-primary,groq-secondary", or "offline" when there are none. */
export const configuredChain = chainName(providers);

/** The same without a provider whose model is gone, for the health check. */
export const activeChain = async () => chainName(await withoutGoneModels(providers));

export type AIResult<T> = { result: T; provider: AIProviderName | "offline" };

/** The signed-in user. The name is taken out of the prompt and put back in the result; the id is only for our own records. */
type Candidate = { id: string; name: string };

/** Redacts the input and builds the prompt. If that fails, nothing may be sent, so there is no prompt. */
function prepare<I extends object>(task: string, prompt: Prompt<I>, input: I, candidate: Candidate): RedactedPrompt | null {
  if (!providers.length) return null;
  try {
    return redact(prompt, input, candidate);
  } catch (err) {
    logger.error("ai_redaction_failed", { task, error: err instanceof Error ? err.name : "unknown" });
    return null;
  }
}

const offlineRow = (started: number) => ({ provider: "offline", model: null, attempt: 1, status: "ok", errorCode: null, latencyMs: Math.round(performance.now() - started), inputTokens: null, outputTokens: null }) as const;

/**
 * Runs a task on the provider chain, or on the deterministic engine when no provider gives a usable answer,
 * so an outage degrades quality instead of breaking the product.
 */
async function structured<I extends object, T, F extends T | null = T>(
  task: string,
  prompt: Prompt<I>,
  input: I,
  schema: z.ZodType<T>,
  candidate: Candidate,
  /** May return null when the engine has no answer either. */
  fallback: () => F,
  useModels = true,
): Promise<AIResult<T | F>> {
  const log = callLog(task, prompt, candidate.id);
  const ready = useModels ? prepare(task, prompt, input, candidate) : null;
  if (ready) {
    const answer = await generate({ providers, prompt: ready, schema, onAttempt: (a) => log.add(a, ready.redactions) });
    if (answer) {
      await log.saved();
      return { result: ready.restore(answer.output), provider: answer.provider };
    }
    logger.error("ai_call_failed_using_fallback", { task });
  }
  const started = performance.now();
  const result = fallback();
  if (result !== null) log.add(offlineRow(started));
  await log.saved();
  return { result, provider: "offline" };
}

export function analyzeResume(resumeText: string, candidate: Candidate) {
  const signals = measureResume(resumeText);
  return structured(
    "resume_analysis",
    PROMPTS.resumeAnalysis,
    { resumeText, signals, scores: scoreSignals(signals) },
    resumeAnalysisSchema,
    candidate,
    () => analyzeResumeHeuristically(resumeText),
  );
}

export function skillGap(resumeText: string, targetRole: string, candidate: Candidate) {
  const baseline = skillGapHeuristically(resumeText, targetRole);
  const role = resolveRole(targetRole);
  return structured(
    "skill_gap",
    PROMPTS.skillGap,
    { resumeText, targetRole, role, readiness: baseline.readiness },
    skillGapSchema(role.areas.map((a) => a.area)),
    candidate,
    () => baseline,
  );
}

export function jobMatch(resumeText: string, jobDescription: string, candidate: Candidate) {
  return structured(
    "job_match",
    PROMPTS.jobMatch,
    { resumeText, jobDescription },
    jobMatchSchema,
    candidate,
    () => jobMatchHeuristically(resumeText, jobDescription),
  );
}

export function careerInsights(resumeText: string, profile: Profile | null, candidate: Candidate) {
  return structured(
    "career_insights",
    PROMPTS.careerInsights,
    { resumeText, profile },
    careerInsightsSchema,
    candidate,
    () => careerInsightsHeuristically(resumeText, profile?.targetRoles[0] ?? null),
  );
}

/**
 * The questions to store, with the options in a new random order each time. Only `question` and `options` may be sent to
 * the browser. They are null when no model answered and the subject has no offline bank. Without a level only the bank is
 * used.
 */
export async function generateQuiz(skill: string, level: string | null, candidate: Candidate) {
  const fromBank = () => {
    const questions = quizHeuristically(skill);
    return questions && { questions };
  };
  const r = await structured("quiz", PROMPTS.quiz, { skill, level: level ?? "" }, quizSchema, candidate, fromBank, level !== null);
  return { questions: r.result && arrangeQuiz(r.result.questions), provider: r.provider };
}

export async function generateIdeas(resumeText: string, interest: string, difficulty: ProjectIdea["difficulty"], candidate: Candidate) {
  const r = await structured(
    "ideas",
    PROMPTS.ideas,
    { resumeText, interest, difficulty },
    ideasSchema(difficulty),
    candidate,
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
  const task = "interview_turn";
  const encoder = new TextEncoder();

  return new ReadableStream({
    async start(controller) {
      const log = callLog(task, PROMPTS.interviewTurn, candidate.id);
      let full = "";
      const send = (text: string) => {
        full += text;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          // The reader has left. The reply is still finished and saved, for when they come back.
        }
      };

      const ready = prepare(task, PROMPTS.interviewTurn, { role, mode, history }, candidate);
      const answered = ready && (await stream({ providers, prompt: ready, send, onAttempt: (a) => log.add(a, ready.redactions) }));
      if (!answered) {
        if (ready) logger.error("ai_call_failed_using_fallback", { task });
        const started = performance.now();
        const asked = history.filter((m) => m.role === "assistant").length;
        const reply = mockInterviewReply(mode, history.at(-1)?.content ?? "", asked);
        log.add(offlineRow(started));
        for (const chunk of reply.match(/\S+\s*/g) ?? []) {
          send(chunk);
          await new Promise((r) => setTimeout(r, 18));
        }
      }
      const [saved] = await Promise.allSettled([onDone(full), log.saved()]);
      if (saved.status === "rejected") {
        // Next.js prints whatever error ends the stream, and a failed query's message quotes the whole interview.
        logger.error("interview_reply_not_saved", errorForLog(saved.reason));
        controller.error(new Error("The interview reply could not be saved"));
        return;
      }
      try {
        controller.close();
      } catch {
        // Already closed by the reader.
      }
    },
  });
}

export function interviewFeedback(role: string, mode: InterviewMode, history: ChatMessage[], candidate: Candidate) {
  return structured(
    "interview_feedback",
    PROMPTS.interviewFeedback,
    { role, mode, history },
    interviewFeedbackSchema(answersToReview(history)),
    candidate,
    () => interviewFeedbackHeuristically(history),
  );
}
