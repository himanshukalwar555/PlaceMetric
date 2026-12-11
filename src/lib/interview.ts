import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "./db";
import { ApiError } from "./http";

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
