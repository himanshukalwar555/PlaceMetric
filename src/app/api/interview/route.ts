import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { interviewStartRequest } from "@/lib/ai/schemas";
import { openingQuestion } from "@/lib/ai/service";
import { planInterview, questionsById } from "@/lib/knowledge/context";

export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { role, mode } = await readJson(req, interviewStartRequest);
  const questionIds = await planInterview(role, mode, user);
  const [first] = await questionsById(questionIds.slice(0, 1));
  const db = await getDb();
  const [session] = await db
    .insert(schema.interviewSessions)
    .values({ userId: user.id, role, mode, messages: [{ role: "assistant", content: openingQuestion(role, mode, first?.question) }], questionIds: first ? questionIds : [] })
    .returning({ id: schema.interviewSessions.id });
  return NextResponse.json({ session }, { status: 201 });
});
