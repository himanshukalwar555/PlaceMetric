/**
 * The openings and the tracker, a page at a time. The database filters, groups and pages; the match with the person's
 * skills is worked out only for the listings of the page. Openings that look alike (same company, title and city) are one
 * card. Everything about a person is filtered by `userId`.
 */
import { and, count, countDistinct, desc, eq, gte, ilike, inArray, max, ne, or, sql, type SQL } from "drizzle-orm";
import { schema, type Database } from "../db";
import type { ApplicationStatus, JobParams, Level, MODE_LABELS, TYPE_LABELS } from "./filters";
import { cityPattern } from "./normalise";

const { jobs, jobApplications: applications, jobClicks: clicks } = schema;

export const PAGE_SIZE = 20;

export type Opening = {
  id: string; title: string; company: string; location: string; type: keyof typeof TYPE_LABELS; mode: keyof typeof MODE_LABELS | null;
  salaryMinLpa: number | null; salaryMaxLpa: number | null; salaryIsEstimate: boolean; experienceMin: number | null; level: Level | null;
  description: string; publisher: string; postedAt: string;
  /** Demo jobs have no address to apply at. */
  canApply: boolean;
  /** In the person's tracker. */
  status: ApplicationStatus | null;
  /** When the person last opened the apply link. */
  clickedAt: string | null;
  /** Null without a resume, or for a listing that names no skill we know. */
  fit: number | null; matched: string[]; missing: string[];
};
export type JobGroup = { key: string; openings: Opening[] };
export type JobPage = { groups: JobGroup[]; total: number; openings: number; page: number; pages: number };

/**
 * Entry, mid or senior, or null when neither the title nor the text says. The title counts before the years: a "Senior"
 * job that asks for 2 years is not one for a graduate.
 */
const level = sql<Level | null>`case
  when ${jobs.type} = 'internship' or ${jobs.title} ~* '\\y(intern|trainee|freshers?|graduate|junior|jr)\\y' then 'entry'
  when ${jobs.title} ~* '\\y(senior|sr|staff|principal|lead|architect|head|distinguished|group product manager)\\y' then 'senior'
  when ${jobs.experienceMin} <= 2 then 'entry'
  when ${jobs.experienceMin} <= 5 then 'mid'
  when ${jobs.experienceMin} > 5 then 'senior'
  when ${jobs.title} ~* '\\y(ii|iii|iv|v|[2-5])\\y' then 'mid'
end`;

const contains = (word: string) => `%${word.replace(/[\\%_]/g, "\\$&")}%`;

/** `roles` instead of one role is for the dashboard, which shows all of a person's target roles. */
export type JobFilters = Omit<JobParams, "exp" | "status" | "page" | "role"> & { exp: Level | "any"; roles: string[] };

function matching(f: JobFilters): SQL | undefined {
  const words = f.q.trim().slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 8);
  return and(
    eq(jobs.isActive, true),
    ...words.map((w) => or(ilike(jobs.title, contains(w)), ilike(jobs.company, contains(w)), ilike(jobs.location, contains(w)), sql`${jobs.skills}::text ilike ${contains(w)}`)),
    f.roles.length ? inArray(jobs.role, f.roles) : undefined,
    // A job in several cities is stored under the first; `location` names them all. A remote job can have a city too.
    f.city === "Remote" ? or(eq(jobs.city, "Remote"), eq(jobs.mode, "remote")) : f.city ? or(eq(jobs.city, f.city), sql`${jobs.location} ~* ${cityPattern(f.city)}`) : undefined,
    f.mode ? eq(jobs.mode, f.mode) : undefined,
    f.type ? eq(jobs.type, f.type) : undefined,
    // Listings that do not say are shown with the lower levels, marked as such. Hiding them would hide real junior jobs.
    f.exp === "senior" ? sql`${level} = 'senior'` : f.exp !== "any" ? sql`coalesce(${level}, ${f.exp}) = ${f.exp}` : undefined,
    f.posted === "any" ? undefined : gte(jobs.postedAt, sql`now() - make_interval(days => ${Number(f.posted)}::int)`),
    f.salary ? sql`coalesce(${jobs.salaryMaxLpa}, ${jobs.salaryMinLpa}) >= ${f.salary}` : undefined,
    f.source === "sites" ? eq(jobs.source, "jsearch") : f.source === "company" ? ne(jobs.source, "jsearch") : undefined,
  );
}

const clampPage = (page: number, total: number) => {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return { pages, page: Math.min(Math.max(1, page), pages) };
};

