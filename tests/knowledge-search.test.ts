import { sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createEmbedder, type Embedder } from "@/lib/ai/embeddings";
import { getDb, type Database } from "@/lib/db";
import { EMBEDDING_DIMENSIONS, knowledgeChunks, knowledgeItems } from "@/lib/db/schema";
import { loadKnowledge, type Knowledge } from "@/lib/knowledge/load";
import { fuse, searchKeywords, searchKnowledge, searchVectors } from "@/lib/knowledge/search";
import { planSync, syncKnowledge, toRows } from "@/lib/knowledge/sync";

// The real knowledge base in an in-memory database. Only the vectors are invented: each text points in a direction of its own.

const MODEL = "@cf/test/model";
const { knowledge } = loadKnowledge();
const { chunks } = toRows(knowledge);
const place = new Map(chunks.map((c, i) => [`${c.title}\n${c.text}`, i]));
const direction = (i: number) => Array.from({ length: EMBEDDING_DIMENSIONS }, (_, d) => (d === i ? 1 : 0.001));
const vectorOf = (id: string) => direction(chunks.findIndex((c) => c.id === id));

function fakeEmbedder(over: Partial<Embedder> = {}) {
  return { model: MODEL, query: vi.fn(async () => null as number[] | null), documents: vi.fn(async (texts: string[]) => texts.map((t) => direction(place.get(t) ?? 1000)) as (number[] | null)[]), ...over };
}

let db: Database;
beforeAll(async () => {
  db = await getDb();
  await syncKnowledge(db, knowledge, fakeEmbedder(), MODEL);
}, 60_000);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ids = (hits: { id: string }[]) => hits.map((h) => h.id);
const missing = async () => (await db.select({ id: knowledgeChunks.id }).from(knowledgeChunks).where(sql`embedding is null`)).map((r) => r.id);

describe("sync", () => {
  it("makes one text of each resource and question and one of each section of a guide", async () => {
    expect(chunks).toHaveLength(knowledge.resources.length + knowledge.questions.length + 5 * knowledge.guides.length);
    expect(await db.$count(knowledgeChunks)).toBe(chunks.length);
    expect(await db.$count(knowledgeItems)).toBe(knowledge.resources.length + knowledge.questions.length + knowledge.guides.length);
    expect(await missing()).toEqual([]);
  });

  it("embeds nothing when nothing changed", async () => {
    const embedder = fakeEmbedder();
    expect(await syncKnowledge(db, knowledge, embedder, MODEL)).toMatchObject({ changed: 0, toEmbed: 0, removed: [], withoutVector: 0 });
    expect(embedder.documents).toHaveBeenCalledWith([]);
  });

  it("embeds a changed text only, removes what left the files, and drops a vector that no longer fits", async () => {
    const [first, second, ...rest] = knowledge.resources;
    const changed: Knowledge = { ...knowledge, resources: [{ ...first!, summary: `${first!.summary} More.` }, ...rest] };
    const embedder = fakeEmbedder({ documents: vi.fn(async (texts: string[]) => texts.map(() => null)) });
    expect(await syncKnowledge(db, changed, embedder, MODEL)).toMatchObject({ changed: 1, toEmbed: 1, removed: [second!.id], withoutVector: 1 });
    expect(await missing()).toEqual([first!.id]);
    // The next run fills it in, and the entry that came back.
    expect(await syncKnowledge(db, knowledge, fakeEmbedder(), MODEL)).toMatchObject({ toEmbed: 2, withoutVector: 0 });
    expect(await missing()).toEqual([]);
  });

  it("keeps the vectors of unchanged texts when it has no keys, and wants all of them again for another model", async () => {
    await syncKnowledge(db, knowledge, null, MODEL);
    expect(await missing()).toEqual([]);
    expect((await planSync(db, knowledge, "@cf/test/other")).plan).toMatchObject({ changed: 0, toEmbed: chunks.length });
  });
});

describe("keyword search", () => {
  it("finds a text by some of the words of a whole sentence", async () => {
    expect(ids(await searchKeywords(db, { query: "How can two transactions wait for each other forever, and what is a deadlock?" }))[0]).toBe("q-cs-deadlock");
  });

  it("tells C, C++ and C# apart, which full-text search cannot", async () => {
    for (const skill of ["C++", "C#"]) {
      const hits = await searchKeywords(db, { query: `Learn ${skill}` });
      expect(hits[0]!.skills, skill).toContain(skill);
    }
  });

  it("leaves out other roles and other kinds, and keeps what is for everybody", async () => {
    const hits = await searchKeywords(db, { query: "tell me about a team, a design and a user", role: "Data Analyst", kinds: ["question"] });
    expect(hits.length).toBeGreaterThan(5);
    const roles = new Map(chunks.map((c) => [c.id, c.roles]));
    for (const h of hits) {
      expect(h.kind).toBe("question");
      expect(roles.get(h.id) ?? ["Data Analyst"]).toContain("Data Analyst");
    }
    expect(hits.some((h) => roles.get(h.id) === null)).toBe(true);
  });

  it("takes any text as a query", async () => {
    for (const query of ["' | & ! ( ) :* <-> \\", "the and of", "https://a.example/x?a=1&b=2&c='3'", "नमस्ते", "C:\\temp\\file it's", "word ".repeat(8_000), Array.from({ length: 8_000 }, (_, i) => `word${i}`).join(" ")]) {
      await expect(searchKeywords(db, { query }), query.slice(0, 40)).resolves.toBeInstanceOf(Array);
    }
  });
});

