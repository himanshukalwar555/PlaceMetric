import { and, eq, ne, sql } from "drizzle-orm";
import type { Database } from "../db";
import { jobs, marketSnapshots } from "../db/schema";

/** `rows` is 0 when the week already has its snapshot, or when nothing is open. */
export type Snapshot = { week: string; rows: number; openings: number };

/**
 * Counts the open listings, once per week: later calls in the same week change nothing. Counts are listings, not groups of
 * look-alikes, and a job in several cities counts under the one it is stored with.
 */
export async function takeSnapshot(db: Database): Promise<Snapshot> {
  // The database's clock, as everywhere in the sync.
  const { rows: clock } = (await db.execute(sql`select to_char(date_trunc('week', now() at time zone 'utc'), 'YYYY-MM-DD') as week`)) as unknown as { rows: { week: string }[] };
  const week = clock[0]!.week;
  const taken = await db.select({ id: marketSnapshots.id }).from(marketSnapshots).where(eq(marketSnapshots.week, week)).limit(1);
  if (taken.length) return { week, rows: 0, openings: 0 };

  const open = await db
    .select({ source: jobs.source, company: jobs.company, role: jobs.role, city: jobs.city, skills: jobs.skills })
    .from(jobs)
    .where(and(eq(jobs.isActive, true), ne(jobs.source, "demo")));
  const groups = new Map<string, typeof marketSnapshots.$inferInsert>();
  for (const { skills, ...where } of open) {
    const key = JSON.stringify([where.source, where.company, where.role, where.city]);
    const group = groups.get(key) ?? { week, ...where, openings: 0, skills: {} };
    group.openings++;
    for (const skill of new Set(skills)) group.skills[skill] = (group.skills[skill] ?? 0) + 1;
    groups.set(key, group);
  }
  // One statement, so that a week is stored whole or not at all.
  if (groups.size) await db.insert(marketSnapshots).values([...groups.values()]);
  return { week, rows: groups.size, openings: open.length };
}
