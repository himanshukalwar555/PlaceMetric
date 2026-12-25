import { z } from "zod";

// ── What a model has to return ──────────────────────────
// Whatever a prompt asks for that code can check is a rule here, so an answer that ignores it goes back for the one
// repair. The model gets the message of the rule and nothing else, so it has to say what to do. An order needs no
// repair: code sorts. Schemas are sent to the provider without redaction: never put anything a person wrote in one.

const score = z.number().int().min(0).max(100);
const priority = z.enum(["high", "medium", "low"]);
const allDifferent = (values: unknown[]) => new Set(values).size === values.length;

export const RESUME_SECTIONS = ["Impact", "Clarity", "Structure", "Keywords", "Contact & links"] as const;
export const resumeAnalysisSchema = z.object({
  overallScore: score.describe("Holistic resume quality, 0-100"),
  atsScore: score.describe("How well applicant tracking systems will parse and rank it, 0-100"),
  headline: z.string().describe("One sentence verdict a recruiter would give"),
  summary: z.string().describe("2-3 sentence assessment"),
  sections: z
    .array(z.object({ name: z.enum(RESUME_SECTIONS), score, feedback: z.string() }))
    .length(RESUME_SECTIONS.length)
    .refine((sections) => allDifferent(sections.map((s) => s.name)), "Score each section exactly once")
    .describe(`Scores for ${RESUME_SECTIONS.join(", ")}`),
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

/** `areas` are those of the role profile that the prompt names. */
export const skillGapSchema = (areas: readonly string[]) =>
  z.object({
    targetRole: z.string(),
    readiness: score.describe("How ready the candidate is for the role today"),
    summary: z.string(),
    matchedSkills: z.array(z.object({ name: z.string(), strength: z.enum(["strong", "working", "basic"]) })),
    missingSkills: z.array(
      z.object({ name: z.string(), importance: z.enum(["critical", "important", "nice_to_have"]), reason: z.string() }),
    ),
    radar: z
      .array(z.object({ area: z.enum(areas), current: score, required: score }))
      .length(areas.length)
      .refine((radar) => allDifferent(radar.map((r) => r.area)), "Use each area exactly once")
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
      .min(3)
      .max(4),
  });
export type SkillGap = z.infer<ReturnType<typeof skillGapSchema>>;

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
  coverLetterOpener: z
    .string()
    .refine((s) => s.trim() !== "", "Must not be empty, also when the match is weak: name the company or role and one real achievement from the resume")
    .describe("A specific, non-generic first paragraph for a cover letter"),
});
export type JobMatch = z.infer<typeof jobMatchSchema>;

/** One review for each answer; answersToReview() in the prompt's file counts them. */
export const interviewFeedbackSchema = (answers: { min: number; max: number }) =>
  z.object({
    score,
    summary: z.string(),
    strengths: z.array(z.string()).max(5),
    improvements: z.array(z.string()).max(5),
    answerReviews: z
      .array(z.object({ question: z.string(), rating: z.number().int().min(1).max(5), note: z.string() }))
      .min(answers.min)
      .max(answers.max),
  });
export type InterviewFeedback = z.infer<ReturnType<typeof interviewFeedbackSchema>>;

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
/** The pages an action may link to. The career page links to whatever the model wrote, so nothing else is valid. */
export const actionPages = ["/resume", "/skills", "/learning", "/interview", "/jobs", "/assessments", "/ideas"] as const;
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
    .length(3)
    .overwrite((paths) => [...paths].sort((a, b) => b.fit - a.fit)),
  trendingSkills: z.array(z.object({ name: z.string(), momentum: z.enum(["rising", "steady", "cooling"]), haveIt: z.boolean() })).max(8),
  actions: z.array(z.object({ title: z.string(), detail: z.string(), href: z.enum(actionPages) })).max(4),
});
export type CareerInsights = z.infer<typeof careerInsightsSchema>;

