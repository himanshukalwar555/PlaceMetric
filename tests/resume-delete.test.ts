import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Embedder } from "@/lib/ai/embeddings";
import { DELETE, POST } from "@/app/api/resume/route";
import { analysisHistory, latestResume } from "@/lib/data";
import { getDb, schema, type Database } from "@/lib/db";
import { ensureResumeVector } from "@/lib/jobs/match";

// The real routes on an in-memory database, with the offline engine. Only the session is faked.
const session = vi.hoisted(() => ({ user: { id: "", name: "Priya Sharma" } }));
vi.mock("@/lib/auth/session", () => ({ requireApiUser: async () => session.user }));

const { user, resumes, resumeAnalyses, resumeEmbeddings, skillGapReports, learningProgress, jobMatches, careerInsights, interviewSessions } = schema;
const RESUME = "Built the Ledgerbird payments service in Java and Spring Boot, cutting p95 latency by 40%. ".repeat(6);
const MODEL = "test-model";
/** A vector that says which text it was made from. */
const embedder = { model: MODEL, query: async (text: string) => Array.from({ length: schema.EMBEDDING_DIMENSIONS }, (_, i) => (i === (text.includes("Kotlin") ? 1 : 0) ? 1 : 0)) } as unknown as Embedder;

let db: Database;
beforeAll(async () => {
  db = await getDb();
}, 60_000);
const newUser = async () => (await db.insert(user).values({ name: "Priya Sharma", email: `${crypto.randomUUID()}@example.com` }).returning())[0]!.id;
beforeEach(async () => {
  for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation(() => {});
  await db.delete(user);
  session.user = { id: await newUser(), name: "Priya Sharma" };
});

async function upload(text = RESUME) {
  const form = new FormData();
  form.set("text", text);
  expect((await POST(new Request("http://localhost/api/resume", { method: "POST", body: form }), undefined)).status).toBe(201);
  return (await latestResume(session.user.id))!;
}
const bestMatch = async () => ensureResumeVector(db, embedder, MODEL, (await latestResume(session.user.id))!, "Priya Sharma");
const vectors = () => db.select().from(resumeEmbeddings);
const remove = async () => (await DELETE(new Request("http://localhost/api/resume", { method: "DELETE" }), undefined)).json();

describe("uploading a new resume", () => {
  it("replaces the old Best match vector", async () => {
    const first = await upload();
    await bestMatch();
    expect(await vectors()).toMatchObject([{ resumeId: first.id }]);

    const second = await upload(`${RESUME} Then moved it to Kotlin.`);
    expect(await vectors()).toEqual([]);
    await bestMatch();
    const [vector, ...others] = await vectors();
    expect(others).toEqual([]);
    expect(vector!.resumeId).toBe(second.id);
    expect(vector!.embedding.slice(0, 2)).toEqual([0, 1]);
  });

  it("leaves the vectors of other people alone", async () => {
    const theirs = await upload();
    await bestMatch();
    session.user = { ...session.user, id: await newUser() };
    await upload();
    expect(await vectors()).toMatchObject([{ resumeId: theirs.id }]);
  });
});

describe("deleting the resume", () => {
  it("removes every version with its scores and vector, and nobody else's", async () => {
    const theirs = await upload();
    await bestMatch();
    const me = await newUser();
    session.user = { ...session.user, id: me };
    await upload();
    await upload();
    await bestMatch();
    expect(await vectors()).toHaveLength(2);

    expect(await remove()).toEqual({ deleted: 2 });
    expect(await latestResume(me)).toBeNull();
    expect(await analysisHistory(me)).toEqual([]);
    expect(await db.select({ id: resumes.id }).from(resumes)).toEqual([{ id: theirs.id }]);
    expect(await db.select().from(resumeAnalyses)).toHaveLength(1);
    expect(await vectors()).toMatchObject([{ resumeId: theirs.id }]);
    // A second click, or a second tab.
    expect(await remove()).toEqual({ deleted: 0 });
  });

  it("keeps the reports made from it, which go with the account", async () => {
    await upload();
    const userId = session.user.id, provider = "offline";
    const [gap] = await db.insert(skillGapReports).values({ userId, targetRole: "Backend Engineer", readiness: 50, result: {} as never, provider }).returning();
    await db.insert(learningProgress).values({ reportId: gap!.id, phase: 0, goal: 0 });
    await db.insert(jobMatches).values({ userId, jobTitle: "SDE", matchScore: 60, result: {} as never, provider });
    await db.insert(careerInsights).values({ userId, result: {} as never, provider });
    await db.insert(interviewSessions).values({ userId, role: "Backend Engineer", mode: "technical" });
    const kept = async () => (await Promise.all([skillGapReports, learningProgress, jobMatches, careerInsights, interviewSessions].map((t) => db.select().from(t)))).map((rows) => rows.length);

    await remove();
    expect(await kept()).toEqual([1, 1, 1, 1, 1]);
    await db.delete(user).where(eq(user.id, userId));
    expect(await kept()).toEqual([0, 0, 0, 0, 0]);
  });
});
