/** What a person has saved over time, for the progress page. Everything is filtered by `userId`. */
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { questionSource } from "./analysis/market";
import type { Database } from "./db";
import { assessments, interviewSessions, learningProgress, resumeAnalyses, skillGapReports } from "./db/schema";
import { trackerCounts } from "./jobs/search";

const LAST = 20;

export type Score = { at: string; score: number };
type Row = { at: Date; score: number | null };
/** Oldest first, for a chart. */
const scores = (rows: Row[]): Score[] => rows.flatMap(({ at, score }) => (score === null ? [] : [{ at: at.toISOString(), score }])).reverse();

export async function progressFor(db: Database, userId: string) {
  const [resume, gaps, interviews, tests, applications] = await Promise.all([
    db.select({ at: resumeAnalyses.createdAt, score: resumeAnalyses.overallScore }).from(resumeAnalyses).where(eq(resumeAnalyses.userId, userId)).orderBy(desc(resumeAnalyses.createdAt)).limit(LAST),
    db.select({ id: skillGapReports.id, role: skillGapReports.targetRole, at: skillGapReports.createdAt, score: skillGapReports.readiness }).from(skillGapReports).where(eq(skillGapReports.userId, userId)).orderBy(desc(skillGapReports.createdAt)).limit(LAST),
    db.select({ at: interviewSessions.createdAt, score: interviewSessions.score }).from(interviewSessions).where(and(eq(interviewSessions.userId, userId), isNotNull(interviewSessions.score))).orderBy(desc(interviewSessions.createdAt)).limit(LAST),
    db.select({ skill: assessments.skill, provider: assessments.provider, score: assessments.score }).from(assessments).where(and(eq(assessments.userId, userId), eq(assessments.status, "submitted"))),
    trackerCounts(db, userId),
  ]);
  const latest = gaps[0];
  return {
    resume: scores(resume),
    readiness: latest ? { role: latest.role, scores: scores(gaps.filter((g) => g.role === latest.role)), others: otherRoles(gaps, latest.role) } : null,
    interviews: scores(interviews),
    subjects: bestBySubject(tests),
    goals: latest ? await goalsOf(db, latest.id) : null,
    applications,
  };
}
export type Progress = Awaited<ReturnType<typeof progressFor>>;

/** The latest score for each other role that the person looked at. The rows come newest first. */
function otherRoles(gaps: { role: string; score: number }[], current: string) {
  const roles = new Map<string, number>();
  for (const { role, score } of gaps) if (role !== current && !roles.has(role)) roles.set(role, score);
  return [...roles].map(([role, score]) => ({ role, score }));
}

function bestBySubject(tests: { skill: string; provider: string; score: number | null }[]) {
  const subjects = new Map<string, { subject: string; best: number; attempts: number }>();
  for (const t of tests) {
    if (t.score === null) continue;
    const subject = questionSource(t) === "general" ? "General questions" : t.skill;
    const s = subjects.get(subject) ?? { subject, best: 0, attempts: 0 };
    subjects.set(subject, { subject, best: Math.max(s.best, t.score), attempts: s.attempts + 1 });
  }
  return [...subjects.values()].sort((a, b) => b.best - a.best || a.subject.localeCompare(b.subject));
}

/** The learning path that the person sees now is the one of their latest report. */
async function goalsOf(db: Database, reportId: string) {
  const [[report], done] = await Promise.all([
    db.select({ result: skillGapReports.result }).from(skillGapReports).where(eq(skillGapReports.id, reportId)),
    db.select({ phase: learningProgress.phase, n: count() }).from(learningProgress).where(eq(learningProgress.reportId, reportId)).groupBy(learningProgress.phase),
  ]);
  return (report?.result.roadmap ?? []).map((p, i) => ({ phase: p.title, done: done.find((d) => d.phase === i)?.n ?? 0, goals: p.goals.length }));
}
