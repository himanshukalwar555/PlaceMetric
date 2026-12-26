import { and, eq } from "drizzle-orm";
import { schema, type Database } from "../db";

const { jobApplications, jobs } = schema;

/** Adds a job to the user's tracker, with a copy of its details. A job that is already there stays as it is. False if the listing is gone. */
export async function saveJob(db: Database, userId: string, jobId: string) {
  return db.transaction(async (tx) => {
    // The lock keeps a cleanup from deleting the listing before the application protects it.
    const [job] = await tx
      .select({ title: jobs.title, company: jobs.company, city: jobs.city, redirectUrl: jobs.redirectUrl })
      .from(jobs)
      .where(eq(jobs.id, jobId))
      .for("key share");
    if (!job) return false;
    await tx.insert(jobApplications).values({ ...job, userId, jobId }).onConflictDoNothing();
    return true;
  });
}

/** Removes a job that is only saved. An application that went further is never lost to the bookmark button. */
export async function unsaveJob(db: Database, userId: string, jobId: string) {
  await db.delete(jobApplications).where(and(eq(jobApplications.userId, userId), eq(jobApplications.jobId, jobId), eq(jobApplications.status, "saved")));
}