describe("vector search", () => {
  it("finds the nearest text, also when a filter leaves out most of the others", async () => {
    expect(ids(await searchVectors(db, vectorOf("res-sqlbolt"), MODEL, { query: "" }))[0]).toBe("res-sqlbolt");
    const filtered = await searchVectors(db, vectorOf("res-sqlbolt"), MODEL, { query: "", role: "Product Designer", kinds: ["guide"] });
    expect(filtered.map((h) => h.itemId)).toEqual(Array(5).fill("guide-product-designer"));
  });

  it("ignores vectors of another model", async () => expect(await searchVectors(db, vectorOf("res-sqlbolt"), "@cf/test/other", { query: "" })).toEqual([]));
});

describe("both together", () => {
  it("adds up the places in both lists", () => {
    const list = (s: string) => [...s].map((id) => ({ id }));
    expect(ids(fuse(list("abc"), list("cd")))).toEqual(["c", "a", "b", "d"]);
    expect(ids(fuse(list("ab"), list("ba")))).toEqual(["a", "b"]);
    // The first list can count for more, and then a word match alone comes after every match by meaning.
    expect(ids(fuse(list("abc"), list("cd"), { weight: 5, k: 5 }))).toEqual(["a", "c", "b", "d"]);
    expect(ids(fuse(list("ab"), list("cb"), { weight: 0.1 }))).toEqual(["b", "c", "a"]);
  });

  it("uses the vector as well when there is one", async () => {
    const embedder = fakeEmbedder({ query: vi.fn(async () => vectorOf("res-sqlbolt")) });
    const { hits, mode } = await searchKnowledge(db, embedder, { query: "deadlock", limit: 3 });
    expect(mode).toBe("hybrid");
    expect(hits).toHaveLength(3);
    expect(ids(hits)).toEqual(expect.arrayContaining(["res-sqlbolt", "q-cs-deadlock"]));
  });

  it("goes on with keywords without keys, after a failure, and before anything is embedded with this model", async () => {
    const expected = ids(await searchKeywords(db, { query: "deadlock" })).slice(0, 5);
    for (const embedder of [null, fakeEmbedder(), fakeEmbedder({ model: "@cf/test/other", query: vi.fn(async () => direction(1)) })]) {
      const { hits, mode } = await searchKnowledge(db, embedder, { query: "deadlock" });
      expect(mode).toBe("keywords");
      expect(ids(hits)).toEqual(expected);
    }
    expect(await searchKnowledge(db, null, { query: "  " })).toEqual({ hits: [], mode: "keywords" });
  });
});

describe("Cloudflare", () => {
  const config = { CLOUDFLARE_ACCOUNT_ID: "0".repeat(32), CLOUDFLARE_API_TOKEN: "secret-token", EMBEDDING_MODEL: MODEL };
  const answer = (data: unknown, status = 200) => new Response(JSON.stringify({ result: { data } }), { status });

  it("needs both keys", () => expect(createEmbedder({ EMBEDDING_MODEL: MODEL, CLOUDFLARE_API_TOKEN: "x" }, 2)).toBeNull());

  it("sends queries and documents apart, 32 documents at a time, in order", async () => {
    const sent: Record<string, string[]>[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as Record<string, string[]>;
      sent.push(body);
      return answer(Object.values(body)[0]!.map((t) => [Number(t), 0]));
    });
    const embedder = createEmbedder(config, 2)!;
    expect(await embedder.query("7")).toEqual([7, 0]);
    expect(await embedder.documents(Array.from({ length: 40 }, (_, i) => String(i)))).toEqual(Array.from({ length: 40 }, (_, i) => [i, 0]));
    expect(sent.map((b) => [Object.keys(b)[0], Object.values(b)[0]!.length])).toEqual([["queries", 1], ["documents", 32], ["documents", 8]]);
  });

  it("gives null for a bad answer, tries documents twice, and logs neither the text nor the key", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const embedder = createEmbedder(config, 2)!;
    for (const bad of [() => answer([[1, 2]], 500), () => answer([[1, 2, 3]]), () => answer([]), () => answer([[1, null]]), () => new Response("<html>"), () => { throw new TypeError("private words"); }]) {
      const fetch = vi.fn(async () => bad());
      vi.stubGlobal("fetch", fetch);
      expect(await embedder.query("private words")).toBeNull();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(await embedder.documents(["private words"])).toEqual([null]);
      expect(fetch).toHaveBeenCalledTimes(3);
    }
    expect(warn.mock.calls.join()).not.toMatch(/private words|secret-token/);
  });

  it("gives up on a query after 3 seconds", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason as Error))));
    const started = performance.now();
    expect(await createEmbedder(config, 2)!.query("slow")).toBeNull();
    expect(performance.now() - started).toBeLessThan(4_000);
  });
});
