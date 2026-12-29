import { beforeAll, beforeEach, expect, it } from "vitest";
import { getDb, schema, type Database } from "@/lib/db";
import { progressFor } from "@/lib/progress";

const s = schema;
let db: Database, me: string, other: string;
beforeAll(async () => {
  db = await getDb();
}, 60_000);
const newUser = async () => (await db.insert(s.user).values({ name: "Asha Rao", email: `${crypto.randomUUID()}@example.com` }).returning())[0]!.id;
beforeEach(async () => {
  await db.delete(s.user);
  [me, other] = [await newUser(), await newUser()];
});
const day = (n: number) => new Date(Date.UTC(2026, 11, n));
const provider = "offline";
const roadmap = [{ title: "Basics", goals: ["a", "b"] }, { title: "Projects", goals: ["c"] }];

async function fill(userId: string) {
  for (const [d, score] of [[1, 40], [3, 60], [2, 50]] as const) {
    const [r] = await db.insert(s.resumes).values({ userId, content: "x" }).returning();
    await db.insert(s.resumeAnalyses).values({ userId, resumeId: r!.id, overallScore: score, result: {} as never, provider, createdAt: day(d) });
  }
  const gaps = await db.insert(s.skillGapReports).values([[1, "Data Analyst", 30], [2, "Data Scientist", 20], [3, "Data Scientist", 25], [4, "Data Analyst", 45]].map(([d, targetRole, readiness]) => ({ userId, targetRole: targetRole as string, readiness: readiness as number, result: { roadmap } as never, provider, createdAt: day(d as number) }))).returning();
  // Goals of an older path must not count for the one that is shown.
  await db.insert(s.learningProgress).values([{ reportId: gaps[0]!.id, phase: 1, goal: 0 }, { reportId: gaps[3]!.id, phase: 0, goal: 1 }]);
  await db.insert(s.interviewSessions).values([[1, 55], [2, null], [3, 70]].map(([d, score]) => ({ userId, role: "Data Analyst", mode: "technical" as const, score: score as number | null, createdAt: day(d!) })));
  await db.insert(s.assessments).values([["SQL", 50, "submitted"], ["SQL", 90, "submitted"], ["SQL", 70, "submitted"], ["Python", null, "in_progress"], ["Cooking", 30, "submitted"]].map(([skill, score, status]) => ({ userId, skill: skill as string, level: "mixed", questions: [], score: score as number | null, status: status as "submitted", provider })));
}

it("collects what the person saved, oldest first, and nobody else's", async () => {
  await fill(other);
  const nothing = { resume: [], readiness: null, interviews: [], subjects: [], goals: null, applications: { all: 0, saved: 0, applied: 0, interviewing: 0, offer: 0, rejected: 0 } };
  expect(await progressFor(db, me)).toEqual(nothing);
  await fill(me);
  const at = (d: number, score: number) => ({ at: day(d).toISOString(), score });
  expect(await progressFor(db, me)).toEqual({
    ...nothing,
    resume: [at(1, 40), at(2, 50), at(3, 60)],
    readiness: { role: "Data Analyst", scores: [at(1, 30), at(4, 45)], others: [{ role: "Data Scientist", score: 25 }] },
    interviews: [at(1, 55), at(3, 70)],
    subjects: [{ subject: "SQL", best: 90, attempts: 3 }, { subject: "General questions", best: 30, attempts: 1 }],
    goals: [{ phase: "Basics", done: 1, goals: 2 }, { phase: "Projects", done: 0, goals: 1 }],
  });
});
