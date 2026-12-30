/**
 * The openings and the tracker, a page at a time. The database filters, groups and pages; the match with the person's
 * skills is worked out only for the listings of the page. Openings that look alike (same company, title and city) are one
 * card. Everything about a person is filtered by `userId`.
 */
import { and, count, countDistinct, desc, eq, gte, ilike, inArray, max, ne, or, sql, type SQL } from "drizzle-orm";
import type { Database } from "../db";
import * as schema from "../db/schema";
import type { ApplicationStatus, JobParams, Level, MODE_LABELS, TYPE_LABELS } from "./filters";
import { cityPattern } from "./normalise";

const { jobs, jobApplications: applications, jobClicks: clicks, jobEmbeddings, resumes, resumeEmbeddings } = schema;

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
export type JobFilters = Omit<JobParams, "exp" | "status" | "page" | "role" | "sort"> & { exp: Level | "any"; roles: string[] };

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

/** The resume whose vector to compare, or null to go by skills alone, and the model of the vectors that may be compared. */
export type BestMatch = { resumeId: string | null; model: string };

/** As in the knowledge search: a first place counts only a little more than a second. */
const RRF_K = 60;

/**
 * The cards of a page, best match first: reciprocal rank fusion of two orders of all filtered cards, by the share of the
 * wanted skills that the person has and by how close the listing's text is to the resume's. A card counts with its best
 * opening. One that is in only one of the orders (it names no skill, or has no vector) counts there twice, so it is
 * neither hidden nor favoured. Without a vector of the resume, skills alone decide.
 */
function bestCards(db: Database, userId: string, where: SQL | undefined, skills: ReadonlySet<string>, { resumeId, model }: BestMatch, page: number) {
  const has = sql`array[${sql.join([...skills].map((s) => sql`${s}`), sql`, `)}]::text[]`;
  const fit = sql`(select count(*) from jsonb_array_elements_text(${jobs.skills}) as wanted where wanted = any(${has}))::float / nullif(jsonb_array_length(${jobs.skills}), 0)`;
  const resume = resumeId
    ? db
        .select({ embedding: resumeEmbeddings.embedding })
        .from(resumeEmbeddings)
        .innerJoin(resumes, eq(resumes.id, resumeEmbeddings.resumeId))
        .where(and(eq(resumes.id, resumeId), eq(resumes.userId, userId), eq(resumeEmbeddings.embeddingModel, model)))
    : sql`null::vector`;
  const cards = db
    .select({ key: jobs.dedupeKey, newest: max(jobs.postedAt).as("newest"), fit: sql`max(${fit})`.as("fit"), distance: sql`min(${jobEmbeddings.embedding} <=> ${resume})`.as("distance") })
    .from(jobs)
    .leftJoin(jobEmbeddings, and(eq(jobEmbeddings.jobId, jobs.id), eq(jobEmbeddings.embeddingModel, model)))
    .where(where)
    .groupBy(jobs.dedupeKey)
    .as("cards");
  const points = (value: SQL.Aliased, order: SQL) => sql`case when ${value} is not null then 1.0 / (${RRF_K}::int + rank() over (order by ${order})) end`;
  const ranked = db
    .select({ key: cards.key, newest: cards.newest, skill: points(cards.fit, sql`${cards.fit} desc nulls last`).as("skill"), text: points(cards.distance, sql`${cards.distance} asc nulls last`).as("text") })
    .from(cards)
    .as("ranked");
  return db
    .select({ key: ranked.key })
    .from(ranked)
    .orderBy(sql`coalesce(${ranked.skill}, ${ranked.text}, 0) + coalesce(${ranked.text}, ${ranked.skill}, 0) desc`, desc(ranked.newest), ranked.key)
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
}

/** `skills` are those of the person's resume, or null without one. Newest first, unless `best` is given. */
export async function searchJobs(db: Database, userId: string, filters: JobFilters, wantedPage: number, skills: ReadonlySet<string> | null, best: BestMatch | null = null): Promise<JobPage> {
  const where = matching(filters);
  const [totals] = await db.select({ groups: countDistinct(jobs.dedupeKey), openings: count() }).from(jobs).where(where);
  const total = totals!.groups;
  const { page, pages } = clampPage(wantedPage, total);
  if (!total) return { groups: [], total, openings: 0, page, pages };

  const keys = await (best && skills
    ? bestCards(db, userId, where, skills, best, page)
    : db.select({ key: jobs.dedupeKey }).from(jobs).where(where).groupBy(jobs.dedupeKey).orderBy(desc(max(jobs.postedAt)), jobs.dedupeKey).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE));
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
  // The first opening is the one that the card shows.
  if (best) for (const g of groups.values()) g.openings.sort((a, b) => (b.fit ?? -1) - (a.fit ?? -1));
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
