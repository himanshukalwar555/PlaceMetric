import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota, idParam, type IdCtx } from "@/lib/guards";
import { interviewFeedback } from "@/lib/ai/service";
import { answerNotes, ownedSession } from "@/lib/interview";

export const maxDuration = 60;

export const POST = route<IdCtx>(async (_req, ctx) => {
  const user = await requireApiUser();
  const id = await idParam(ctx);
  const session = await ownedSession(user.id, id);
  const notes = await answerNotes(session);
  if (session.feedback) return NextResponse.json({ feedback: session.feedback, notes });
  if (!session.messages.some((m) => m.role === "user")) throw new ApiError(400, "no_answers", "Answer at least one question before ending the interview.");
  await aiQuota(user.id);
  const { result } = await interviewFeedback(session.role, session.mode, session.messages, notes, user);
  const db = await getDb();
  await db.update(schema.interviewSessions).set({ feedback: result, score: result.score, updatedAt: new Date() }).where(eq(schema.interviewSessions.id, id));
  return NextResponse.json({ feedback: result, notes });
});
