import { z } from "zod";

const score = z.number().int().min(0).max(100);
const priority = z.enum(["high", "medium", "low"]);

export const resumeAnalysisSchema = z.object({
  overallScore: score.describe("Holistic resume quality, 0-100"),
  atsScore: score.describe("How well applicant tracking systems will parse and rank it, 0-100"),
  headline: z.string().describe("One sentence verdict a recruiter would give"),
  summary: z.string().describe("2-3 sentence assessment"),
  sections: z
    .array(z.object({ name: z.string(), score, feedback: z.string() }))
    .describe("Scores for Impact, Clarity, Structure, Keywords, Contact & links"),
  strengths: z.array(z.string()).max(6),
  improvements: z
    .array(z.object({ issue: z.string(), suggestion: z.string(), priority }))
    .max(8),
  extractedSkills: z.array(z.object({ name: z.string(), category: z.string() })),
  bulletRewrites: z
    .array(z.object({ original: z.string(), improved: z.string(), why: z.string() }))
    .max(4)
    .describe("Rewrite weak bullets from the resume using action verb + task + measurable result"),
  suggestedRoles: z.array(z.object({ title: z.string(), fit: score })).max(4),
});
export type ResumeAnalysis = z.infer<typeof resumeAnalysisSchema>;

export const skillGapSchema = z.object({
  targetRole: z.string(),
  readiness: score.describe("How ready the candidate is for the role today"),
  summary: z.string(),
  matchedSkills: z.array(z.object({ name: z.string(), strength: z.enum(["strong", "working", "basic"]) })),
  missingSkills: z.array(
    z.object({ name: z.string(), importance: z.enum(["critical", "important", "nice_to_have"]), reason: z.string() }),
  ),
  radar: z
    .array(z.object({ area: z.string(), current: score, required: score }))
    .min(3)
    .max(8)
    .describe("Competency areas for the role"),
  roadmap: z
    .array(
      z.object({
        title: z.string(),
        weeks: z.number().int().min(1).max(16),
        goals: z.array(z.string()).max(5),
        project: z.string().describe("A portfolio project that proves this phase"),
        resources: z.array(z.object({ title: z.string(), kind: z.enum(["course", "docs", "book", "practice", "video"]) })).max(4),
      }),
    )
    .min(2)
    .max(5),
});
export type SkillGap = z.infer<typeof skillGapSchema>;

export const jobMatchSchema = z.object({
  jobTitle: z.string(),
  company: z.string().nullable(),
  matchScore: score,
  verdict: z.enum(["strong_match", "good_match", "stretch", "poor_match"]),
  summary: z.string(),
  matchedKeywords: z.array(z.string()),
  missingKeywords: z.array(z.string()),
  strengths: z.array(z.string()).max(5),
  gaps: z.array(z.string()).max(5),
  tailoringTips: z.array(z.string()).max(6),
  coverLetterOpener: z.string().describe("A specific, non-generic first paragraph for a cover letter"),
});
export type JobMatch = z.infer<typeof jobMatchSchema>;

export const interviewFeedbackSchema = z.object({
  score,
  summary: z.string(),
  strengths: z.array(z.string()).max(5),
  improvements: z.array(z.string()).max(5),
  answerReviews: z
    .array(z.object({ question: z.string(), rating: z.number().int().min(1).max(5), note: z.string() }))
    .max(8),
});
export type InterviewFeedback = z.infer<typeof interviewFeedbackSchema>;

// ── Request bodies ──────────────────────────────────────
export const skillGapRequest = z.object({
  targetRole: z.string().trim().min(2, "Enter the role you're aiming for").max(120),
});

export const jobMatchRequest = z.object({
  jobDescription: z.string().trim().min(80, "Paste the full job description (at least a few sentences)").max(20_000),
});

export const interviewModes = ["behavioral", "technical", "system_design"] as const;
export type InterviewMode = (typeof interviewModes)[number];

export const interviewStartRequest = z.object({
  role: z.string().trim().min(2, "Enter a role to practice for").max(120),
  mode: z.enum(interviewModes),
});

export const interviewReplyRequest = z.object({
  answer: z.string().trim().min(1, "Write an answer before sending").max(6_000),
});

