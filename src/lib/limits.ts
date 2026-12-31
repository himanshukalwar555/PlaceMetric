import { inArray, lt, sql } from "drizzle-orm";
import type { Database } from "./db";
import { appRateLimit as t } from "./db/schema";

// No `server-only` here: the sync script runs the cleanup through tsx.

const MINUTE = 60;
const DAY = 24 * 60 * 60;

export type Limit = { key: string; max: number; seconds: number; what: string };

export const LIMITS = {
  aiMinute: (userId: string, max: number): Limit => ({ key: `ai:minute:${userId}`, max, seconds: MINUTE, what: "AI requests a minute" }),
  aiDay: (userId: string, max: number): Limit => ({ key: `ai:day:${userId}`, max, seconds: DAY, what: "AI requests a day" }),
  coachMinute: (userId: string): Limit => ({ key: `coach:minute:${userId}`, max: 3, seconds: MINUTE, what: "messages to the coach a minute" }),
  coachDay: (userId: string): Limit => ({ key: `coach:day:${userId}`, max: 10, seconds: DAY, what: "messages to the coach a day" }),
  support: (userId: string): Limit => ({ key: `support:${userId}`, max: 3, seconds: MINUTE, what: "messages a minute" }),
};

/**
 * Counts one request and says whether it is within the limit. A window starts at the first request in it and does not
 * move, so waiting `retryAfter` seconds is always enough. One statement does all of it, with the database's clock:
 * requests at the same moment, on any number of servers, queue on the row and are each counted.
 */
export async function countRequest(db: Database, { key, max, seconds }: Limit): Promise<{ allowed: boolean; retryAfter: number }> {
  const over = sql`${t.windowStart} <= now() - make_interval(secs => ${seconds})`;
  const [row] = await db
    .insert(t)
    .values({ key, windowStart: sql`now()`, count: 1 })
    .onConflictDoUpdate({
      target: t.key,
      set: {
        // Stops one above the limit: how far over does not matter.
        count: sql`case when ${over} then 1 else least(${t.count} + 1, ${max + 1}) end`,
        windowStart: sql`case when ${over} then now() else ${t.windowStart} end`,
      },
    })
    .returning({ count: t.count, left: sql<number>`ceil(extract(epoch from ${t.windowStart} - now()) + ${seconds})::int` });
  return { allowed: row!.count <= max, retryAfter: Math.min(Math.max(row!.left, 1), seconds) };
}

export function limitMessage({ max, what }: Limit, retryAfter: number) {
  const [n, unit] = retryAfter <= 90 ? [retryAfter, "second"] : retryAfter <= 90 * 60 ? [Math.ceil(retryAfter / 60), "minute"] : [Math.ceil(retryAfter / 3600), "hour"];
  return `You've reached the limit of ${max} ${what}. Try again in ${n} ${unit}${n === 1 ? "" : "s"}.`;
}

/** The keys hold the user's id but have no foreign key, so deleting an account calls this. */
export async function deleteUserCounters(db: Pick<Database, "delete">, userId: string) {
  await db.delete(t).where(inArray(t.key, [LIMITS.aiMinute(userId, 0), LIMITS.aiDay(userId, 0), LIMITS.coachMinute(userId), LIMITS.coachDay(userId), LIMITS.support(userId)].map((l) => l.key)));
}

/** Deletes counters whose window ended long ago (the longest is a day) and returns how many. For the scheduled sync. */
export async function deleteOldCounters(db: Database) {
  const deleted = await db.delete(t).where(lt(t.windowStart, sql`now() - interval '2 days'`)).returning({ key: t.key });
  return deleted.length;
}
