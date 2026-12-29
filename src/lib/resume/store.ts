import "server-only";
import { eq, inArray } from "drizzle-orm";
import type { ResumeAnalysis } from "../ai/schemas";
import type { Database } from "../db";
import { resumeAnalyses, resumeEmbeddings, resumes } from "../db/schema";

type NewResume = { fileName: string | null; content: string; result: ResumeAnalysis; provider: string };

/**
 * Saves a new version with its analysis. The vectors of the older versions go: only the latest is ever compared with jobs,
 * and it gets its own vector the next time the person sorts by Best match.
 */
export async function saveResume(db: Database, userId: string, { fileName, content, result, provider }: NewResume) {
  return db.transaction(async (tx) => {
    await tx.delete(resumeEmbeddings).where(inArray(resumeEmbeddings.resumeId, tx.select({ id: resumes.id }).from(resumes).where(eq(resumes.userId, userId))));
    const [resume] = await tx.insert(resumes).values({ userId, fileName, content }).returning({ id: resumes.id });
    const [analysis] = await tx.insert(resumeAnalyses).values({ userId, resumeId: resume!.id, overallScore: result.overallScore, result, provider }).returning();
    return analysis!;
  });
}

/**
 * Deletes every version, because deleting only the latest would bring back the one before it. The database deletes their
 * analyses and vectors with them. Reports made from a resume (learning paths, job matches, insights) stay.
 */
export async function deleteResumes(db: Database, userId: string) {
  return (await db.delete(resumes).where(eq(resumes.userId, userId)).returning({ id: resumes.id })).length;
}
