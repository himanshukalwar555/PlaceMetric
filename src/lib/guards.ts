import "server-only";
import { env } from "./env";
import { ApiError } from "./http";
import { rateLimit } from "./rate-limit";
import { latestResume } from "./data";

export function aiQuota(userId: string) {
  rateLimit(`ai:${userId}`, env.AI_RATE_LIMIT_PER_MINUTE);
}

export async function requireResume(userId: string) {
  const r = await latestResume(userId);
  if (!r) throw new ApiError(409, "resume_required", "Upload your resume in Resume Analyzer first — this feature reads your skills from it.");
  return r;
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

export type IdCtx = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function idParam(ctx: IdCtx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) throw new ApiError(404, "not_found", "That item doesn't exist.");
  return id;
}
