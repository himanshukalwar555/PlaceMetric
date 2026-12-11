import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { idParam, type IdCtx } from "@/lib/guards";
import { assessmentSubmitRequest } from "@/lib/ai/schemas";
import { gradeAssessment, PASS_MARK } from "@/lib/analysis/grading";

export const POST = route<IdCtx>(async (req, ctx) => {
  const user = await requireApiUser();
  const id = await idParam(ctx);
  const { answers } = await readJson(req, assessmentSubmitRequest);
  const db = await getDb();
  const a = schema.assessments;
  const [row] = await db.select().from(a).where(and(eq(a.id, id), eq(a.userId, user.id))).limit(1);
  if (!row) throw new ApiError(404, "not_found", "That assessment doesn't exist.");
  if (row.status === "submitted") throw new ApiError(409, "already_submitted", "You've already submitted this assessment.");
  if (answers.length !== row.questions.length) throw new ApiError(400, "incomplete", "Answer every question before submitting (skip with “Not sure”).");

  const { score, review } = gradeAssessment(row.questions, answers);
  const passed = score >= PASS_MARK;
  const certificate = await db.transaction(async (tx) => {
    await tx.update(a).set({ answers, score, status: "submitted", submittedAt: new Date() }).where(eq(a.id, id));
    if (!passed) return null;
    const [cert] = await tx
      .insert(schema.certificates)
      .values({ userId: user.id, title: `${row.skill} — ${row.level[0]!.toUpperCase()}${row.level.slice(1)}`, issuer: "PlaceMetric Assessments", source: "assessment", assessmentId: id, score })
      .returning();
    return cert ?? null;
  });
  return NextResponse.json({ score, passed, passMark: PASS_MARK, review, certificate });
});
