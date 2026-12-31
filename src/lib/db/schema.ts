import { sql } from "drizzle-orm";
import { bigint, boolean, check, customType, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, text, timestamp, unique, uuid, varchar, vector } from "drizzle-orm/pg-core";
import type { RedactionCounts } from "../ai/redact";
import type { CareerInsights, InterviewFeedback, ProjectIdea, QuizQuestion, ResumeAnalysis, SavedJobMatch, SavedSkillGap } from "../ai/schemas";
import type { SavedSource } from "../coach/sources";
import type { Guide, Question, Resource } from "../knowledge/schema";
import type { LOCATION_OPTIONS } from "../profile/rules";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
};

export const careerStatus = pgEnum("career_status", ["student", "professional"]);
export const interviewMode = pgEnum("interview_mode", ["behavioral", "technical", "system_design"]);

export const userRole = pgEnum("user_role", ["user", "admin"]);

const updatedAt = timestamp("updated_at", { withTimezone: true }).defaultNow().$onUpdate(() => new Date()).notNull();

/**
 * Better Auth tables. Property names are the field names Better Auth expects;
 * column names stay snake_case. `role` is set on the server from ADMIN_EMAILS and
 * can never be written by a client. Everything about the person's career lives
 * in `profiles`.
 */
export const user = pgTable("user", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  role: userRole("role").default("user").notNull(),
  /** When the person confirmed that they are 18 or older, at sign-up. Null only in accounts from before we asked. */
  ageConfirmedAt: timestamp("age_confirmed_at", { withTimezone: true }),
  ...timestamps,
  updatedAt,
});

/**
 * One row per user, filled in by onboarding. Every field is nullable because each
 * step saves as it goes; `onboardingCompletedAt` is set only when all steps are valid.
 * `onboardingStep` is the step to resume at (1-based).
 */
export const profiles = pgTable("profiles", {
  userId: uuid("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  status: careerStatus("status"),
  college: varchar("college", { length: 200 }),
  degree: varchar("degree", { length: 120 }),
  graduationYear: integer("graduation_year"),
  // `current_role` is a reserved word in Postgres.
  currentTitle: varchar("current_title", { length: 120 }),
  yearsExperience: integer("years_experience"),
  targetRoles: text("target_roles").array().default(sql`'{}'::text[]`).notNull(),
  preferredLocations: text("preferred_locations").array().default(sql`'{}'::text[]`).notNull(),
  onboardingStep: integer("onboarding_step").default(1).notNull(),
  onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
  ...timestamps,
  updatedAt,
});

export const session = pgTable(
  "session",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...timestamps,
    updatedAt,
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    /** Scrypt hash, only on the email-and-password account. */
    password: text("password"),
    ...timestamps,
    updatedAt,
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
    updatedAt,
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/** Auth rate-limit counters, in Postgres so they hold across serverless instances. */
export const rateLimit = pgTable("rate_limit", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/**
 * AI and support limits per user (src/lib/limits.ts), apart from Better Auth's own table. One row per limit and user:
 * `window_start` is the first request of the current window and `count` the requests in it.
 */
export const appRateLimit = pgTable("app_rate_limit", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});

export const resumes = pgTable(
  "resumes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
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
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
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
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    targetRole: varchar("target_role", { length: 120 }).notNull(),
    readiness: integer("readiness").notNull(),
    result: jsonb("result").$type<SavedSkillGap>().notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    ...timestamps,
  },
  (t) => [index("gaps_user_idx").on(t.userId, t.createdAt)],
);

export const jobMatches = pgTable(
  "job_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    jobTitle: varchar("job_title", { length: 200 }).notNull(),
    company: varchar("company", { length: 200 }),
    matchScore: integer("match_score").notNull(),
    result: jsonb("result").$type<SavedJobMatch>().notNull(),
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
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 120 }).notNull(),
    mode: interviewMode("mode").notNull(),
    messages: jsonb("messages").$type<ChatMessage[]>().default([]).notNull(),
    /** The planned questions from the knowledge base, in order. Empty: the interviewer thinks of its own. */
    questionIds: text("question_ids").array().default([]).notNull(),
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
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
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

