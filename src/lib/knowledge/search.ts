import { and, cosineDistance, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Embedder } from "../ai/embeddings";
import { extractSkills } from "../analysis/taxonomy";
import type { Database } from "../db";
import { knowledgeChunks as c, knowledgeItems as i } from "../db/schema";
import type { Question, Resource, Guide } from "./schema";

// No `server-only` here: the search is measured by a script.

export type KnowledgeKind = "resource" | "question" | "guide";
export type SearchOptions = {
  /** Redacted, if a person wrote any of it: it is sent to the embedding service. */
  query: string;
  /** Title of a role: leaves out what is only for other roles. */
  role?: string;
  kinds?: KnowledgeKind[];
  /** Only questions of this kind of interview. */
  mode?: Question["mode"];
  limit?: number;
};
export type Hit = { id: string; itemId: string; kind: KnowledgeKind; title: string; text: string; url: string | null; skills: string[]; data: Resource | Question | Guide };
export type SearchResult = { hits: Hit[]; mode: "hybrid" | "keywords" };

/** How many results of each search are merged. */
const CANDIDATES = 20;
/** The usual constant of reciprocal rank fusion: a first place counts only a little more than a second. */
export const RRF_K = 60;
/** How much a place in the search by meaning counts against the same place in the search by words. More was tried: see scripts/search-tuning-inputs.ts. */
export const VECTOR_WEIGHT = 1;
/**
 * What the exact match of all skills in the query adds to the text rank, which is between 0 and 1. High enough that
 * "Learn C#" finds C# before a text that is called "Learn C++".
 */
const SKILL_WEIGHT = 0.5;
const MAX_WORDS = 200;

const fields = { id: c.id, itemId: c.itemId, kind: i.kind, title: c.title, text: c.text, url: i.url, skills: c.skills, data: i.data };

const array = (values: string[]) => sql`array[${sql.join(values.map((v) => sql`${v}`), sql`, `)}]::text[]`;
const filters = ({ role, kinds, mode }: SearchOptions): (SQL | undefined)[] => [
  mode ? sql`${i.data} ->> 'mode' = ${mode}` : undefined,
  role ? sql`(${c.roles} is null or ${role} = any(${c.roles}))` : undefined, kinds ? inArray(i.kind, kinds) : undefined,
];

/** Any of the first distinct words, each quoted as a tsquery wants it. A pasted job description has too many for one tsquery. */
const anyWord = (query: string) => sql`(
  select coalesce(string_agg('''' || replace(replace(lexeme, '\\', '\\\\'), '''', '''''') || '''', ' | '), '')::tsquery
  from (select lexeme from unnest(to_tsvector('english', ${query})) order by positions[1] limit ${MAX_WORDS}) as w)`;

/**
 * Full-text search for any of the words, because a question in full sentences has words that no text contains. Skills
 * also match as tags, since full-text search drops the signs of C++, C# and Node.js.
 */
export async function searchKeywords(db: Database, options: SearchOptions): Promise<Hit[]> {
  const words = anyWord(options.query);
  const named = extractSkills(options.query).map((s) => s.name);
  const common = named.length ? sql`cardinality(array(select unnest(${c.skills}) intersect select unnest(${array(named)})))` : sql`0`;
  const score = sql`ts_rank(${c.search}, ${words}) + ${SKILL_WEIGHT}::float * ${common} / ${Math.max(named.length, 1)}::int`;
  return db
    .select(fields)
    .from(c)
    .innerJoin(i, eq(i.id, c.itemId))
    .where(and(named.length ? sql`(${c.search} @@ ${words} or ${c.skills} && ${array(named)})` : sql`${c.search} @@ ${words}`, ...filters(options)))
    .orderBy(sql`${score} desc`, c.id)
    .limit(CANDIDATES);
}

/**
 * The nearest texts. The index first finds the 40 nearest of all and only then applies a filter, which could leave
 * almost nothing, so with a filter every distance is worked out. That is just as fast for some hundred texts.
 */
export async function searchVectors(db: Database, vector: number[], model: string, options: SearchOptions): Promise<(Hit & { distance: number })[]> {
  const distance = cosineDistance(c.embedding, vector);
  const filtered = Boolean(options.role || options.kinds || options.mode);
  return db
    .select({ ...fields, distance: sql<number>`${distance}`.mapWith(Number) })
    .from(c)
    .innerJoin(i, eq(i.id, c.itemId))
    .where(and(eq(c.embeddingModel, model), ...filters(options)))
    // Postgres cannot use the index for a sum.
    .orderBy(filtered ? sql`(${distance}) + 0` : distance)
    .limit(CANDIDATES);
}

/** Reciprocal rank fusion: adds up weight / (k + place) over the two lists. The order of the first list decides a tie. */
export function fuse<T extends { id: string }>(vectors: T[], keywords: T[], { weight = VECTOR_WEIGHT, k = RRF_K } = {}): T[] {
  const found = new Map<string, { item: T; score: number }>();
  for (const [list, counts] of [[vectors, weight], [keywords, 1]] as const) {
    list.forEach((item, place) => {
      const entry = found.get(item.id) ?? { item, score: 0 };
      entry.score += counts / (k + place + 1);
      found.set(item.id, entry);
    });
  }
  return [...found.values()].sort((a, b) => b.score - a.score).map((e) => e.item);
}

/** Searches by meaning and by words. Without an embedder, or if it fails, by words only: it never fails because of it. */
export async function searchKnowledge(db: Database, embedder: Embedder | null, options: SearchOptions): Promise<SearchResult> {
  const query = options.query.trim();
  if (!query) return { hits: [], mode: "keywords" };
  const nearest = async () => {
    const vector = await embedder?.query(query);
    return vector ? searchVectors(db, vector, embedder!.model, options) : null;
  };
  const [keywords, vectors] = await Promise.all([searchKeywords(db, { ...options, query }), nearest()]);
  // Empty when nothing is embedded yet, or everything with another model.
  const hybrid = Boolean(vectors?.length);
  return { hits: (hybrid ? fuse<Hit>(vectors!, keywords) : keywords).slice(0, options.limit ?? 5), mode: hybrid ? "hybrid" : "keywords" };
}
