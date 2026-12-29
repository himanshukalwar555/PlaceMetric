/**
 * The numbers of the market page, all counted from the listings that we store. Counts are listings, as in the weekly
 * snapshots, and a job in several cities counts under the first one.
 */
import { and, count, countDistinct, desc, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { SKILLS } from "../analysis/taxonomy";
import type { Database } from "../db";
import { jobs, marketSnapshots as snapshots } from "../db/schema";

/** Under this many listings, one company more or less changes a share too much to show it. */
export const MIN_LISTINGS = 20;
export const MIN_WEEKS = 4;
/** Listings with a stated salary that a city needs. */
export const MIN_SALARIES = 10;
const MAX_WEEKS = 12;
const MAX_SKILLS = 12;

const open = and(eq(jobs.isActive, true), ne(jobs.source, "demo"));
/** Nearly every listing names these, so they say little about a role. */
const SOFT = SKILLS.filter((s) => s.category === "Soft skills").map((s) => s.name);

export type CityCount = { role: string; city: (typeof jobs.$inferSelect)["city"]; openings: number };

/** `city` is null for places that we do not cover. */
export const openingsByRoleAndCity = (db: Database): Promise<CityCount[]> =>
  db.select({ role: jobs.role, city: jobs.city, openings: count() }).from(jobs).where(open).groupBy(jobs.role, jobs.city);

export type SkillShares = { listings: number; companies: number; skills: { name: string; openings: number; share: number }[] };

/** The skills that the openings for a role name most. None with too few listings. */
export async function skillShares(db: Database, role: string): Promise<SkillShares> {
  const where = and(open, eq(jobs.role, role));
  const [total] = await db.select({ listings: count(), companies: countDistinct(jobs.company) }).from(jobs).where(where);
  const { listings, companies } = total!;
  if (listings < MIN_LISTINGS) return { listings, companies, skills: [] };
  const skill = db.select({ id: jobs.id, name: sql<string>`jsonb_array_elements_text(${jobs.skills})`.as("name") }).from(jobs).where(where).as("skill");
  const openings = countDistinct(skill.id);
  const rows = await db
    .select({ name: skill.name, openings })
    .from(skill)
    .where(sql`${skill.name} not in ${SOFT}`)
    .groupBy(skill.name)
    .orderBy(desc(openings), skill.name)
    .limit(MAX_SKILLS);
  return { listings, companies, skills: rows.map((r) => ({ ...r, share: Math.round((r.openings / listings) * 100) })) };
}

export type Trend = { weeks: number; companies: number; points: { at: string; openings: number }[] };

/**
 * Openings for a role in each weekly snapshot. Only companies that are in every week count, so that a board which we add or
 * lose does not look like a change in demand. JSearch is left out, because what it returns depends on what we asked that week.
 * No points before there are enough weeks, or with too few openings.
 */
export async function weeklyOpenings(db: Database, role: string): Promise<Trend> {
  const weeks = (await db.selectDistinct({ week: snapshots.week }).from(snapshots).orderBy(desc(snapshots.week)).limit(MAX_WEEKS)).map((w) => w.week);
  if (weeks.length < MIN_WEEKS) return { weeks: weeks.length, companies: 0, points: [] };
  const rows = await db
    .select({
      week: snapshots.week, company: sql<string>`${snapshots.source} || ' ' || ${snapshots.company}`.as("board"), at: sql<string>`to_char(min(${snapshots.takenAt}) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`,
      openings: sql<number>`coalesce(sum(${snapshots.openings}) filter (where ${snapshots.role} = ${role}), 0)::int`,
    })
    .from(snapshots)
    .where(and(inArray(snapshots.week, weeks), ne(snapshots.source, "jsearch")))
    .groupBy(snapshots.week, sql`board`);
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(r.company, (seen.get(r.company) ?? 0) + 1);
  const always = rows.filter((r) => seen.get(r.company) === weeks.length);
  const points = weeks.toReversed().flatMap((week) => {
    const of = always.filter((r) => r.week === week);
    return of[0] ? [{ at: of[0].at, openings: of.reduce((n, r) => n + r.openings, 0) }] : [];
  });
  const companies = new Set(always.filter((r) => r.openings).map((r) => r.company)).size;
  return { weeks: weeks.length, companies, points: Math.max(0, ...points.map((p) => p.openings)) < MIN_LISTINGS ? [] : points };
}

export type CityPay = { city: string; listings: number; medianLpa: number };

/** The middle of the salaries that listings state, for the cities with enough of them. Predicted ones do not count. */
export async function statedPay(db: Database): Promise<CityPay[]> {
  const low = sql`coalesce(${jobs.salaryMinLpa}, ${jobs.salaryMaxLpa})`, high = sql`coalesce(${jobs.salaryMaxLpa}, ${jobs.salaryMinLpa})`;
  const rows = await db
    .select({ city: jobs.city, listings: count(), medianLpa: sql<number>`round((percentile_cont(0.5) within group (order by (${low} + ${high}) / 2))::numeric, 1)::float` })
    .from(jobs)
    .where(and(open, isNotNull(jobs.city), eq(jobs.salaryIsEstimate, false), or(isNotNull(jobs.salaryMinLpa), isNotNull(jobs.salaryMaxLpa))))
    .groupBy(jobs.city)
    .having(sql`count(*) >= ${MIN_SALARIES}`)
    .orderBy(desc(count()));
  return rows.map((r) => ({ ...r, city: r.city! }));
}