/** Where a listing comes from. `demo` exists only in the local PGlite database. */
export const jobSource = pgEnum("job_source", ["jsearch", "greenhouse", "lever", "ashby", "demo"]);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: jobSource("source").notNull(),
    /** The listing's id at the source. With `source` it is what a sync updates by. */
    sourceId: text("source_id").notNull(),
    /** The same for one opening listed by several sources, see `dedupeKey()` in src/lib/jobs/dedupe.ts. */
    dedupeKey: text("dedupe_key").notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    company: varchar("company", { length: 200 }).notNull(),
    /** One of the 10 roles in `ROLES`. */
    role: varchar("role", { length: 120 }).notNull(),
    /** One of the cities we cover, or Remote. Null for anywhere else in India; `location` is the source's own text. */
    city: varchar("city", { length: 40 }).$type<(typeof LOCATION_OPTIONS)[number]>(),
    location: varchar("location", { length: 120 }).notNull(),
    type: jobType("type").notNull(),
    /** Null when the source does not say. */
    mode: workMode("mode"),
    salaryMinLpa: real("salary_min_lpa"),
    salaryMaxLpa: real("salary_max_lpa"),
    /** The source predicted the salary: always label it as an estimate. */
    salaryIsEstimate: boolean("salary_is_estimate").default(false).notNull(),
    /** Years. Null when the source does not say. */
    experienceMin: integer("experience_min"),
    skills: jsonb("skills").$type<string[]>().notNull(),
    /** The full text of the listing. */
    description: text("description").notNull(),
    /** The site that "Apply on ..." names: LinkedIn or Naukri for JSearch, the company for a job board. */
    publisher: varchar("publisher", { length: 200 }).notNull(),
    /** The original apply link. Only demo jobs have none. */
    redirectUrl: text("redirect_url"),
    postedAt: timestamp("posted_at", { withTimezone: true }).defaultNow().notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
    /** The last sync that still found the listing. */
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    isActive: boolean("is_active").default(true).notNull(),
  },
  (t) => [
    unique("jobs_source_unique").on(t.source, t.sourceId),
    index("jobs_dedupe_idx").on(t.dedupeKey),
    index("jobs_role_city_idx").on(t.role, t.city, t.postedAt),
    index("jobs_active_idx").on(t.isActive, t.postedAt),
    check("jobs_redirect_url_https", sql`${t.source} = 'demo' or (${t.redirectUrl} is not null and ${t.redirectUrl} like 'https://%')`),
  ],
);

export const jobSyncStatus = pgEnum("job_sync_status", ["running", "ok", "failed"]);

/** One row per source and sync run. Manual runs count too, so the JSearch daily cap adds up `queries` here. */
export const jobSyncRuns = pgTable(
  "job_sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: jobSource("source").notNull(),
    status: jobSyncStatus("status").default("running").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** Requests sent to the source. */
    queries: integer("queries").default(0).notNull(),
    fetched: integer("fetched").default(0).notNull(),
    inserted: integer("inserted").default(0).notNull(),
    updated: integer("updated").default(0).notNull(),
    /** Never a request URL or header: those can hold the API key. */
    error: text("error"),
  },
  (t) => [index("job_sync_runs_source_idx").on(t.source, t.startedAt)],
);

/**
 * The open listings once a week, for charts over time: closed listings are deleted, so this history cannot be rebuilt.
 * Counts are kept per source and company, because a board that we add or lose would otherwise look like a change in demand.
 */
export const marketSnapshots = pgTable(
  "market_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The Monday that the week starts on, in UTC. */
    week: date("week").notNull(),
    takenAt: timestamp("taken_at", { withTimezone: true }).defaultNow().notNull(),
    source: jobSource("source").notNull(),
    company: varchar("company", { length: 200 }).notNull(),
    role: varchar("role", { length: 120 }).notNull(),
    /** As in `jobs`: null for a place that we do not cover. */
    city: varchar("city", { length: 40 }).$type<(typeof LOCATION_OPTIONS)[number]>(),
    openings: integer("openings").notNull(),
    /** How many of the openings name each skill. */
    skills: jsonb("skills").$type<Record<string, number>>().notNull(),
  },
  (t) => [unique("market_snapshots_unique").on(t.week, t.source, t.company, t.role, t.city).nullsNotDistinct()],
);

export const applicationStatus = pgEnum("application_status", ["saved", "applied", "interviewing", "offer", "rejected"]);

/**
 * The application tracker, one row per user and job. Title, company, city and link are copied from the listing when it is
 * added, so the tracker keeps showing what the person chose when a sync changes or closes the listing.
 */
export const jobApplications = pgTable(
  "job_applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** `restrict`: a job that anyone saved or applied to can never be deleted, so a cleanup has to skip it. */
    jobId: uuid("job_id").notNull().references(() => jobs.id, { onDelete: "restrict" }),
    status: applicationStatus("status").default("saved").notNull(),
    notes: text("notes"),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    title: varchar("title", { length: 200 }).notNull(),
    company: varchar("company", { length: 200 }).notNull(),
    city: varchar("city", { length: 40 }).$type<(typeof LOCATION_OPTIONS)[number]>(),
    redirectUrl: text("redirect_url"),
    ...timestamps,
    updatedAt,
  },
  (t) => [unique("job_applications_user_job_unique").on(t.userId, t.jobId), index("job_applications_job_idx").on(t.jobId)],
);

