import "server-only";
import type { z } from "zod";
import { env } from "../env";
import { errorForLog, logger } from "../logger";
import {
  analyzeResumeHeuristically,
  compareSkills,
  interviewFeedbackHeuristically,
  jobMatchHeuristically,
  measureResume,
  mockCoaching,
  mockInterviewReply,
  nextMockQuestion,
  resolveRole,
  roadmapSkills,
  scoreSignals,
  skillGapHeuristically,
} from "../analysis/engine";
import { careerInsightsHeuristically, ideasHeuristically, quizHeuristically } from "../analysis/market";
import { arrangeQuiz } from "../analysis/quiz";
import type { ChatMessage, Profile } from "../db/schema";
import type { AIProviderName } from "../env-schema";
import { resourcesFor } from "../knowledge/context";
import type { Resource } from "../knowledge/schema";
import { callLog, withoutGoneModels } from "./calls";
import { stream } from "./chain";
import { ASKS_AGAIN, generateGuarded } from "./guard";
import { PROMPTS } from "./prompts";
import { answersToReview } from "./prompts/interview-feedback";
import type { TurnStep } from "./prompts/interview-turn";
import type { Prompt } from "./prompts/types";
import { providerChain, type Provider } from "./providers";
import { redact, type RedactedPrompt } from "./redact";
import {
  careerInsightsSchema,
  ideasSchema,
  interviewFeedbackSchema,
  jobMatchSchema,
  quizSchema,
  refOf,
  resumeAnalysisSchema,
  skillGapSchema,
  type InterviewMode,
  type ProjectIdea,
  type SavedJobMatch,
  type SavedSkillGap,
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
    const answer = await generateGuarded({
      providers,
      prompt: ready,
      schema,
      ordersNeeded: ASKS_AGAIN.has(task),
      rebuild: (orders) => {
        logger.warn("ai_orders_in_input", { task, found: orders.length });
        return ASKS_AGAIN.has(task) ? redact(prompt, input, candidate, orders) : null;
      },
      onAttempt: (a) => log.add(a, ready.redactions),
    });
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

/** From the reference in an output, which the schema has checked, to the id in the knowledge base. */
const citing = (offered: Resource[]) => {
  const ids = new Map(offered.map((r, i) => [refOf(i), r.id]));
  return (ref: string) => ids.get(ref)!;
};

export async function skillGap(resumeText: string, targetRole: string, candidate: Candidate): Promise<AIResult<SavedSkillGap>> {
  const skills = roadmapSkills(resumeText, targetRole);
  const resources = await resourcesFor(skills.flat(), `${targetRole}: ${skills.flat().join(", ")}`, candidate.name);
  const baseline = skillGapHeuristically(resumeText, targetRole, resources);
  const role = resolveRole(targetRole);
  const { result, provider } = await structured(
    "skill_gap",
    PROMPTS.skillGap,
    { resumeText, targetRole, role, readiness: baseline.readiness, resources },
    skillGapSchema(role.areas.map((a) => a.area), resources.length),
    candidate,
    () => baseline,
  );
  const id = citing(resources);
  return { result: { ...result, roadmap: result.roadmap.map((phase) => ({ ...phase, resources: [...new Set(phase.resources.map(id))] })) }, provider };
}

export async function jobMatch(resumeText: string, jobDescription: string, candidate: Candidate): Promise<AIResult<SavedJobMatch>> {
  const resources = await resourcesFor(compareSkills(resumeText, jobDescription).missing, jobDescription, candidate.name);
  const { result, provider } = await structured(
    "job_match",
    PROMPTS.jobMatch,
    { resumeText, jobDescription, resources },
    jobMatchSchema(resources.length),
    candidate,
    () => jobMatchHeuristically(resumeText, jobDescription, resources),
  );
  const id = citing(resources);
  const cited = result.resources.map((r) => ({ ...r, resource: id(r.resource) }));
  return { result: { ...result, resources: cited.filter((r, i) => cited.findIndex((o) => o.resource === r.resource) === i) }, provider };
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
/** `first` is the first planned question, if there is a plan. */
export function openingQuestion(role: string, mode: InterviewMode, first = nextMockQuestion(mode, 0)) {
  const label = { behavioral: "behavioural", technical: "technical", system_design: "system design" }[mode];
  return `Welcome — this is a ${label} practice interview for a ${role} role. Answer as you would in the real thing; I'll coach you after each answer.\n\nNext question: ${first}`;
}

const MARKER = "next question:";
const LAST = "That was the last question. End the interview to get your feedback.";

/** Passes streamed text on until a model announces a question although we add our own. Spaces and marks before that are left out as well. */
export function coachingOnly(send: (text: string) => void) {
  let held = "";
  let ended = false;
  return {
    push(text: string) {
      if (ended) return;
      held += text;
      const at = held.toLowerCase().indexOf(MARKER);
      ended = at >= 0;
      const end = held.slice(0, ended ? at : Math.max(0, held.length - MARKER.length + 1)).replace(/[\s*_#]+$/, "").length;
      if (end) send(held.slice(0, end));
      held = held.slice(end);
    },
    flush() {
      const rest = held.trimEnd();
      if (!ended && rest) send(rest);
      ended = true;
    },
  };
}

/** Streams the interviewer's next turn as plain text. Calls `onDone` with the full reply for persistence. */
export function interviewTurn(
  role: string,
  mode: InterviewMode,
  history: ChatMessage[],
  { notes, next }: TurnStep,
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

      const ready = prepare(task, PROMPTS.interviewTurn, { role, mode, history, notes, next }, candidate);
      const coaching = next && next.kind !== "follow_up" ? coachingOnly(send) : null;
      const answered = ready && (await stream({ providers, prompt: ready, send: coaching?.push ?? send, onAttempt: (a) => log.add(a, ready.redactions) }));
      coaching?.flush();
      if (!answered) {
        if (ready) logger.error("ai_call_failed_using_fallback", { task });
        const started = performance.now();
        const asked = history.filter((m) => m.role === "assistant").length;
        const last = history.at(-1)?.content ?? "";
        const reply = next ? mockCoaching(last) : mockInterviewReply(mode, last, asked);
        log.add(offlineRow(started));
        for (const chunk of reply.match(/\S+\s*/g) ?? []) {
          send(chunk);
          await new Promise((r) => setTimeout(r, 18));
        }
      }
      // Also when a model was to ask a follow-up and did not, or its reply broke off.
      if (next && !full.toLowerCase().includes(MARKER)) send(`${full ? "\n\n" : ""}${next.kind === "end" ? LAST : `Next question: ${next.text}`}`);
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

/** `notes` are those on the questions from the knowledge base that were answered. */
export function interviewFeedback(role: string, mode: InterviewMode, history: ChatMessage[], notes: { question: string; strong: string[] }[], candidate: Candidate) {
  return structured(
    "interview_feedback",
    PROMPTS.interviewFeedback,
    { role, mode, history, notes: notes.map(({ question, strong }) => ({ question, strong })) },
    interviewFeedbackSchema(answersToReview(history)),
    candidate,
    () => interviewFeedbackHeuristically(history),
  );
}
