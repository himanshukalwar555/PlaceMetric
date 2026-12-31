/** Conversations with the coach and the goals from them. Everything about a person is filtered by `userId`. */
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { Database } from "../db";
import { coachConversations as conversations, coachMessages as messages, learningGoals as goals, type ChatMessage } from "../db/schema";
import type { SavedSource } from "./sources";

// No `server-only` here: the job sync runs the cleanup through tsx.

/** As /privacy says: without a new message. */
export const KEEP_CONVERSATIONS_DAYS = 180;
const TITLE = 80;

export type Goal = { id: string; title: string; why: string; weeks: number };
const goalFields = { id: goals.id, title: goals.title, why: goals.why, weeks: goals.weeks };

/** Starts a conversation with its first message. */
export async function startConversation(db: Database, userId: string, message: string): Promise<string> {
  const line = message.trim().replace(/\s+/g, " ");
  const title = line.length > TITLE ? `${line.slice(0, TITLE - 1).trimEnd()}…` : line;
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(conversations).values({ userId, title }).returning({ id: conversations.id });
    await tx.insert(messages).values({ conversationId: row!.id, role: "user", content: message });
    return row!.id;
  });
}

/** Adds the person's next message and returns the last ones before it, oldest first. Null if the conversation is not theirs. */
export async function continueConversation(db: Database, userId: string, id: string, message: string, last: number): Promise<ChatMessage[] | null> {
  return db.transaction(async (tx) => {
    const [own] = await tx.update(conversations).set({ updatedAt: sql`now()` }).where(and(eq(conversations.id, id), eq(conversations.userId, userId))).returning({ id: conversations.id });
    if (!own) return null;
    const before = await tx.select({ role: messages.role, content: messages.content }).from(messages).where(eq(messages.conversationId, id)).orderBy(desc(messages.createdAt)).limit(last);
    await tx.insert(messages).values({ conversationId: id, role: "user", content: message });
    return before.reverse();
  });
}

/** Saves an answer. Null if the conversation was deleted in the meantime. */
export async function saveAnswer(db: Database, userId: string, conversationId: string, answer: { content: string; sources: SavedSource[]; provider: string; requestId: string }): Promise<string | null> {
  return db.transaction(async (tx) => {
    // The lock keeps the conversation from being deleted before the message is in it.
    const [own] = await tx.update(conversations).set({ updatedAt: sql`now()` }).where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId))).returning({ id: conversations.id });
    if (!own) return null;
    const [row] = await tx.insert(messages).values({ conversationId, role: "assistant", ...answer }).returning({ id: messages.id });
    return row!.id;
  });
}

/** All that the coach can do about goals: a suggestion, which counts for nothing until the person confirms it. */
export async function proposeGoal(db: Database, userId: string, conversationId: string, goal: Omit<Goal, "id">): Promise<Goal> {
  const [row] = await db.insert(goals).values({ userId, conversationId, ...goal }).returning(goalFields);
  return row!;
}

/** For a click of the person, never for a tool. A second click changes nothing. Null if there is no such goal of theirs. */
export async function confirmGoal(db: Database, userId: string, id: string): Promise<Goal | null> {
  const [row] = await db
    .update(goals)
    .set({ status: "active", confirmedAt: sql`coalesce(${goals.confirmedAt}, now())` })
    .where(and(eq(goals.id, id), eq(goals.userId, userId)))
    .returning(goalFields);
  return row ?? null;
}

export const activeGoals = (db: Database, userId: string): Promise<Goal[]> =>
  db.select(goalFields).from(goals).where(and(eq(goals.userId, userId), eq(goals.status, "active"))).orderBy(desc(goals.confirmedAt)).limit(10);

/** Deletes conversations without a message for 180 days, with the suggestions in them that nobody confirmed. Returns how many. */
export async function deleteStaleConversations(db: Database): Promise<number> {
  return db.transaction(async (tx) => {
    const old = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(lt(conversations.updatedAt, sql`now() - make_interval(days => ${KEEP_CONVERSATIONS_DAYS})`))
      .for("update", { skipLocked: true });
    if (!old.length) return 0;
    const ids = old.map((c) => c.id);
    await tx.delete(goals).where(and(inArray(goals.conversationId, ids), eq(goals.status, "proposed")));
    await tx.delete(conversations).where(inArray(conversations.id, ids));
    return old.length;
  });
}