/** The last time a person opened a listing's apply link, so that the page can ask whether they applied. */
export const jobClicks = pgTable(
  "job_clicks",
  {
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** `cascade`: unlike an application, a click does not keep a listing from being cleaned up. */
    jobId: uuid("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
    clickedAt: timestamp("clicked_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.jobId] }), index("job_clicks_job_idx").on(t.jobId)],
);

export const assessmentStatus = pgEnum("assessment_status", ["in_progress", "submitted"]);

export const assessments = pgTable(
  "assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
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
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    issuer: varchar("issuer", { length: 200 }).notNull(),
    source: certificateSource("source").notNull(),
    /** The attempt that earned it. Unique, so an attempt can never earn a second one; certificates from elsewhere have none. */
    assessmentId: uuid("assessment_id").references(() => assessments.id, { onDelete: "set null" }),
    credentialUrl: text("credential_url"),
    score: integer("score"),
    issuedAt: timestamp("issued_at", { withTimezone: true }).defaultNow().notNull(),
    ...timestamps,
  },
  (t) => [index("certificates_user_idx").on(t.userId, t.issuedAt), unique("certificates_assessment_unique").on(t.assessmentId)],
);

export const ideas = pgTable(
  "ideas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    idea: jsonb("idea").$type<ProjectIdea>().notNull(),
    saved: boolean("saved").default(false).notNull(),
    ...timestamps,
  },
  (t) => [index("ideas_user_idx").on(t.userId, t.createdAt)],
);

export const ticketStatus = pgEnum("ticket_status", ["open", "resolved"]);

export const supportTickets = pgTable("support_tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  topic: varchar("topic", { length: 60 }).notNull(),
  subject: varchar("subject", { length: 200 }).notNull(),
  message: text("message").notNull(),
  status: ticketStatus("status").default("open").notNull(),
  ...timestamps,
});

/** How an attempt ended. `invalid_output` did not fit the schema; `model_gone` means the provider no longer serves the model. */
export const llmCallStatus = pgEnum("llm_call_status", ["ok", "invalid_output", "rate_limited", "timeout", "model_gone", "error"]);

/**
 * One row per attempt at an AI request, the offline engine included. Metadata only: never add
 * a column that holds any part of a prompt or a response. Rows are kept for 90 days.
 */
export const llmCalls = pgTable(
  "llm_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** The same for every attempt at one request. */
    requestId: uuid("request_id").notNull(),
    task: varchar("task", { length: 40 }).notNull(),
    promptId: varchar("prompt_id", { length: 40 }).notNull(),
    promptVersion: integer("prompt_version").notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    /** Null for the offline engine. */
    model: varchar("model", { length: 120 }),
    /** 2 is the repair of an output that did not fit the schema. */
    attempt: integer("attempt").notNull(),
    /** Which step of a coach turn it was for, from 1. Null for everything else, which has only one. */
    step: integer("step"),
    status: llmCallStatus("status").notNull(),
    /** A short code such as `http_503` or `schema_mismatch`, never an error message: those can quote the output. */
    errorCode: varchar("error_code", { length: 60 }),
    latencyMs: integer("latency_ms").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    /** How many personal details were removed, by kind. Null for the offline engine: nothing was sent. */
    redactions: jsonb("redactions").$type<RedactionCounts>(),
    ...timestamps,
  },
  (t) => [
    index("llm_calls_user_idx").on(t.userId, t.createdAt),
    index("llm_calls_created_idx").on(t.createdAt),
    index("llm_calls_model_idx").on(t.model, t.createdAt),
  ],
);

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/** Length of the vectors of `EMBEDDING_MODEL`. Another length needs a migration. */
export const EMBEDDING_DIMENSIONS = 1024;

export const knowledgeKind = pgEnum("knowledge_kind", ["resource", "question", "guide"]);

/**
 * The knowledge base. The files in /knowledge are the original and `npm run knowledge:sync` copies them here, so
 * nothing else writes to these two tables. Ids are the permanent ones from the files.
 */
export const knowledgeItems = pgTable("knowledge_items", {
  id: varchar("id", { length: 120 }).primaryKey(),
  kind: knowledgeKind("kind").notNull(),
  title: text("title").notNull(),
  /** Only resources have one. */
  url: text("url"),
  /** The whole entry of the file. */
  data: jsonb("data").$type<Resource | Question | Guide>().notNull(),
  updatedAt,
});

