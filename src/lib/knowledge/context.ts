import "server-only";
import { and, arrayOverlaps, desc, eq, inArray, sql } from "drizzle-orm";
import { createEmbedder } from "../ai/embeddings";
import { redactQuery } from "../ai/redact";
import type { InterviewMode } from "../ai/schemas";
import { shuffle } from "../analysis/quiz";
import { namedRole } from "../analysis/taxonomy";
import { getDb } from "../db";
import { EMBEDDING_DIMENSIONS, interviewSessions, knowledgeChunks as chunks, knowledgeItems as items } from "../db/schema";
import { env } from "../env";
import { errorForLog, logger } from "../logger";
import type { Question, Resource } from "./schema";
import { searchKnowledge } from "./search";

const embedder = createEmbedder(env, EMBEDDING_DIMENSIONS);

/** Reports work without the knowledge base too, only with nothing to cite, so a failure here never stops one. */
async function orElse<T>(empty: T, find: () => Promise<T>): Promise<T> {
  try {
    return await find();
  } catch (err) {
    logger.error("knowledge_not_available", errorForLog(err));
    return empty;
  }
}

const LEVELS = ["beginner", "intermediate", "advanced"];
/** For one report. Every line costs tokens, and Groq's free plan allows few a minute. */
const MAX_TAGGED = 16;
const MAX_FOUND = 5;

/**
 * Resources that a report may cite: for each skill in turn the best tagged with it, then what a search for `text` finds
 * besides. `text` may be anything the person typed or pasted; it is redacted here, because it can go to the embedding service.
 */
export const resourcesFor = (skills: string[], text: string, candidateName: string): Promise<Resource[]> =>
  orElse([], async () => {
    const db = await getDb();
    const [tagged, found] = await Promise.all([
      skills.length ? db.select({ data: items.data }).from(chunks).innerJoin(items, eq(items.id, chunks.itemId)).where(and(eq(items.kind, "resource"), arrayOverlaps(chunks.skills, skills))) : [],
      searchKnowledge(db, embedder, { query: redactQuery(text, candidateName).slice(0, 6_000), kinds: ["resource"], limit: MAX_FOUND }),
    ]);
    logger.info("resources_found", { search: found.mode, tagged: tagged.length, found: found.hits.length });
    const all = tagged.map((t) => t.data as Resource);
    const rank = (r: Resource, skill: string) => (r.skills[0] === skill ? 0 : 10) + LEVELS.indexOf(r.level);
    const bySkill = skills.map((skill) => all.filter((r) => r.skills.includes(skill)).sort((a, b) => rank(a, skill) - rank(b, skill) || a.id.localeCompare(b.id)));
    // The first for every skill before the second for any, so that no skill goes without.
    const picked = new Map<string, Resource>();
    for (let place = 0; place < 3; place++) for (const list of bySkill) if (list[place] && picked.size < MAX_TAGGED) picked.set(list[place]!.id, list[place]!);
    for (const hit of found.hits) picked.set(hit.id, hit.data as Resource);
    return [...picked.values()];
  });

/** With a follow-up after each, as many as the 12 answers of an interview need. */
export const PLANNED_QUESTIONS = 6;

/**
 * The questions of a new interview, easier ones first, and those of the person's last interviews only if there are too
 * few others. None for a role that we have no questions for, unless a search by meaning finds some: by words alone
 * "Game developer" finds what designers hand over to developers.
 */
export const planInterview = (role: string, mode: InterviewMode, candidate: { id: string; name: string }): Promise<string[]> =>
  orElse([], async () => {
    const db = await getDb();
    const known = namedRole(role)?.title;
    let questions: Question[];
    if (known || mode === "behavioral") {
      const rows = await db
        .select({ data: items.data })
        .from(chunks)
        .innerJoin(items, eq(items.id, chunks.itemId))
        .where(and(eq(items.kind, "question"), sql`${items.data} ->> 'mode' = ${mode}`, known ? sql`(${chunks.roles} is null or ${known} = any(${chunks.roles}))` : sql`${chunks.roles} is null`));
      questions = shuffle(rows.map((r) => r.data as Question));
    } else {
      const { hits, mode: searched } = await searchKnowledge(db, embedder, { query: redactQuery(role, candidate.name), kinds: ["question"], mode, limit: PLANNED_QUESTIONS });
      questions = searched === "hybrid" ? hits.map((h) => h.data as Question) : [];
    }
    const last = await db.select({ ids: interviewSessions.questionIds }).from(interviewSessions).where(eq(interviewSessions.userId, candidate.id)).orderBy(desc(interviewSessions.createdAt)).limit(5);
    const recent = new Set(last.flatMap((s) => s.ids));
    return questions
      .sort((a, b) => Number(recent.has(a.id)) - Number(recent.has(b.id)))
      .slice(0, PLANNED_QUESTIONS)
      .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))
      .map((q) => q.id);
  });

/** In the order of the ids, with undefined for one that has left the knowledge base. */
export const questionsById = (ids: string[]): Promise<(Question | undefined)[]> =>
  orElse(ids.map(() => undefined), async () => {
    if (!ids.length) return [];
    const rows = await (await getDb()).select({ id: items.id, data: items.data }).from(items).where(and(eq(items.kind, "question"), inArray(items.id, ids)));
    const byId = new Map(rows.map((r) => [r.id, r.data as Question]));
    return ids.map((id) => byId.get(id));
  });

/** What a page shows of a cited resource. */
export type Source = Pick<Resource, "id" | "title" | "by" | "url" | "kind" | "level" | "cost">;

/** By id, for the ids that are resources in the knowledge base: a page shows no other. */
export const sourcesById = (ids: string[]): Promise<Record<string, Source>> =>
  orElse({}, async () => {
    if (!ids.length) return {};
    const rows = await (await getDb()).select({ data: items.data }).from(items).where(and(eq(items.kind, "resource"), inArray(items.id, [...new Set(ids)])));
    return Object.fromEntries(
      rows.map(({ data }) => {
        const { id, title, by, url, kind, level, cost } = data as Resource;
        return [id, { id, title, by, url, kind, level, cost }];
      }),
    );
  });