// ── Career Intelligence ─────────────────────────────────
export const careerInsightsSchema = z.object({
  summary: z.string().describe("2-3 sentences on where this person stands in the market"),
  marketPosition: score.describe("How competitive the profile is for its best-fit paths"),
  paths: z
    .array(
      z.object({
        title: z.string(),
        fit: score,
        demand: z.enum(["very_high", "high", "moderate", "low"]),
        salaryRangeLpa: z.object({ entry: z.number(), mid: z.number(), senior: z.number() }).describe("Indicative India CTC in lakhs per annum"),
        growthOutlook: z.string(),
        why: z.string().describe("Why this path fits the person specifically"),
        nextSkills: z.array(z.string()).max(4),
      }),
    )
    .min(2)
    .max(4),
  trendingSkills: z.array(z.object({ name: z.string(), momentum: z.enum(["rising", "steady", "cooling"]), haveIt: z.boolean() })).max(8),
  actions: z.array(z.object({ title: z.string(), detail: z.string(), href: z.string().describe("One of /resume /skills /learning /interview /jobs /assessments /ideas") })).max(4),
});
export type CareerInsights = z.infer<typeof careerInsightsSchema>;

// ── Assessments ─────────────────────────────────────────
export const quizQuestionSchema = z.object({
  question: z.string(),
  options: z.array(z.string()).length(4),
  answer: z.number().int().min(0).max(3).describe("Index of the correct option"),
  explanation: z.string(),
});
export type QuizQuestion = z.infer<typeof quizQuestionSchema>;
export const quizSchema = z.object({ questions: z.array(quizQuestionSchema).min(5).max(10) });

export const assessmentLevels = ["beginner", "intermediate", "advanced"] as const;
export const assessmentStartRequest = z.object({
  skill: z.string().trim().min(1, "Pick a skill to be assessed on").max(120),
  level: z.enum(assessmentLevels),
});
export const assessmentSubmitRequest = z.object({
  answers: z.array(z.number().int().min(-1).max(3)).min(1).max(10),
});

// ── Ideas Lab ───────────────────────────────────────────
export const projectIdeaSchema = z.object({
  title: z.string(),
  pitch: z.string().describe("One sentence: who it's for and what it does"),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]),
  weeks: z.number().int().min(1).max(12),
  stack: z.array(z.string()).max(6),
  features: z.array(z.string()).min(3).max(6),
  skillsProven: z.array(z.string()).max(5),
  resumeBullet: z.string().describe("How this project would read as a resume bullet once built"),
});
export type ProjectIdea = z.infer<typeof projectIdeaSchema>;
export const ideasSchema = z.object({ ideas: z.array(projectIdeaSchema).min(3).max(3) });
export const ideasRequest = z.object({
  interest: z.string().trim().max(200).default(""),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]),
});

// ── Account ─────────────────────────────────────────────
export { branches } from "../constants";
import { branches } from "../constants";

export const profileRequest = z.object({
  name: z.string().trim().min(2, "Enter your name").max(120),
  targetRole: z.string().trim().max(120).optional().or(z.literal("")),
  experience: z.enum(["student", "entry", "mid", "senior", "lead"]),
  college: z.string().trim().max(200).optional().or(z.literal("")),
  branch: z.enum(branches).optional().or(z.literal("")),
  cgpa: z.coerce.number().min(0).max(10).optional().or(z.literal("")),
  graduationYear: z.coerce.number().int().min(1990).max(2040).optional().or(z.literal("")),
});

export const passwordRequest = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  newPassword: z.string().min(8, "Use at least 8 characters").max(128),
});

export const certificateRequest = z.object({
  title: z.string().trim().min(2, "Enter the certificate name").max(200),
  issuer: z.string().trim().min(2, "Enter who issued it").max(200),
  credentialUrl: z.url("Enter a full URL, starting with https://").optional().or(z.literal("")),
  issuedAt: z.iso.date("Pick the date it was issued"),
});

export const supportRequest = z.object({
  topic: z.enum(["account", "ai_results", "placement", "bug", "other"]),
  subject: z.string().trim().min(4, "Add a short subject").max(200),
  message: z.string().trim().min(20, "Describe the issue in a few sentences").max(4000),
});
