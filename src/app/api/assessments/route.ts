import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota } from "@/lib/guards";
import { assessmentStartRequest } from "@/lib/ai/schemas";
import { generateQuiz } from "@/lib/ai/service";

export const maxDuration = 60;

export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { skill, level } = await readJson(req, assessmentStartRequest);
  aiQuota(user.id);
  const { questions, provider } = await generateQuiz(skill, level, user);
  const db = await getDb();
  const [row] = await db.insert(schema.assessments).values({ userId: user.id, skill, level, questions, provider }).returning({ id: schema.assessments.id });
  // Correct answers stay on the server until submission.
  return NextResponse.json({ id: row!.id, skill, level, questions: questions.map(({ question, options }) => ({ question, options })) }, { status: 201 });
});
