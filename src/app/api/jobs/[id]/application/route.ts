import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { idParam, type IdCtx } from "@/lib/guards";
import { ApiError, readJson, route } from "@/lib/http";
import { trackJob, untrackJob } from "@/lib/jobs/applications";
import { MAX_NOTES, STATUSES } from "@/lib/jobs/filters";

const Body = z
  .object({
    status: z.enum(STATUSES, { error: "Choose a status from the list" }).optional(),
    notes: z.string().trim().max(MAX_NOTES, `Notes must be ${MAX_NOTES} characters or fewer`).transform((n) => n.replaceAll("\0", "") || null).optional(),
  })
  .refine((b) => b.status !== undefined || b.notes !== undefined, "Nothing to change");

/** Sets the status or the notes of a job in the tracker, and adds the job if it is not there yet. */
export const PATCH = route<IdCtx>(async (req, ctx) => {
  const user = await requireApiUser();
  const jobId = await idParam(ctx);
  const changes = await readJson(req, Body);
  if (!(await trackJob(await getDb(), user.id, jobId, changes))) throw new ApiError(404, "not_found", "That job listing has been removed.");
  return NextResponse.json({ ok: true });
});

export const DELETE = route<IdCtx>(async (_req, ctx) => {
  const user = await requireApiUser();
  const jobId = await idParam(ctx);
  await untrackJob(await getDb(), user.id, jobId);
  return NextResponse.json({ ok: true });
});
