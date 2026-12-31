import "server-only";
import { runTurn } from "../ai/agent";
import { callLog, offlineRow, withoutGoneModels } from "../ai/calls";
import { createEmbedder } from "../ai/embeddings";
import { PROMPTS } from "../ai/prompts";
import { HISTORY_MESSAGES } from "../ai/prompts/coach";
import { providerChain, type Provider } from "../ai/providers";
import { redact } from "../ai/redact";
import { GROQ_DAILY_REQUESTS, GROQ_DAILY_TOKENS, groqUse } from "../admin";
import { latestAnalysis, latestResume, latestSkillGap, skillsIn } from "../data";
import { getDb, type Database } from "../db";
import { EMBEDDING_DIMENSIONS } from "../db/schema";
import { env } from "../env";
import { ApiError } from "../http";
import { searchKnowledge } from "../knowledge/search";
import { errorForLog, logger } from "../logger";
import { answerFilter } from "./answer";
import { screenListings } from "./screen";
import { showSources, type PagePath, type SavedSource, type ShownSource } from "./sources";
import { continueConversation, saveAnswer, startConversation, type Goal } from "./store";
import { COACH_TOOLS, coachTools, type ToolName } from "./tools";

/** What the page gets while a turn runs, in this order as far as it happens. */
export type CoachEvent =
  | { type: "started"; conversationId: string }
  | { type: "tool"; name: ToolName }
  | { type: "text"; text: string }
  | { type: "goal"; goal: Goal }
  /** `messageId` is null if the conversation was deleted meanwhile. `provider` is "offline" when no model wrote the answer. */
  | { type: "done"; messageId: string | null; provider: string; sources: ShownSource[] };

type Input = { user: { id: string; name: string }; /** Null starts a new one. */ conversationId: string | null; message: string };

const TASK = "coach";
const SCREEN_TASK = "coach_job_screen";
const providers = providerChain(env);
const embedder = createEmbedder(env, EMBEDDING_DIMENSIONS);

/** The coach stops using a Groq model at this share of what the free plan allows it in a day, so that the reports can go on. */
export const COACH_SHARE = 0.6;
/** Checking listings may not use up the time for the answer. */
const SCREEN_MS = 12_000;

const NOT_THE_COACH = "The coach can't answer right now, so this is not an answer written by it.";
const BROKE_OFF = "The answer broke off here. Ask again to get the rest.";
const NO_PAY = "I left out a pay figure, because we have no source for salaries. A job's card shows its pay when the listing states it.";

/** The models that the coach may still use today. */
export async function coachProviders(db: Database, chain: readonly Provider[] = providers): Promise<Provider[]> {
  const [working, use] = await Promise.all([withoutGoneModels(chain), groqUse(db, [])]);
  return working.filter((p) => {
    const used = p.name.startsWith("groq-") ? use.find((u) => u.model === p.modelId) : undefined;
    return !used || (used.requests < GROQ_DAILY_REQUESTS * COACH_SHARE && used.tokens < GROQ_DAILY_TOKENS * COACH_SHARE);
  });
}

/** Without a model: what a search for the words of the question finds, and the person's own reports. */
async function offlineAnswer(db: Database, userId: string, message: string): Promise<{ text: string; sources: SavedSource[] }> {
  const [{ hits }, analysis, gap] = await Promise.all([searchKnowledge(db, null, { query: message, limit: 3 }), latestAnalysis(userId), latestSkillGap(userId)]);
  const entries = hits.map((h, i): SavedSource => ({ ref: `K${i + 1}`, kind: "knowledge", id: h.id }));
  const paths: PagePath[] = analysis || gap ? [...(analysis ? ["/resume" as const] : []), ...(gap ? ["/skills" as const, "/learning" as const] : []), "/progress"] : ["/resume", "/skills"];
  const pages = paths.map((id, i): SavedSource => ({ ref: `P${i + 1}`, kind: "page", id }));
  const refs = (sources: SavedSource[]) => sources.map((s) => `[${s.ref}]`).join(" ");
  return {
    text: [
      NOT_THE_COACH,
      entries.length ? `These entries of our knowledge base share the most words with your question: ${refs(entries)}` : "Our knowledge base has nothing with the words of your question.",
      `${analysis || gap ? "Your own reports" : "Pages that can help you meanwhile"}: ${refs(pages)}`,
    ].join("\n\n"),
    sources: [...entries, ...pages],
  };
}

