import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota, idParam, type IdCtx } from "@/lib/guards";
import { interviewReplyRequest } from "@/lib/ai/schemas";
import { interviewTurn } from "@/lib/ai/service";
import { MAX_ANSWERS, ownedSession, turnStep } from "@/lib/interview";
import { questionsById } from "@/lib/knowledge/context";
import type { ChatMessage } from "@/lib/db/schema";

export const maxDuration = 60;

export const POST = route<IdCtx>(async (req, ctx) => {
  const user = await requireApiUser();
  const id = await idParam(ctx);
  const { answer } = await readJson(req, interviewReplyRequest);
  const session = await ownedSession(user.id, id);
  if (session.feedback) throw new ApiError(409, "session_finished", "This interview has ended. Start a new one to keep practising.");
  const answers = session.messages.filter((m) => m.role === "user").length;
  if (answers >= MAX_ANSWERS)
    throw new ApiError(409, "session_full", `Sessions are capped at ${MAX_ANSWERS} answers. End the interview to get your feedback.`);
  await aiQuota(user.id);

  const history: ChatMessage[] = [...session.messages, { role: "user", content: answer }];
  const db = await getDb();
  const step = turnStep(await questionsById(session.questionIds), answers + 1);
  const stream = interviewTurn(session.role, session.mode, history, step, user, async (reply) => {
    await db
      .update(schema.interviewSessions)
      .set({ messages: [...history, { role: "assistant", content: reply }], updatedAt: new Date() })
      .where(eq(schema.interviewSessions.id, id));
  });
  return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
});