// ── Assessments ─────────────────────────────────────────
export const quizQuestionSchema = z.object({
  question: z.string(),
  options: z
    .array(z.string())
    .length(4)
    .refine((options) => allDifferent(options.map((o) => o.trim())), "The 4 options must all be different"),
  answer: z.number().int().min(0).max(3).describe("Index of the correct option"),
  explanation: z.string(),
});
export type QuizQuestion = z.infer<typeof quizQuestionSchema>;

export const QUIZ_QUESTIONS = 8;
/** One more, and always choosing that position would pass the test (PASS_MARK). */
const MOST_AT_ONE_POSITION = 5;
function positionsVary(questions: QuizQuestion[]) {
  const times = [0, 1, 2, 3].map((position) => questions.filter((q) => q.answer === position).length);
  return times.filter(Boolean).length >= 3 && Math.max(...times) <= MOST_AT_ONE_POSITION;
}
// Check the answer keys before changing either text about positions. Asked up front for "two at each index", a model
// wrote the index it was asked for instead of the one the correct option had, and 1 key in 8 was wrong.
export const quizSchema = z.object({
  questions: z
    .array(quizQuestionSchema)
    .length(QUIZ_QUESTIONS)
    .refine(
      positionsVary,
      "The correct options are not spread over the positions. Keep every question, option and explanation word for word and change only the order of the options, so that the correct one is at index 0 in two questions, at index 1 in two, at index 2 in two and at index 3 in two, in no regular order. Then set each `answer` to the index where the correct option now is",
    )
    .describe(`Across the questions, the correct option is at 3 or more different positions, and at the same one at most ${MOST_AT_ONE_POSITION} times`),
});

export const assessmentLevels = ["beginner", "intermediate", "advanced"] as const;
export const assessmentStartRequest = z.object({
  skill: z.string().trim().min(1, "Pick a skill to be assessed on").max(120),
  level: z.enum(assessmentLevels),
});
export const assessmentSubmitRequest = z.object({
  answers: z.array(z.number().int().min(-1).max(3)).min(1).max(10),
});

// ── Ideas Lab ───────────────────────────────────────────
const difficulties = ["beginner", "intermediate", "advanced"] as const;
type Difficulty = (typeof difficulties)[number];
/** `difficulty` is the one asked for. */
export const ideasSchema = (difficulty: Difficulty) =>
  z.object({
    ideas: z
      .array(
        z.object({
          title: z.string(),
          pitch: z.string().describe("One sentence: who it's for and what it does"),
          difficulty: z.enum([difficulty]),
          weeks: z.number().int().min(1).max(12),
          stack: z.array(z.string()).max(6),
          features: z.array(z.string()).min(3).max(6),
          skillsProven: z.array(z.string()).max(5),
          resumeBullet: z
            .string()
            .refine((s) => /\[[^\]]+\]/.test(s), "The project is not built yet, so write its metrics as placeholders such as [X%] or [N]")
            .describe("How this project would read as a resume bullet once built"),
        }),
      )
      .length(3),
  });
export type ProjectIdea = z.infer<ReturnType<typeof ideasSchema>>["ideas"][number];
export const ideasRequest = z.object({
  interest: z.string().trim().max(200).default(""),
  difficulty: z.enum(difficulties),
});

// ── Account ─────────────────────────────────────────────
/** The account name. Profile fields are validated by src/lib/profile/rules.ts. */
export const accountNameRequest = z.object({
  name: z.string({ error: "Enter your name" }).trim().min(2, "Enter your name").max(120, "Name must be 120 characters or fewer"),
});

export const certificateRequest = z.object({
  title: z.string().trim().min(2, "Enter the certificate name").max(200),
  issuer: z.string().trim().min(2, "Enter who issued it").max(200),
  credentialUrl: z.url("Enter a full URL, starting with https://").optional().or(z.literal("")),
  issuedAt: z.iso.date("Pick the date it was issued"),
});

export const supportRequest = z.object({
  topic: z.enum(["account", "ai_results", "bug", "other"]),
  subject: z.string().trim().min(4, "Add a short subject").max(200),
  message: z.string().trim().min(20, "Describe the issue in a few sentences").max(4000),
});
