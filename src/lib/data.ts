import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import { certificateTitle } from "./analysis/market";
import { extractSkills } from "./analysis/taxonomy";

const s = schema;

export async function latestResume(userId: string) {
  const db = await getDb();
  const [r] = await db.select().from(s.resumes).where(eq(s.resumes.userId, userId)).orderBy(desc(s.resumes.createdAt)).limit(1);
  return r ?? null;
}

export async function latestAnalysis(userId: string) {
  const db = await getDb();
  const [r] = await db.select().from(s.resumeAnalyses).where(eq(s.resumeAnalyses.userId, userId)).orderBy(desc(s.resumeAnalyses.createdAt)).limit(1);
  return r ?? null;
}

export async function analysisHistory(userId: string, limit = 8) {
  const db = await getDb();
  return db
    .select({ id: s.resumeAnalyses.id, score: s.resumeAnalyses.overallScore, createdAt: s.resumeAnalyses.createdAt })
    .from(s.resumeAnalyses)
    .where(eq(s.resumeAnalyses.userId, userId))
    .orderBy(desc(s.resumeAnalyses.createdAt))
    .limit(limit);
}

export async function latestSkillGap(userId: string) {
  const db = await getDb();
  const [r] = await db.select().from(s.skillGapReports).where(eq(s.skillGapReports.userId, userId)).orderBy(desc(s.skillGapReports.createdAt)).limit(1);
  return r ?? null;
}

export async function learningProgressFor(reportId: string) {
  const db = await getDb();
  return db.select().from(s.learningProgress).where(eq(s.learningProgress.reportId, reportId));
}

export async function latestInsights(userId: string) {
  const db = await getDb();
  const [r] = await db.select().from(s.careerInsights).where(eq(s.careerInsights.userId, userId)).orderBy(desc(s.careerInsights.createdAt)).limit(1);
  return r ?? null;
}

export async function recentMatches(userId: string, limit = 5) {
  const db = await getDb();
  return db.select().from(s.jobMatches).where(eq(s.jobMatches.userId, userId)).orderBy(desc(s.jobMatches.createdAt)).limit(limit);
}

export async function interviewList(userId: string, limit = 6) {
  const db = await getDb();
  return db
    .select({ id: s.interviewSessions.id, role: s.interviewSessions.role, mode: s.interviewSessions.mode, score: s.interviewSessions.score, createdAt: s.interviewSessions.createdAt })
    .from(s.interviewSessions)
    .where(eq(s.interviewSessions.userId, userId))
    .orderBy(desc(s.interviewSessions.createdAt))
    .limit(limit);
}

/** The titles of our own certificates come from the test: one saved before 2026-12-26 can name a level that a bank test does not have. */
export async function certificatesFor(userId: string, id?: string) {
  const db = await getDb();
  const rows = await db
    .select({ certificate: s.certificates, test: { skill: s.assessments.skill, level: s.assessments.level, provider: s.assessments.provider } })
    .from(s.certificates)
    .leftJoin(s.assessments, eq(s.assessments.id, s.certificates.assessmentId))
    .where(and(eq(s.certificates.userId, userId), id ? eq(s.certificates.id, id) : undefined))
    .orderBy(desc(s.certificates.issuedAt));
  return rows.map(({ certificate, test }) => (test ? { ...certificate, title: certificateTitle(test) } : certificate));
}

export async function assessmentHistory(userId: string) {
  const db = await getDb();
  return db
    .select({ id: s.assessments.id, skill: s.assessments.skill, level: s.assessments.level, score: s.assessments.score, status: s.assessments.status, provider: s.assessments.provider, createdAt: s.assessments.createdAt, certificateId: s.certificates.id })
    .from(s.assessments)
    .leftJoin(s.certificates, eq(s.certificates.assessmentId, s.assessments.id))
    .where(eq(s.assessments.userId, userId))
    .orderBy(desc(s.assessments.createdAt))
    .limit(20);
}

export async function savedIdeas(userId: string) {
  const db = await getDb();
  return db.select().from(s.ideas).where(and(eq(s.ideas.userId, userId), eq(s.ideas.saved, true))).orderBy(desc(s.ideas.createdAt));
}

/** The skills on the person's latest resume, or null without one. */
export async function resumeSkills(userId: string): Promise<Set<string> | null> {
  const resume = await latestResume(userId);
  return resume && skillsIn(resume);
}

export const skillsIn = (resume: { content: string }) => new Set(extractSkills(resume.content).map((k) => k.name));

export async function dashboardStats(userId: string) {
  const db = await getDb();
  const count = (table: typeof s.certificates | typeof s.interviewSessions | typeof s.assessments) =>
    db.select({ n: sql<number>`count(*)::int` }).from(table).where(eq(table.userId, userId)).then((r) => r[0]?.n ?? 0);
  const [certs, interviews, assessmentsTaken] = await Promise.all([
    count(s.certificates),
    count(s.interviewSessions),
    count(s.assessments),
  ]);
  return { certs, interviews, assessmentsTaken };
}
