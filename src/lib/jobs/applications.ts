import { and, eq, sql } from "drizzle-orm";
import { schema, type Database } from "../db";
import type { ApplicationStatus } from "./filters";

const { jobApplications, jobClicks, jobs } = schema;

/**
 * Adds a job to the user's tracker, with a copy of its details, or changes the one that is there. Without `changes`, a job
 * that is already tracked stays as it is. False if the listing is gone.
 */
export async function trackJob(db: Database, userId: string, jobId: string, changes: { status?: ApplicationStatus; notes?: string | null } = {}) {
  const { status, notes } = changes;
  // The first move past "saved" is when the person applied. Back to "saved" means that they did not.
  const applied = status === undefined ? undefined : status === "saved" ? null : sql`coalesce(${jobApplications.appliedAt}, now())`;
  return db.transaction(async (tx) => {
    // The lock keeps a cleanup from deleting the listing before the application protects it.
    const [job] = await tx
      .select({ title: jobs.title, company: jobs.company, city: jobs.city, redirectUrl: jobs.redirectUrl })
      .from(jobs)
      .where(eq(jobs.id, jobId))
      .for("key share");
    if (!job) return false;
    const insert = tx.insert(jobApplications).values({ ...job, userId, jobId, status, notes, appliedAt: status && status !== "saved" ? sql`now()` : null });
    if (status === undefined && notes === undefined) await insert.onConflictDoNothing();
    else
      await insert.onConflictDoUpdate({
        target: [jobApplications.userId, jobApplications.jobId],
        set: { ...(status !== undefined && { status, appliedAt: applied }), ...(notes !== undefined && { notes }), updatedAt: sql`now()` },
      });
    return true;
  });
}

export const saveJob = (db: Database, userId: string, jobId: string) => trackJob(db, userId, jobId);

/** Removes a job that is only saved. An application that went further is never lost to the bookmark button. */
export async function unsaveJob(db: Database, userId: string, jobId: string) {
  await db.delete(jobApplications).where(and(eq(jobApplications.userId, userId), eq(jobApplications.jobId, jobId), eq(jobApplications.status, "saved")));
}

/** Removes a job from the tracker whatever its status, with its notes. */
export async function untrackJob(db: Database, userId: string, jobId: string) {
  await db.delete(jobApplications).where(and(eq(jobApplications.userId, userId), eq(jobApplications.jobId, jobId)));
}

/** The address to apply at, or null. Only ever an https address that a sync stored, never anything from the request. */
export async function applyUrl(db: Database, jobId: string): Promise<string | null> {
  const [job] = await db.select({ url: jobs.redirectUrl }).from(jobs).where(eq(jobs.id, jobId)).limit(1);
  if (!job?.url || !URL.canParse(job.url)) return null;
  const url = new URL(job.url);
  return url.protocol === "https:" ? url.href : null;
}

export async function recordClick(db: Database, userId: string, jobId: string) {
  await db.insert(jobClicks).values({ userId, jobId }).onConflictDoUpdate({ target: [jobClicks.userId, jobClicks.jobId], set: { clickedAt: sql`now()` } });
}