/** What search finds and reports cite: a resource or a question as a whole, a role guide by section. */
export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    /** The id of the item, or of the section of a guide. */
    id: varchar("id", { length: 120 }).primaryKey(),
    itemId: varchar("item_id", { length: 120 }).notNull().references(() => knowledgeItems.id, { onDelete: "cascade" }),
    /** Titles of the roles it is for. Null: every role (resources, behavioural questions). */
    roles: text("roles").array(),
    /** Names from the taxonomy, matched as they are: full-text search cannot tell C, C++ and C# apart. */
    skills: text("skills").array().notNull(),
    title: text("title").notNull(),
    text: text("text").notNull(),
    /** Of title and text. Another hash means that the vector is out of date. */
    hash: varchar("hash", { length: 64 }).notNull(),
    search: tsvector("search").notNull().generatedAlwaysAs(sql`setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', text), 'B')`),
    /** Null until it is embedded: keyword search finds the chunk all the same. */
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),
    /** Vectors of different models cannot be compared. */
    embeddingModel: varchar("embedding_model", { length: 120 }),
  },
  (t) => [
    index("knowledge_chunks_item_idx").on(t.itemId),
    index("knowledge_chunks_search_idx").using("gin", t.search),
    index("knowledge_chunks_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
    check("knowledge_chunks_embedding_model", sql`(${t.embedding} is null) = (${t.embeddingModel} is null)`),
  ],
);

/** One vector per listing, of its title and text, made by the job sync. A closed listing keeps it, because it can open again. */
export const jobEmbeddings = pgTable("job_embeddings", {
  jobId: uuid("job_id").primaryKey().references(() => jobs.id, { onDelete: "cascade" }),
  /** Of the text that was embedded. Another hash means that the vector is out of date. */
  hash: varchar("hash", { length: 32 }).notNull(),
  embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
  embeddingModel: varchar("embedding_model", { length: 120 }).notNull(),
});

/** One vector per resume, of its redacted text, made when the person first sorts by Best match. A stored resume never changes. */
export const resumeEmbeddings = pgTable("resume_embeddings", {
  resumeId: uuid("resume_id").primaryKey().references(() => resumes.id, { onDelete: "cascade" }),
  embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
  embeddingModel: varchar("embedding_model", { length: 120 }).notNull(),
  ...timestamps,
});

/** A chat with the career coach. Deleted 180 days after the last message, see `deleteStaleConversations()`. */
export const coachConversations = pgTable(
  "coach_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** The start of the first message. */
    title: varchar("title", { length: 80 }).notNull(),
    ...timestamps,
    /** The time of the last message. */
    updatedAt,
  },
  (t) => [index("coach_conversations_user_idx").on(t.userId, t.updatedAt), index("coach_conversations_updated_idx").on(t.updatedAt)],
);

export const coachRole = pgEnum("coach_role", ["user", "assistant"]);

export const coachMessages = pgTable(
  "coach_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id").notNull().references(() => coachConversations.id, { onDelete: "cascade" }),
    role: coachRole("role").notNull(),
    /** As the person saw it. Citations are written [K1] or [J1]. */
    content: text("content").notNull(),
    /** What the citations in `content` stand for. Titles and links are looked up when it is shown. */
    sources: jsonb("sources").$type<SavedSource[]>().default([]).notNull(),
    /** Null for what the person wrote. */
    provider: varchar("provider", { length: 32 }),
    /** The one in `llm_calls`, whose rows are deleted earlier. */
    requestId: uuid("request_id"),
    ...timestamps,
  },
  (t) => [index("coach_messages_conversation_idx").on(t.conversationId, t.createdAt)],
);

export const goalStatus = pgEnum("goal_status", ["proposed", "active"]);

/** Goals that the coach suggested. One is `proposed` until the person confirms it: the coach itself can do no more than that. */
export const learningGoals = pgTable(
  "learning_goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    /** Null once the conversation is deleted. Goals that were never confirmed are deleted with it. */
    conversationId: uuid("conversation_id").references(() => coachConversations.id, { onDelete: "set null" }),
    status: goalStatus("status").default("proposed").notNull(),
    title: varchar("title", { length: 120 }).notNull(),
    why: varchar("why", { length: 300 }).notNull(),
    weeks: integer("weeks").notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("learning_goals_user_idx").on(t.userId, t.status), index("learning_goals_conversation_idx").on(t.conversationId)],
);

export type User = typeof user.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type Job = typeof jobs.$inferSelect;
