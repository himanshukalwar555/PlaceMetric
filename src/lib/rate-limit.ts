import "server-only";
import { ApiError } from "./http";

/**
 * Sliding-window limiter held in process memory. Correct for a single instance;
 * for horizontal scaling, back `hits` with Redis (same interface).
 */
const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    const retryIn = Math.ceil((windowMs - (now - recent[0]!)) / 1000);
    throw new ApiError(429, "rate_limited", `You've reached the limit of ${limit} AI requests per minute. Try again in ${retryIn}s.`);
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
  }
}

export function __resetRateLimit() {
  hits.clear();
}
