import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { idParam, type IdCtx } from "@/lib/guards";
import { assessmentSubmitRequest } from "@/lib/ai/schemas";
import { gradeAssessment, PASS_MARK } from "@/lib/analysis/grading";
import { certificateTitle, questionSource, testLevel } from "@/lib/analysis/market";

/**
 * Grades an attempt once. Submitting it again, at the same moment or after a lost response, returns the first result and
 * ignores the new answers.
 */
export const POST = route<IdCtx>(async (req, ctx) => {
  const user = await requireApiUser();
  const id = await idParam(ctx);
  const { answers } = await readJson(req, assessmentSubmitRequest);
  const db = await getDb();
  const a = schema.assessments;
  const c = schema.certificates;

  const result = await db.transaction(async (tx) => {
    // The lock makes a second submission wait here until the first is saved, and then see its result.
    const [row] = await tx.select().from(a).where(and(eq(a.id, id), eq(a.userId, user.id))).limit(1).for("update");
    if (!row) throw new ApiError(404, "not_found", "That assessment doesn't exist.");

    const source = questionSource(row);
    const about = { subject: row.skill, level: testLevel(row), source };
    if (row.status === "submitted") {
      const [certificate] = await tx.select().from(c).where(and(eq(c.assessmentId, id), eq(c.userId, user.id))).limit(1);
      return { ...gradeAssessment(row.questions, row.answers ?? []), ...about, certificate: certificate ?? null };
    }
    if (answers.length !== row.questions.length) throw new ApiError(400, "incomplete", "Answer every question before submitting (skip with “Not sure”).");

    const { score, review } = gradeAssessment(row.questions, answers);
    await tx.update(a).set({ answers, score, status: "submitted", submittedAt: new Date() }).where(eq(a.id, id));
    // A certificate names a subject, so the questions must have been about it.
    if (score < PASS_MARK || source === "general") return { score, review, ...about, certificate: null };
    const [certificate] = await tx
      .insert(c)
      .values({ userId: user.id, title: certificateTitle(row), issuer: "PlaceMetric Assessments", source: "assessment", assessmentId: id, score })
      .returning();
    return { score, review, ...about, certificate: certificate ?? null };
  });
  return NextResponse.json({ ...result, passed: result.score >= PASS_MARK, passMark: PASS_MARK });
});
