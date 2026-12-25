import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota, idParam, type IdCtx } from "@/lib/guards";
import { interviewReplyRequest } from "@/lib/ai/schemas";
import { interviewTurn } from "@/lib/ai/service";
import { ownedSession } from "@/lib/interview";
import type { ChatMessage } from "@/lib/db/schema";

export const maxDuration = 60;
const MAX_TURNS = 12;

export const POST = route<IdCtx>(async (req, ctx) => {
  const user = await requireApiUser();
  const id = await idParam(ctx);
  const { answer } = await readJson(req, interviewReplyRequest);
  const session = await ownedSession(user.id, id);
  if (session.feedback) throw new ApiError(409, "session_finished", "This interview has ended. Start a new one to keep practising.");
  if (session.messages.filter((m) => m.role === "user").length >= MAX_TURNS)
    throw new ApiError(409, "session_full", `Sessions are capped at ${MAX_TURNS} answers. End the interview to get your feedback.`);
  await aiQuota(user.id);

  const history: ChatMessage[] = [...session.messages, { role: "user", content: answer }];
  const db = await getDb();
  const stream = interviewTurn(session.role, session.mode, history, user, async (reply) => {
    await db
      .update(schema.interviewSessions)
      .set({ messages: [...history, { role: "assistant", content: reply }], updatedAt: new Date() })
      .where(eq(schema.interviewSessions.id, id));
  });
  return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
});
