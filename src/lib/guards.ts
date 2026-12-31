import "server-only";
import { env } from "./env";
import { ApiError } from "./http";
import { getDb } from "./db";
import { countRequest, limitMessage, LIMITS, type Limit } from "./limits";
import { latestResume } from "./data";

async function enforce(limit: Limit) {
  const { allowed, retryAfter } = await countRequest(await getDb(), limit);
  if (!allowed) throw new ApiError(429, "rate_limited", limitMessage(limit, retryAfter), { "retry-after": String(retryAfter) });
}

/** Uses up one of the day's requests, so call it after the cheap checks that can refuse a request. */
export async function aiQuota(userId: string) {
  // The minute first, so that a request it refuses does not count towards the day.
  await enforce(LIMITS.aiMinute(userId, env.AI_RATE_LIMIT_PER_MINUTE));
  await enforce(LIMITS.aiDay(userId, env.AI_DAILY_LIMIT));
}

/** One message to the coach takes up to 7 requests, so it has limits of its own. */
export async function coachQuota(userId: string) {
  await enforce(LIMITS.coachMinute(userId));
  await enforce(LIMITS.coachDay(userId));
}

export const supportQuota = (userId: string) => enforce(LIMITS.support(userId));

export async function requireResume(userId: string) {
  const r = await latestResume(userId);
  if (!r) throw new ApiError(409, "resume_required", "Upload your resume in Resume Analyzer first — this feature reads your skills from it.");
  return r;
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

export type IdCtx = { params: Promise<{ id: string }> };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function idParam(ctx: IdCtx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) throw new ApiError(404, "not_found", "That item doesn't exist.");
  return id;
}
