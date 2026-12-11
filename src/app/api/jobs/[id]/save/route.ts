import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { idParam, type IdCtx } from "@/lib/guards";

export const POST = route<IdCtx>(async (_req, ctx) => {
  const user = await requireApiUser();
  const jobId = await idParam(ctx);
  const db = await getDb();
  const [job] = await db.select({ id: schema.jobs.id }).from(schema.jobs).where(eq(schema.jobs.id, jobId)).limit(1);
  if (!job) throw new ApiError(404, "not_found", "That job listing has been removed.");
  await db.insert(schema.savedJobs).values({ userId: user.id, jobId }).onConflictDoNothing();
  return NextResponse.json({ saved: true });
});

export const DELETE = route<IdCtx>(async (_req, ctx) => {
  const user = await requireApiUser();
  const jobId = await idParam(ctx);
  const db = await getDb();
  await db.delete(schema.savedJobs).where(and(eq(schema.savedJobs.userId, user.id), eq(schema.savedJobs.jobId, jobId)));
  return NextResponse.json({ saved: false });
});
