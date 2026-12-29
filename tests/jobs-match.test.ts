import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Embedder } from "@/lib/ai/embeddings";
import { getDb, schema, type Database } from "@/lib/db";
import { jobsUrl, loadJobParams } from "@/lib/jobs/filters";
import { embedJobs, ensureResumeVector } from "@/lib/jobs/match";
import { PAGE_SIZE, searchJobs, type JobFilters } from "@/lib/jobs/search";

const { jobs, jobEmbeddings, resumeEmbeddings, resumes, user } = schema;
const MODEL = "test-model";
let db: Database, userId: string;
beforeAll(async () => {
  db = await getDb();
}, 60_000);
const newUser = async () => (await db.insert(user).values({ name: "Asha Rao", email: `${crypto.randomUUID()}@example.com` }).returning())[0]!.id;
beforeEach(async () => {
  await db.delete(jobs);
  await db.delete(user);
  userId = await newUser();
});

/** Points in a direction: the smaller the difference between two angles, the closer the texts. */
const at = (degrees: number) => Array.from({ length: schema.EMBEDDING_DIMENSIONS }, (_, i) => (i === 0 ? Math.cos((degrees * Math.PI) / 180) : i === 1 ? Math.sin((degrees * Math.PI) / 180) : 0));
let n = 0;
async function add(title: string, { angle, skills = ["Java"], age = 1, ...over }: Partial<typeof jobs.$inferInsert> & { angle?: number; age?: number } = {}) {
  const [job] = await db.insert(jobs).values({
    source: "greenhouse", sourceId: crypto.randomUUID(), dedupeKey: `card ${++n}`, title, company: "Acme", role: "Backend Engineer", city: "Pune", location: "Pune", type: "full_time", skills, description: `About ${title}`,
    publisher: "Acme", redirectUrl: "https://acme.example/1", postedAt: new Date(Date.now() - age * 86_400_000), ...over,
  }).returning();
  if (angle !== undefined) await db.insert(jobEmbeddings).values({ jobId: job!.id, hash: "x", embedding: at(angle), embeddingModel: MODEL });
  return job!;
}
async function addResume(owner = userId, angle: number | null = 0, model = MODEL) {
  const [r] = await db.insert(resumes).values({ userId: owner, content: "Java developer" }).returning();
  if (angle !== null) await db.insert(resumeEmbeddings).values({ resumeId: r!.id, embedding: at(angle), embeddingModel: model });
  return r!;
}
const ALL: JobFilters = { q: "", roles: [], city: null, mode: null, type: null, exp: "any", posted: "any", salary: null, source: null };
const JAVA = new Set(["Java"]);
const best = async (resumeId: string, { filters = {}, skills = JAVA as Set<string> | null, page = 1 }: { filters?: Partial<JobFilters>; skills?: Set<string> | null; page?: number } = {}) =>
  (await searchJobs(db, userId, { ...ALL, ...filters }, page, skills, { resumeId, model: MODEL })).groups.map((g) => g.openings[0]!.title);

function embedder(over: Partial<Embedder> = {}) {
  const sent: string[] = [];
  const fake: Embedder = {
    model: MODEL,
    query: async (text) => (sent.push(text), at(10)),
    documents: async (texts) => (sent.push(...texts), texts.map(() => at(20))),
    ...over,
  };
  return { ...fake, sent };
}

