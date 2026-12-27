import { createHash } from "node:crypto";
import { getTableColumns, inArray, sql } from "drizzle-orm";
import type { Embedder } from "../ai/embeddings";
import type { Database } from "../db";
import { knowledgeChunks as chunks, knowledgeItems as items } from "../db/schema";
import type { Knowledge } from "./load";

type Item = typeof items.$inferInsert;
type Chunk = Omit<typeof chunks.$inferInsert, "embedding" | "embeddingModel">;

const chunk = (c: Omit<Chunk, "hash">): Chunk => ({ ...c, hash: createHash("sha256").update(embeddedText(c)).digest("hex") });
const embeddedText = (c: { title: string; text: string }) => `${c.title}\n${c.text}`;

/** The rows for the two tables. Mistakes are left out of the text of a question, because they describe what it is not about. */
export function toRows({ resources, questions, guides }: Knowledge): { items: Item[]; chunks: Chunk[] } {
  return {
    items: [
      ...resources.map((r) => ({ id: r.id, kind: "resource" as const, title: r.title, url: r.url, data: r })),
      ...questions.map((q) => ({ id: q.id, kind: "question" as const, title: q.question, url: null, data: q })),
      ...guides.map((g) => ({ id: g.id, kind: "guide" as const, title: g.role, url: null, data: g })),
    ],
    chunks: [
      ...resources.map((r) => chunk({ id: r.id, itemId: r.id, roles: null, skills: r.skills, title: r.title, text: `${r.summary}\nTeaches: ${r.skills.join(", ")}.` })),
      ...questions.map((q) => chunk({ id: q.id, itemId: q.id, roles: q.roles === "all" ? null : q.roles, skills: q.skills, title: q.question, text: [...q.strong, q.followUp].join("\n") })),
      ...guides.flatMap((g) => g.sections.map((s) => chunk({ id: s.id, itemId: g.id, roles: [g.role], skills: [], title: `${g.role}: ${s.title}`, text: s.text }))),
    ],
  };
}

export type SyncPlan = { items: number; chunks: number; changed: number; removed: string[]; toEmbed: number };

const WRITE = 50;
const batches = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / WRITE) }, (_, i) => list.slice(i * WRITE, (i + 1) * WRITE));

/** What a sync would do. Only reads. */
export async function planSync(db: Database, knowledge: Knowledge, model: string) {
  const rows = toRows(knowledge);
  const storedItems = await db.select({ id: items.id }).from(items);
  const stored = new Map((await db.select({ id: chunks.id, hash: chunks.hash, model: chunks.embeddingModel }).from(chunks)).map((c) => [c.id, c]));
  const ids = new Set([...rows.items, ...rows.chunks].map((r) => r.id));
  const toEmbed = rows.chunks.filter((c) => stored.get(c.id)?.hash !== c.hash || stored.get(c.id)?.model !== model);
  const removedItems = storedItems.map((i) => i.id).filter((id) => !ids.has(id));
  const removedChunks = [...stored.keys()].filter((id) => !ids.has(id));
  const plan: SyncPlan = { items: rows.items.length, chunks: rows.chunks.length, changed: rows.chunks.filter((c) => stored.get(c.id)?.hash !== c.hash).length, removed: [...new Set([...removedItems, ...removedChunks])], toEmbed: toEmbed.length };
  return { rows, toEmbed, removedItems, removedChunks, plan };
}

/**
 * Makes the tables equal to the files. Only new and changed texts are embedded, and those that have no vector yet or
 * one of another model. A text that could not be embedded is saved without a vector, and the next sync tries it again.
 */
export async function syncKnowledge(db: Database, knowledge: Knowledge, embedder: Embedder | null, model: string): Promise<SyncPlan & { withoutVector: number }> {
  const { rows, toEmbed, removedItems, removedChunks, plan } = await planSync(db, knowledge, model);
  // Before the transaction, which should not stay open during requests to another service.
  const vectors = embedder ? await embedder.documents(toEmbed.map(embeddedText)) : toEmbed.map(() => null);
  const fresh = new Map(toEmbed.map((c, i) => [c.id, vectors[i] ?? null]));

  await db.transaction(async (tx) => {
    if (removedItems.length) await tx.delete(items).where(inArray(items.id, removedItems));
    if (removedChunks.length) await tx.delete(chunks).where(inArray(chunks.id, removedChunks));
    for (const batch of batches(rows.items)) {
      await tx.insert(items).values(batch).onConflictDoUpdate({
        target: items.id,
        set: { kind: sql`excluded.kind`, title: sql`excluded.title`, url: sql`excluded.url`, data: sql`excluded.data`, updatedAt: sql`now()` },
        // So that `updated_at` says when the entry itself last changed.
        setWhere: sql`(${items.kind}, ${items.title}, ${items.url}, ${items.data}) is distinct from (excluded.kind, excluded.title, excluded.url, excluded.data)`,
      });
    }
    for (const batch of batches(rows.chunks)) {
      const values = batch.map((c) => ({ ...c, embedding: fresh.get(c.id) ?? null, embeddingModel: fresh.get(c.id) ? model : null }));
      // A vector stays only while it belongs to the same text; a new one replaces it.
      const keep = (column: string) => sql.raw(`case when excluded.embedding is not null or knowledge_chunks.hash <> excluded.hash then excluded.${column} else knowledge_chunks.${column} end`);
      const { itemId, roles, skills, title, text, hash } = getTableColumns(chunks);
      const set = Object.fromEntries(Object.entries({ itemId, roles, skills, title, text, hash }).map(([key, column]) => [key, sql.raw(`excluded.${column.name}`)]));
      await tx.insert(chunks).values(values).onConflictDoUpdate({ target: chunks.id, set: { ...set, embedding: keep("embedding"), embeddingModel: keep("embedding_model") } });
    }
  });
  return { ...plan, withoutVector: vectors.filter((v) => !v).length };
}
