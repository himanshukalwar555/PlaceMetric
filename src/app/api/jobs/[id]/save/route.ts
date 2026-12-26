import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ApiError, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { idParam, type IdCtx } from "@/lib/guards";
import { saveJob, unsaveJob } from "@/lib/jobs/applications";

export const POST = route<IdCtx>(async (_req, ctx) => {
  const user = await requireApiUser();
  const jobId = await idParam(ctx);
  if (!(await saveJob(await getDb(), user.id, jobId))) throw new ApiError(404, "not_found", "That job listing has been removed.");
  return NextResponse.json({ saved: true });
});

export const DELETE = route<IdCtx>(async (_req, ctx) => {
  const user = await requireApiUser();
  const jobId = await idParam(ctx);
  await unsaveJob(await getDb(), user.id, jobId);
  return NextResponse.json({ saved: false });
});
