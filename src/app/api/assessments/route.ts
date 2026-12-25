import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota } from "@/lib/guards";
import { assessmentStartRequest } from "@/lib/ai/schemas";
import { activeChain, generateQuiz } from "@/lib/ai/service";
import { assessmentSubjects, MIXED_LEVEL } from "@/lib/analysis/market";
import { findSubject } from "@/lib/analysis/subjects";

export const maxDuration = 60;

export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { skill: asked, level: askedLevel } = await readJson(req, assessmentStartRequest);
  const subject = findSubject(asked, assessmentSubjects((await activeChain()) !== "offline"));
  if (!subject) throw new ApiError(400, "unknown_subject", "Choose a subject from the list.");
  const skill = subject.name;
  if (!subject.test) throw new ApiError(409, "subject_unavailable", `There is no ${skill} test right now. It is available when AI generation is on.`);
  const wanted = subject.test.mixedLevel ? null : askedLevel;
  if (wanted === undefined) throw new ApiError(400, "level_required", "Choose a level.");
  await aiQuota(user.id);
  const { questions, provider } = await generateQuiz(skill, wanted, user);
  if (!questions) throw new ApiError(503, "questions_unavailable", `We couldn't create ${skill} questions right now. Try again in a minute, or choose another subject.`);
  // The bank also answers when every model fails, and its questions are not of the level that was asked for.
  const level = provider === "offline" ? MIXED_LEVEL : wanted!;
  const db = await getDb();
  const [row] = await db.insert(schema.assessments).values({ userId: user.id, skill, level, questions, provider }).returning({ id: schema.assessments.id });
  // Correct answers stay on the server until submission.
  return NextResponse.json({ id: row!.id, skill, level, questions: questions.map(({ question, options }) => ({ question, options })) }, { status: 201 });
});
