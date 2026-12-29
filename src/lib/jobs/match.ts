/**
 * The vectors behind the "Best match" sort of the jobs page: one per listing, made by the sync, and one per resume, made
 * when the person first sorts by it. No `server-only` here: the sync runs through tsx.
 */
import { and, eq, or, isNull, ne, sql } from "drizzle-orm";
import type { Embedder } from "../ai/embeddings";
import { redactResume } from "../ai/redact";
import type { Database } from "../db";
import { jobEmbeddings, jobs, resumeEmbeddings } from "../db/schema";
import { errorForLog, logger } from "../logger";

/** The model reads 8,192 tokens, about 30,000 characters of English. The longest listing so far has 18,600. */
const MAX_CHARS = 24_000;
/** Texts in one request, saved together, so that a run that is cut off keeps what it has. */
const BATCH = 16;
const AT_ONCE = 4;
/** One bad text fails its batch every time and must not stop the others, but a service that is down should stop the run. */
const MAX_FAILED = 4;

export type Embedded = { embedded: number; missing: number };

/** Embeds the open listings that are new or changed, or have a vector of another model. */
export async function embedJobs(db: Database, embedder: Embedder): Promise<Embedded> {
  const text = sql<string>`left(${jobs.title} || E'\n' || ${jobs.description}, ${sql.raw(String(MAX_CHARS))})`;
  const stale = await db
    .select({ id: jobs.id, text, hash: sql<string>`md5(${text})` })
    .from(jobs)
    .leftJoin(jobEmbeddings, eq(jobEmbeddings.jobId, jobs.id))
    .where(and(eq(jobs.isActive, true), ne(jobs.source, "demo"), or(isNull(jobEmbeddings.jobId), ne(jobEmbeddings.embeddingModel, embedder.model), sql`${jobEmbeddings.hash} <> md5(${text})`)));
  let next = 0, failed = 0, embedded = 0;
  const worker = async () => {
    while (next < stale.length && failed < MAX_FAILED) {
      const batch = stale.slice(next, (next += BATCH));
      const vectors = await embedder.documents(batch.map((j) => j.text));
      const rows = batch.flatMap(({ id, hash }, k) => (vectors[k] ? [{ jobId: id, hash, embedding: vectors[k], embeddingModel: embedder.model }] : []));
      if (rows.length < batch.length) failed++;
      if (!rows.length) continue;
      await db
        .insert(jobEmbeddings)
        .values(rows)
        .onConflictDoUpdate({ target: jobEmbeddings.jobId, set: { hash: sql`excluded.hash`, embedding: sql`excluded.embedding`, embeddingModel: sql`excluded.embedding_model` } });
      embedded += rows.length;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return { embedded, missing: stale.length - embedded };
}

/** What is sent of a resume. */
export const resumeText = (content: string, name: string) => redactResume(content, name).slice(0, MAX_CHARS);

/**
 * Makes sure that a resume has its vector, and says whether it does. A stored one also counts without an embedder.
 * It never fails: without a vector, Best match compares skills only. The caller has checked whose resume it is.
 */
export async function ensureResumeVector(db: Database, embedder: Embedder | null, model: string, resume: { id: string; content: string }, name: string): Promise<boolean> {
  try {
    const [stored] = await db.select({ model: resumeEmbeddings.embeddingModel }).from(resumeEmbeddings).where(eq(resumeEmbeddings.resumeId, resume.id));
    if (stored?.model === model) return true;
    const embedding = await embedder?.query(resumeText(resume.content, name));
    if (!embedding) return false;
    const row = { embedding, embeddingModel: model };
    await db.insert(resumeEmbeddings).values({ resumeId: resume.id, ...row }).onConflictDoUpdate({ target: resumeEmbeddings.resumeId, set: row });
    return true;
  } catch (err) {
    logger.error("resume_vector_failed", errorForLog(err));
    return false;
  }
}
