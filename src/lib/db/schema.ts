import { boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import type { CareerInsights, InterviewFeedback, JobMatch, ProjectIdea, QuizQuestion, ResumeAnalysis, SkillGap } from "../ai/schemas";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
};

export const experienceLevel = pgEnum("experience_level", ["student", "entry", "mid", "senior", "lead"]);
export const interviewMode = pgEnum("interview_mode", ["behavioral", "technical", "system_design"]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  targetRole: varchar("target_role", { length: 120 }),
  experience: experienceLevel("experience").default("entry").notNull(),
  college: varchar("college", { length: 200 }),
  branch: varchar("branch", { length: 120 }),
  cgpa: real("cgpa"),
  graduationYear: integer("graduation_year"),
  ...timestamps,
});

export const resumes = pgTable(
  "resumes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    fileName: varchar("file_name", { length: 255 }),
    content: text("content").notNull(),
    ...timestamps,
  },
  (t) => [index("resumes_user_idx").on(t.userId, t.createdAt)],
);

export const resumeAnalyses = pgTable(
  "resume_analyses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    resumeId: uuid("resume_id").notNull().references(() => resumes.id, { onDelete: "cascade" }),
    overallScore: integer("overall_score").notNull(),
    result: jsonb("result").$type<ResumeAnalysis>().notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    ...timestamps,
  },
  (t) => [index("analyses_user_idx").on(t.userId, t.createdAt)],
);

export const skillGapReports = pgTable(
  "skill_gap_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    targetRole: varchar("target_role", { length: 120 }).notNull(),
    readiness: integer("readiness").notNull(),
    result: jsonb("result").$type<SkillGap>().notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    ...timestamps,
  },
  (t) => [index("gaps_user_idx").on(t.userId, t.createdAt)],
);

export const jobMatches = pgTable(
  "job_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    jobTitle: varchar("job_title", { length: 200 }).notNull(),
    company: varchar("company", { length: 200 }),
    matchScore: integer("match_score").notNull(),
    result: jsonb("result").$type<JobMatch>().notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    ...timestamps,
  },
  (t) => [index("matches_user_idx").on(t.userId, t.createdAt)],
);

export type ChatMessage = { role: "user" | "assistant"; content: string };

export const interviewSessions = pgTable(
  "interview_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 120 }).notNull(),
    mode: interviewMode("mode").notNull(),
    messages: jsonb("messages").$type<ChatMessage[]>().default([]).notNull(),
    feedback: jsonb("feedback").$type<InterviewFeedback>(),
    score: integer("score"),
    ...timestamps,
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("interviews_user_idx").on(t.userId, t.createdAt)],
);

export const careerInsights = pgTable(
  "career_insights",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    result: jsonb("result").$type<CareerInsights>().notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    ...timestamps,
  },
  (t) => [index("insights_user_idx").on(t.userId, t.createdAt)],
);

/** Completed learning-path goals, keyed by report + phase + goal index. */
export const learningProgress = pgTable(
  "learning_progress",
  {
    reportId: uuid("report_id").notNull().references(() => skillGapReports.id, { onDelete: "cascade" }),
    phase: integer("phase").notNull(),
    goal: integer("goal").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.reportId, t.phase, t.goal] })],
);

export const jobType = pgEnum("job_type", ["full_time", "internship", "contract"]);
export const workMode = pgEnum("work_mode", ["onsite", "hybrid", "remote"]);

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: varchar("title", { length: 200 }).notNull(),
  company: varchar("company", { length: 200 }).notNull(),
  location: varchar("location", { length: 120 }).notNull(),
  type: jobType("type").notNull(),
  mode: workMode("mode").notNull(),
  salaryMinLpa: real("salary_min_lpa"),
  salaryMaxLpa: real("salary_max_lpa"),
  experienceMin: integer("experience_min").default(0).notNull(),
  skills: jsonb("skills").$type<string[]>().notNull(),
  description: text("description").notNull(),
  applyUrl: text("apply_url"),
  postedAt: timestamp("posted_at", { withTimezone: true }).defaultNow().notNull(),
});

export const savedJobs = pgTable(
  "saved_jobs",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    jobId: uuid("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.jobId] })],
);

export const placementDrives = pgTable("placement_drives", {
  id: uuid("id").primaryKey().defaultRandom(),
  company: varchar("company", { length: 200 }).notNull(),
  role: varchar("role", { length: 200 }).notNull(),
  ctcLpa: real("ctc_lpa").notNull(),
  location: varchar("location", { length: 120 }).notNull(),
  driveDate: timestamp("drive_date", { withTimezone: true }).notNull(),
  registrationDeadline: timestamp("registration_deadline", { withTimezone: true }).notNull(),
  minCgpa: real("min_cgpa").notNull(),
  eligibleBranches: jsonb("eligible_branches").$type<string[]>().notNull(),
  graduationYears: jsonb("graduation_years").$type<number[]>().notNull(),
  rounds: jsonb("rounds").$type<string[]>().notNull(),
  skills: jsonb("skills").$type<string[]>().notNull(),
  description: text("description").notNull(),
});

export const driveRegistrations = pgTable(
  "drive_registrations",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    driveId: uuid("drive_id").notNull().references(() => placementDrives.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.userId, t.driveId] })],
);

export const assessmentStatus = pgEnum("assessment_status", ["in_progress", "submitted"]);

export const assessments = pgTable(
  "assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    skill: varchar("skill", { length: 120 }).notNull(),
    level: varchar("level", { length: 20 }).notNull(),
    /** Includes correct answers — never sent to the client before submission. */
    questions: jsonb("questions").$type<QuizQuestion[]>().notNull(),
    answers: jsonb("answers").$type<number[]>(),
    score: integer("score"),
    status: assessmentStatus("status").default("in_progress").notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    ...timestamps,
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
  },
  (t) => [index("assessments_user_idx").on(t.userId, t.createdAt)],
);

export const certificateSource = pgEnum("certificate_source", ["assessment", "external"]);

export const certificates = pgTable(
  "certificates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    issuer: varchar("issuer", { length: 200 }).notNull(),
    source: certificateSource("source").notNull(),
    assessmentId: uuid("assessment_id").references(() => assessments.id, { onDelete: "set null" }),
    credentialUrl: text("credential_url"),
    score: integer("score"),
    issuedAt: timestamp("issued_at", { withTimezone: true }).defaultNow().notNull(),
    ...timestamps,
  },
  (t) => [index("certificates_user_idx").on(t.userId, t.issuedAt)],
);

export const ideas = pgTable(
  "ideas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    idea: jsonb("idea").$type<ProjectIdea>().notNull(),
    saved: boolean("saved").default(false).notNull(),
    ...timestamps,
  },
  (t) => [index("ideas_user_idx").on(t.userId, t.createdAt)],
);

export const ticketStatus = pgEnum("ticket_status", ["open", "resolved"]);

export const supportTickets = pgTable("support_tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  topic: varchar("topic", { length: 60 }).notNull(),
  subject: varchar("subject", { length: 200 }).notNull(),
  message: text("message").notNull(),
  status: ticketStatus("status").default("open").notNull(),
  ...timestamps,
});

export type User = typeof users.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type PlacementDrive = typeof placementDrives.$inferSelect;
