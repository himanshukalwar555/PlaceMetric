import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";

const body = z.object({ reportId: z.uuid(), phase: z.number().int().min(0).max(10), goal: z.number().int().min(0).max(10), done: z.boolean() });

export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { reportId, phase, goal, done } = await readJson(req, body);
  const db = await getDb();
  const [report] = await db
    .select({ id: schema.skillGapReports.id })
    .from(schema.skillGapReports)
    .where(and(eq(schema.skillGapReports.id, reportId), eq(schema.skillGapReports.userId, user.id)))
    .limit(1);
  if (!report) throw new ApiError(404, "not_found", "That learning path no longer exists.");
  const lp = schema.learningProgress;
  if (done) await db.insert(lp).values({ reportId, phase, goal }).onConflictDoNothing();
  else await db.delete(lp).where(and(eq(lp.reportId, reportId), eq(lp.phase, phase), eq(lp.goal, goal)));
  return NextResponse.json({ ok: true });
});