/**
 * One message of a person and the answer to it, which is saved. The caller has checked who the person is and counted the
 * message (coachQuota). Throws only if the conversation is not theirs or the database fails. `emit` may throw: when the
 * reader has left, the answer is finished and saved all the same.
 */
export async function coachTurn({ user, conversationId, message }: Input, emit: (event: CoachEvent) => void): Promise<void> {
  const db = await getDb();
  const tell = (event: CoachEvent) => {
    try {
      emit(event);
    } catch {
      // The reader has left.
    }
  };
  const history = conversationId ? await continueConversation(db, user.id, conversationId, message, HISTORY_MESSAGES) : [];
  if (!history) throw new ApiError(404, "not_found", "That conversation doesn't exist.");
  const id = conversationId ?? (await startConversation(db, user.id, message));
  tell({ type: "started", conversationId: id });

  const log = callLog(TASK, PROMPTS.coach, user.id);
  const screenLog = callLog(SCREEN_TASK, PROMPTS.jobScreen, user.id);
  /** Of the models. The last one that was asked wrote whatever the person has been shown. */
  let asked = "";
  const found = new Map<string, SavedSource>();
  const answer = answerFilter((ref) => found.has(ref), (text) => tell({ type: "text", text }));

  try {
    const [usable, resume] = await Promise.all([coachProviders(db), latestResume(user.id)]);
    if (usable.length) {
      // The resume is not in the prompt. redact() reads how the person writes their name in it.
      const input = { history, message, ...(resume && { resumeText: resume.content }) };
      const prompt = redact(PROMPTS.coach, input, user);
      const tools = coachTools({
        db, user, conversationId: id, prompt, embedder, found,
        embeddingModel: env.EMBEDDING_MODEL,
        resume: resume && { id: resume.id, skills: skillsIn(resume), compareText: env.EMBEDDINGS_DISABLED !== "true" },
        screen: (texts, leftMs) =>
          screenListings(texts, { providers: usable, candidate: { name: user.name, resumeText: resume?.content }, deadlineMs: Math.min(SCREEN_MS, leftMs), onAttempt: (a, redactions) => screenLog.add(a, redactions) }),
        onTool: (name) => tell({ type: "tool", name }),
        onGoal: (goal) => tell({ type: "goal", goal }),
      });
      const onAttempt: Parameters<typeof runTurn>[0]["onAttempt"] = (a, redactions) => {
        asked = a.provider;
        log.add(a, redactions);
      };
      const reply = await runTurn({ providers: usable, prompt, tools: COACH_TOOLS, run: tools.run, answer, onAttempt });
      if (reply) asked = reply.provider;
      if (reply && !reply.complete) answer.add(BROKE_OFF);
      if (reply && answer.leftOutPay()) answer.add(NO_PAY);
      if (!reply) logger.error("ai_call_failed_using_fallback", { task: TASK });
    } else if (providers.length) logger.warn("coach_out_of_quota", { providers: providers.map((p) => p.name) });
  } catch (err) {
    // Also when the redaction fails: then nothing was sent.
    logger.error("coach_turn_failed", errorForLog(err));
    if (answer.text()) answer.add(BROKE_OFF);
  }

  let provider = asked;
  let sources = answer.cited().map((ref) => found.get(ref)!);
  if (!answer.text()) {
    const started = performance.now();
    const offline = await offlineAnswer(db, user.id, message);
    answer.add(offline.text);
    ({ sources } = offline);
    provider = "offline";
    log.add(offlineRow(started));
  }
  const [messageId] = await Promise.all([saveAnswer(db, user.id, id, { content: answer.text(), sources, provider, requestId: log.requestId }), log.saved(), screenLog.saved()]);
  tell({ type: "done", messageId, provider, sources: await showSources(db, sources) });
}
