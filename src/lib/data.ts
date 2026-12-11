import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import { extractSkills } from "./analysis/taxonomy";
import type { User } from "./db/schema";
import { checkEligibility } from "./analysis/eligibility";

export { checkEligibility };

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

export async function certificatesFor(userId: string) {
  const db = await getDb();
  return db.select().from(s.certificates).where(eq(s.certificates.userId, userId)).orderBy(desc(s.certificates.issuedAt));
}

export async function assessmentHistory(userId: string) {
  const db = await getDb();
  return db
    .select({ id: s.assessments.id, skill: s.assessments.skill, level: s.assessments.level, score: s.assessments.score, status: s.assessments.status, createdAt: s.assessments.createdAt })
    .from(s.assessments)
    .where(eq(s.assessments.userId, userId))
    .orderBy(desc(s.assessments.createdAt))
    .limit(20);
}

export async function savedIdeas(userId: string) {
  const db = await getDb();
  return db.select().from(s.ideas).where(and(eq(s.ideas.userId, userId), eq(s.ideas.saved, true))).orderBy(desc(s.ideas.createdAt));
}

/** Jobs ranked by overlap between the listing's skills and the user's resume skills. */
export async function recommendedJobs(userId: string) {
  const db = await getDb();
  const [resume, all, saved] = await Promise.all([
    latestResume(userId),
    db.select().from(s.jobs).orderBy(desc(s.jobs.postedAt)),
    db.select({ jobId: s.savedJobs.jobId }).from(s.savedJobs).where(eq(s.savedJobs.userId, userId)),
  ]);
  const have = new Set(resume ? extractSkills(resume.content).map((k) => k.name) : []);
  const savedIds = new Set(saved.map((x) => x.jobId));
  return all
    .map((job) => {
      const matched = job.skills.filter((k) => have.has(k));
      return { job, matched, missing: job.skills.filter((k) => !have.has(k)), fit: Math.round((matched.length / job.skills.length) * 100), saved: savedIds.has(job.id) };
    })
    .sort((a, b) => b.fit - a.fit || +b.job.postedAt - +a.job.postedAt);
}

export async function drivesFor(user: User) {
  const db = await getDb();
  const [drives, regs] = await Promise.all([
    db.select().from(s.placementDrives).orderBy(s.placementDrives.driveDate),
    db.select({ driveId: s.driveRegistrations.driveId }).from(s.driveRegistrations).where(eq(s.driveRegistrations.userId, user.id)),
  ]);
  const registered = new Set(regs.map((r) => r.driveId));
  const now = Date.now();
  return drives.map((d) => ({
    drive: d,
    registered: registered.has(d.id),
    closed: +d.registrationDeadline < now,
    past: +d.driveDate < now,
    eligibility: checkEligibility(user, d),
  }));
}

export async function dashboardStats(userId: string) {
  const db = await getDb();
  const count = (table: typeof s.certificates | typeof s.interviewSessions | typeof s.driveRegistrations | typeof s.assessments) =>
    db.select({ n: sql<number>`count(*)::int` }).from(table).where(eq(table.userId, userId)).then((r) => r[0]?.n ?? 0);
  const [certs, interviews, drives, assessmentsTaken] = await Promise.all([
    count(s.certificates),
    count(s.interviewSessions),
    count(s.driveRegistrations),
    count(s.assessments),
  ]);
  return { certs, interviews, drives, assessmentsTaken };
}
