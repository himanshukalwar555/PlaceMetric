import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { interviewStartRequest } from "@/lib/ai/schemas";
import { openingQuestion } from "@/lib/ai/service";

export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { role, mode } = await readJson(req, interviewStartRequest);
  const db = await getDb();
  const [session] = await db
    .insert(schema.interviewSessions)
    .values({ userId: user.id, role, mode, messages: [{ role: "assistant", content: openingQuestion(role, mode) }] })
    .returning();
  return NextResponse.json({ session }, { status: 201 });
});