/** `skills` are those of the person's resume, or null without one. */
export async function searchJobs(db: Database, userId: string, filters: JobFilters, wantedPage: number, skills: ReadonlySet<string> | null): Promise<JobPage> {
  const where = matching(filters);
  const [totals] = await db.select({ groups: countDistinct(jobs.dedupeKey), openings: count() }).from(jobs).where(where);
  const total = totals!.groups;
  const { page, pages } = clampPage(wantedPage, total);
  if (!total) return { groups: [], total, openings: 0, page, pages };

  const newest = max(jobs.postedAt);
  const keys = await db.select({ key: jobs.dedupeKey }).from(jobs).where(where).groupBy(jobs.dedupeKey).orderBy(desc(newest), jobs.dedupeKey).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE);
  const rows = keys.length
    ? await db
        .select({
          key: jobs.dedupeKey, id: jobs.id, title: jobs.title, company: jobs.company, location: jobs.location, type: jobs.type, mode: jobs.mode,
          salaryMinLpa: jobs.salaryMinLpa, salaryMaxLpa: jobs.salaryMaxLpa, salaryIsEstimate: jobs.salaryIsEstimate, experienceMin: jobs.experienceMin, level,
          // Full descriptions run to several thousand characters each.
          description: sql<string>`left(regexp_replace(left(${jobs.description}, 1000), '\\s+', ' ', 'g'), 320)`,
          publisher: jobs.publisher, postedAt: jobs.postedAt, canApply: sql<boolean>`${jobs.redirectUrl} is not null`, skills: jobs.skills,
          status: applications.status, clickedAt: clicks.clickedAt,
        })
        .from(jobs)
        .leftJoin(applications, and(eq(applications.jobId, jobs.id), eq(applications.userId, userId)))
        .leftJoin(clicks, and(eq(clicks.jobId, jobs.id), eq(clicks.userId, userId)))
        .where(and(where, inArray(jobs.dedupeKey, keys.map((k) => k.key))))
        .orderBy(desc(jobs.postedAt), jobs.id)
    : [];

  const groups = new Map<string, JobGroup>(keys.map(({ key }) => [key, { key, openings: [] }]));
  for (const { key, skills: wanted, postedAt, clickedAt, ...job } of rows) {
    const matched = skills ? wanted.filter((k) => skills.has(k)) : [];
    groups.get(key)?.openings.push({
      ...job, postedAt: postedAt.toISOString(), clickedAt: clickedAt?.toISOString() ?? null,
      matched, missing: skills ? wanted.filter((k) => !skills.has(k)) : wanted, fit: skills && wanted.length ? Math.round((matched.length / wanted.length) * 100) : null,
    });
  }
  return { groups: [...groups.values()].filter((g) => g.openings.length), total, openings: totals!.openings, page, pages };
}

// ── Tracker ──────────────────────────────────────────────────────────────────

export type TrackedJob = {
  jobId: string; status: ApplicationStatus; notes: string | null; appliedAt: string | null; addedAt: string;
  title: string; company: string; city: string | null; publisher: string; canApply: boolean; clickedAt: string | null;
  /** The listing is no longer open at its source. */
  closed: boolean;
};
export type Tracker = { jobs: TrackedJob[]; counts: Record<ApplicationStatus | "all", number>; page: number; pages: number };

export async function trackerCounts(db: Database, userId: string): Promise<Tracker["counts"]> {
  const rows = await db.select({ status: applications.status, n: count() }).from(applications).where(eq(applications.userId, userId)).groupBy(applications.status);
  const counts = { all: 0, saved: 0, applied: 0, interviewing: 0, offer: 0, rejected: 0 };
  for (const { status, n } of rows) {
    counts[status] = n;
    counts.all += n;
  }
  return counts;
}

/** Title, company and city are the copies made when the job was added, so they stay as the person chose them. */
export async function trackedJobs(db: Database, userId: string, status: ApplicationStatus | "all", wantedPage: number): Promise<Tracker> {
  const counts = await trackerCounts(db, userId);
  const { page, pages } = clampPage(wantedPage, counts[status]);
  const rows = await db
    .select({
      jobId: applications.jobId, status: applications.status, notes: applications.notes, appliedAt: applications.appliedAt, addedAt: applications.createdAt,
      title: applications.title, company: applications.company, city: applications.city, publisher: jobs.publisher, canApply: sql<boolean>`${jobs.redirectUrl} is not null`,
      clickedAt: clicks.clickedAt, isActive: jobs.isActive,
    })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .leftJoin(clicks, and(eq(clicks.jobId, applications.jobId), eq(clicks.userId, userId)))
    .where(and(eq(applications.userId, userId), status === "all" ? undefined : eq(applications.status, status)))
    .orderBy(desc(applications.updatedAt), applications.id)
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  return {
    counts, page, pages,
    jobs: rows.map(({ isActive, appliedAt, addedAt, clickedAt, ...r }) => ({ ...r, closed: !isActive, appliedAt: appliedAt?.toISOString() ?? null, addedAt: addedAt.toISOString(), clickedAt: clickedAt?.toISOString() ?? null })),
  };
}
