import "server-only";
import { and, eq } from "drizzle-orm";
import type { TurnStep } from "./ai/prompts/interview-turn";
import { getDb, schema } from "./db";
import { ApiError } from "./http";
import { questionsById } from "./knowledge/context";
import type { Question } from "./knowledge/schema";

export const MAX_ANSWERS = 12;

export async function ownedSession(userId: string, id: string) {
  const db = await getDb();
  const [s] = await db
    .select()
    .from(schema.interviewSessions)
    .where(and(eq(schema.interviewSessions.id, id), eq(schema.interviewSessions.userId, userId)))
    .limit(1);
  if (!s) throw new ApiError(404, "not_found", "That interview session doesn't exist.");
  return s;
}

/**
 * What follows the given number of answers. Each planned question gets one follow-up, so the first answer is to the
 * first question, the second to its follow-up, the third to the second question and so on. After the plan, or without
 * one, the model thinks of the questions.
 */
export function turnStep(plan: (Question | undefined)[], answers: number): TurnStep {
  const current = plan[Math.ceil(answers / 2) - 1];
  const notes = current ? { question: current.question, strong: current.strong, mistakes: current.mistakes } : null;
  if (plan.length && answers >= MAX_ANSWERS) return { notes, next: { kind: "end" } };
  if (answers % 2) return { notes, next: current ? { kind: "follow_up", text: current.followUp } : null };
  const upcoming = plan[answers / 2];
  return { notes, next: upcoming ? { kind: "question", text: upcoming.question } : null };
}

/** What a strong answer covers, for the planned questions that were answered. For the browser only once the interview is over. */
export async function answerNotes(session: { questionIds: string[]; messages: { role: string }[] }) {
  const answers = session.messages.filter((m) => m.role === "user").length;
  const asked = await questionsById(session.questionIds.slice(0, Math.ceil(answers / 2)));
  return asked.flatMap((q) => (q ? [{ id: q.id, question: q.question, strong: q.strong, mistakes: q.mistakes }] : []));
}
export type AnswerNote = Awaited<ReturnType<typeof answerNotes>>[number];