describe("Best match", () => {
  it("merges the order by skills and the order by text", async () => {
    await add("Neither", { angle: 80, skills: ["Go"], age: 0 });
    await add("Skills only", { angle: 90 });
    await add("Text only", { angle: 5, skills: ["Go"] });
    await add("Both", { angle: 1 });
    const found = await best((await addResume()).id);
    expect(found[0]).toBe("Both");
    expect(found[3]).toBe("Neither");
  });

  it("goes by skills alone while the resume has no vector, or one of another model", async () => {
    await add("Half", { angle: 0, skills: ["Java", "Go"], age: 0 });
    await add("All", { angle: 90 });
    expect(await best((await addResume(userId, null)).id)).toEqual(["All", "Half"]);
    expect(await best((await addResume(userId, 0, "older-model")).id)).toEqual(["All", "Half"]);
  });

  it("never reads the vector of someone else's resume", async () => {
    await add("Half", { angle: 0, skills: ["Java", "Go"] });
    await add("All, far away", { angle: 90 });
    await add("All, further", { angle: 95, age: 5 });
    const theirs = await addResume(await newUser(), 95);
    // With their vector, the last one would be first.
    expect(await best(theirs.id)).toEqual(["All, far away", "All, further", "Half"]);
  });

  it("neither hides nor favours a listing without a vector or without skills", async () => {
    await add("Best", { angle: 1 });
    await add("No skills named", { angle: 10, skills: [] });
    await add("No vector yet", { skills: ["Java", "Go"] });
    await add("Worst", { angle: 90, skills: ["Go"] });
    const found = await best((await addResume()).id);
    expect(found[0]).toBe("Best");
    expect(found[3]).toBe("Worst");
  });

  it("works for a resume without any skill we know, and with newest first as the tie break", async () => {
    await add("Older", { age: 9 });
    await add("Newer", { age: 2 });
    expect(await best((await addResume(userId, null)).id, { skills: new Set() })).toEqual(["Newer", "Older"]);
  });

  it("ranks all filtered cards and not only those of the page, once each", async () => {
    for (let i = 0; i < PAGE_SIZE + 5; i++) await add(`Job ${i}`, { angle: 90 - i, age: i });
    await add("Closed", { angle: 0, isActive: false });
    await add("Elsewhere", { angle: 0, city: "Chennai", location: "Chennai" });
    const { id } = await addResume();
    const [first, second] = [await best(id, { filters: { city: "Pune" } }), await best(id, { filters: { city: "Pune" }, page: 2 })];
    // The oldest is the closest.
    expect(first[0]).toBe(`Job ${PAGE_SIZE + 4}`);
    expect(second).toHaveLength(5);
    expect(new Set([...first, ...second]).size).toBe(PAGE_SIZE + 5);
    expect([...first, ...second]).not.toContain("Elsewhere");
  });

  it("counts a card with its best opening, and shows that one", async () => {
    await add("Weak", { dedupeKey: "twins", angle: 90, skills: ["Go"], age: 0 });
    await add("Strong", { dedupeKey: "twins", angle: 0, age: 9 });
    await add("Middle", { angle: 40, skills: ["Java", "Go"] });
    expect(await best((await addResume()).id)).toEqual(["Strong", "Middle"]);
  });

  it("leaves newest first as it was", async () => {
    await add("New", { angle: 90, skills: ["Go"], age: 0 });
    await add("Match", { angle: 0, age: 3 });
    await addResume();
    expect((await searchJobs(db, userId, ALL, 1, JAVA)).groups.map((g) => g.openings[0]!.title)).toEqual(["New", "Match"]);
  });
});

describe("the vector of a resume", () => {
  const RESUME = "Asha Rao\nasha.rao@example.com | +91 98765 43210\nJava developer at Lendly. " + "Built payment services. ".repeat(10);
  const stored = () => db.select().from(resumeEmbeddings);
  const plain = async () => (await db.insert(resumes).values({ userId, content: RESUME }).returning())[0]!;

  it("is made once, from text without personal details", async () => {
    const e = embedder();
    const resume = await plain();
    expect(await ensureResumeVector(db, e, MODEL, resume, "Asha Rao")).toBe(true);
    expect(await ensureResumeVector(db, e, MODEL, resume, "Asha Rao")).toBe(true);
    expect(e.sent).toHaveLength(1);
    expect(e.sent[0]).toContain("Built payment services.");
    expect(e.sent[0]).not.toMatch(/asha|rao|example\.com|98765|\[|\]/i);
    expect(await stored()).toMatchObject([{ resumeId: resume.id, embeddingModel: MODEL }]);
  });

  it("is made again for another model", async () => {
    const resume = await addResume(userId, 0, "older-model");
    expect(await ensureResumeVector(db, embedder(), MODEL, resume, "Asha Rao")).toBe(true);
    expect(await stored()).toMatchObject([{ embeddingModel: MODEL }]);
  });

  it("is missed without a failure when the service is off or down, and a stored one still counts", async () => {
    const resume = await plain();
    expect(await ensureResumeVector(db, null, MODEL, resume, "Asha Rao")).toBe(false);
    expect(await ensureResumeVector(db, embedder({ query: async () => null }), MODEL, resume, "Asha Rao")).toBe(false);
    expect(await stored()).toEqual([]);
    expect(await ensureResumeVector(db, null, MODEL, await addResume(), "Asha Rao")).toBe(true);
    // Deleted in the meantime.
    expect(await ensureResumeVector(db, embedder(), MODEL, { id: crypto.randomUUID(), content: RESUME }, "Asha Rao")).toBe(false);
  });

  it("is deleted with the resume and with the account", async () => {
    const resume = await addResume();
    await addResume();
    await db.delete(resumes).where(eq(resumes.id, resume.id));
    expect(await stored()).toHaveLength(1);
    await db.delete(user).where(eq(user.id, userId));
    expect(await stored()).toEqual([]);
  });
});

describe("the vectors of the listings", () => {
  it("are made for new and changed open listings only", async () => {
    const job = await add("Engineer");
    await add("Closed", { isActive: false });
    await add("Demo", { source: "demo" });
    const e = embedder();
    expect(await embedJobs(db, e)).toEqual({ embedded: 1, missing: 0 });
    expect(e.sent).toEqual(["Engineer\nAbout Engineer"]);
    expect(await embedJobs(db, e)).toEqual({ embedded: 0, missing: 0 });
    await db.update(jobs).set({ description: "Changed" }).where(eq(jobs.id, job.id));
    expect(await embedJobs(db, e)).toEqual({ embedded: 1, missing: 0 });
    expect(await embedJobs(db, embedder({ model: "newer-model" }))).toEqual({ embedded: 1, missing: 0 });
    expect(await db.select().from(jobEmbeddings)).toMatchObject([{ jobId: job.id, embeddingModel: "newer-model" }]);
    await db.delete(jobs).where(eq(jobs.id, job.id));
    expect(await db.select().from(jobEmbeddings)).toEqual([]);
  });

  it("saves the others when one batch fails, and tries it again in the next run", async () => {
    for (let i = 0; i < 40; i++) await add(`Job ${i}`);
    const e = embedder({ documents: async (texts) => texts.map((t) => (texts.some((x) => x.startsWith("Job 7\n")) ? null : at(t.length))) });
    const { embedded, missing } = await embedJobs(db, e);
    expect([embedded + missing, missing > 0 && missing <= 16]).toEqual([40, true]);
    expect(await embedJobs(db, embedder())).toEqual({ embedded: missing, missing: 0 });
  });

  it("stops asking a service that is down", async () => {
    await db.insert(jobs).values(Array.from({ length: 200 }, (_, i) => ({ source: "greenhouse" as const, sourceId: `s${i}`, dedupeKey: `d${i}`, title: "T", company: "A", role: "Backend Engineer", location: "Pune", type: "full_time" as const, skills: [], description: "x", publisher: "A", redirectUrl: "https://a.example" })));
    let requests = 0;
    const down = embedder({ documents: async (texts) => (requests++, texts.map(() => null)) });
    expect(await embedJobs(db, down)).toEqual({ embedded: 0, missing: 200 });
    expect(requests).toBeLessThan(10);
  });
});

describe("the sort in the URL", () => {
  it("is newest first unless it says otherwise", async () => {
    const read = async (sort?: string) => (await loadJobParams(Promise.resolve({ sort }))).sort;
    expect([await read(), await read("match"), await read("nonsense")]).toEqual(["newest", "match", "newest"]);
    expect([jobsUrl({ sort: "match", page: 2 }), jobsUrl({ sort: "newest" })]).toEqual(["/jobs?sort=match&page=2", "/jobs"]);
  });
});
