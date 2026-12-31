import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PROMPTS } from "@/lib/ai/prompts";
import { redact, type RedactedPrompt } from "@/lib/ai/redact";
import type * as schema from "@/lib/db/schema";

type Key = keyof typeof PROMPTS;
type Inputs = { [K in Key]: Parameters<(typeof PROMPTS)[K]["build"]>[0] };

// Complete rows, as the routes could load them from the database.
const user: schema.User = {
  id: "5b1f8f3e-2c4d-4e7a-9b61-3f0c2a9d7e14",
  email: "priya.sharma@example.com",
  name: "Priya Sharma",
  emailVerified: true, ageConfirmedAt: new Date("2026-12-27T00:00:00Z"),
  image: "https://lh3.googleusercontent.com/a/private-photo-id",
  role: "admin",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
};

const account: typeof schema.account.$inferSelect = {
  id: "c0a8f1d2-7b3e-4f60-8a19-5d2e6b7c8f90",
  userId: user.id,
  accountId: user.id,
  providerId: "credential",
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
  scope: null,
  password: "3f1c9a7be2:scrypt-password-hash",
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
};

const profile: schema.Profile = {
  userId: user.id,
  status: "student",
  college: "VIT Vellore",
  degree: "B.Tech Computer Science",
  graduationYear: 2026,
  currentTitle: null,
  yearsExperience: null,
  targetRoles: ["Backend Engineer", "DevOps Engineer"],
  preferredLocations: ["Pune", "Remote"],
  onboardingStep: 3,
  onboardingCompletedAt: new Date("2026-01-03T00:00:00Z"),
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-02T00:00:00Z"),
};

const resumeText = "Backend developer who built REST APIs in Java.";
const history: schema.ChatMessage[] = [
  { role: "assistant", content: "Next question: what does an index do?" },
  { role: "user", content: "It speeds up reads and slows down writes." },
];

const resources = [{ title: "Kafka documentation", kind: "docs" as const, level: "intermediate" as const, skills: ["Kafka"] }];

/** Input with no personal details, for every prompt: one without an entry here fails the typecheck. */
const INPUTS: Inputs = {
  resumeAnalysis: {
    resumeText,
    signals: {
      wordCount: 120, bullets: ["Built REST APIs in Java"], quantifiedRatio: 0.5, actionVerbRatio: 1, weakPhrases: ["worked on"], sections: { summary: true, skills: false },
      hasEmail: true, hasPhone: true, hasLinkedIn: true, hasPortfolio: false, firstPersonCount: 0, skills: [{ name: "Java", category: "Languages" }],
    },
    scores: { impact: 70, clarity: 80, structure: 60, keywords: 50, contact: 85, ats: 65, overall: 68 },
  },
  skillGap: {
    resumeText,
    targetRole: "Backend Engineer",
    role: { title: "Backend Engineer", aliases: ["sde"], critical: ["Java"], important: ["Docker"], niceToHave: ["Kafka"], areas: [{ area: "APIs", skills: ["REST APIs"] }] },
    readiness: 40,
    resources,
  },
  jobMatch: { resumeText, jobDescription: "Acme needs a backend engineer with Java and Kafka.", resources },
  careerInsights: { resumeText, profile },
  quiz: { skill: "Java", level: "beginner" },
  ideas: { resumeText, interest: "public transport", difficulty: "intermediate" },
  interviewTurn: { role: "Backend Engineer", mode: "technical", history, notes: { question: "What does an index do?", strong: ["Names the cost of writes"], mistakes: ["Indexes every column"] }, next: { kind: "follow_up", text: "When would you leave an index out?" } },
  interviewFeedback: { role: "Backend Engineer", mode: "behavioral", history, notes: [{ question: "What does an index do?", strong: ["Names the cost of writes"] }] },
  coach: { history, message: "How do I prepare for a Java interview?" },
  jobScreen: { listings: ["Backend Engineer at Acme, Pune. You know Java and Kafka."] },
};

/** What a person might type into any field. Only the last sentence may reach a model, without the name. */
const DETAILS = `Priya Sharma
Flat No. 302, Sai Residency, 5th Cross, HSR Layout, Bengaluru - 560102
priya.sharma@example.com | +91 98765 43210 | linkedin.com/in/priya-sharma-1a2b | github.com/psdev | leetcode.com/priya_sharma
Date of Birth: 12/03/2004 | Father's Name: Ramesh Kumar | Aadhaar: 2345 6789 0123 | PAN: ABCPV1234K | psdev.in
I'm Priya and I deployed with Spring Boot.`;
const SECRETS = [
  "priya", "sharma", "flat no", "302", "sai residency", "hsr layout", "560102", "example.com", "98765", "43210", "linkedin.com", "github.com", "psdev", "leetcode.com",
  "12/03", "ramesh", "2345", "abcpv",
  user.id, user.image!, account.id, account.password!, profile.college!, profile.degree!,
];

/** Adds DETAILS to every string of an input, so no field a prompt uses, now or later, can skip redaction. */
function withDetails<T>(value: T): T {
  if (typeof value === "string") return `${value}\n${DETAILS}` as T;
  if (Array.isArray(value)) return value.map(withDetails) as T;
  if (value && typeof value === "object" && !(value instanceof Date)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withDetails(v)])) as T;
  return value;
}

/** Hashes of the text sent for INPUTS. After changing a prompt, raise its version and add a line; the failure message gives the hash. */
const RECORDED: Record<string, string> = {
  "resume-analysis@1": "f7c395c681a1edc2",
  "skill-gap@1": "8e1c32a8b0905db6",
  "job-match@1": "63a8c0c9ff092454",
  "career-insights@1": "845ed2d85fc15dce",
  "quiz@1": "84542382bbce614c",
  "ideas@1": "c59b9f10ff570012",
  "interview-turn@1": "e261236f6b4d950c",
  "interview-feedback@1": "52a2cc43c6d0e8ca",
  // Version 2: the note on placeholders names the new kinds. Without personal details the text is that of version 1.
  "resume-analysis@2": "f7c395c681a1edc2",
  "skill-gap@2": "8e1c32a8b0905db6",
  "job-match@2": "63a8c0c9ff092454",
  "career-insights@2": "845ed2d85fc15dce",
  "quiz@2": "84542382bbce614c",
  "ideas@2": "c59b9f10ff570012",
  "interview-turn@2": "e261236f6b4d950c",
  "interview-feedback@2": "52a2cc43c6d0e8ca",
  // Version 3: the schema of the output has more rules, and NIM is shown the schema. The text is that of version 2.
  "resume-analysis@3": "f7c395c681a1edc2",
  "skill-gap@3": "8e1c32a8b0905db6",
  "job-match@3": "63a8c0c9ff092454",
  "career-insights@3": "845ed2d85fc15dce",
  "quiz@3": "84542382bbce614c",
  "ideas@3": "c59b9f10ff570012",
  "interview-feedback@3": "52a2cc43c6d0e8ca",
  // The model names the correct option, and the server puts the options in order.
  "quiz@4": "a42d87418bb6d392",
  // The limits of the lists, and a sample bullet with placeholders.
  "ideas@4": "766b94f91a70872e",
  // No salary figures: they had no source.
  "career-insights@4": "f773473ffab08680",
  // No pay figures in any prompt; career insights also has no view of demand and trends.
  "resume-analysis@4": "23b7207390155b63",
  "skill-gap@4": "91c7555e473cbb94",
  "job-match@4": "b2a45f9f4d968ec7",
  "career-insights@5": "edee75ae0a79087c",
  "quiz@5": "f44bc87627037340",
  "ideas@5": "9a7c4e223ea3f35b",
  "interview-turn@3": "c63797e4bfe94dad",
  "interview-feedback@4": "7a68c5cf68ed3c65",
  // Resources and interview questions come from the knowledge base.
  "skill-gap@5": "d65414254336ba12",
  "job-match@5": "181be89b7549b1a8",
  "interview-turn@4": "6f17501f74cc319a",
  "interview-feedback@5": "feb5263c1a714d79",
  // Whatever a person wrote is marked line by line between tags that it cannot close, and the model names what in it reads like an order.
  "resume-analysis@5": "caf6b0edec4f11f6",
  "skill-gap@6": "e9ad17e9e158d5bf",
  "job-match@6": "24da107104785374",
  "career-insights@6": "cfd495700ff1c84c",
  "quiz@6": "de2c89fa75d409ee",
  "ideas@6": "f515a7b09b550112",
  "interview-turn@5": "6d8e1c2c7f490309",
  "interview-feedback@6": "59b352592e0c7057",
  // The length of the options must not give the right one away.
  "quiz@7": "477ffaa48b77b844",
  "coach@1": "8e2c4861597ca76e",
  "job-screen@1": "a695d5b2ff8d06a8",
};
const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

describe.each(Object.keys(PROMPTS) as Key[])("%s prompt", (key) => {
  const build = (input: Inputs[Key]) => redact<Inputs[Key]>(PROMPTS[key], input, user);

  it("sends no personal details from the account, the profile or what the person wrote", () => {
    // The rows are spread into the input as a careless caller might do: a prompt must name the fields it uses.
    const { system, messages } = build({ ...user, ...account, ...profile, ...withDetails(INPUTS[key]) });
    const sent = [system, ...messages.map((m) => m.content)].join("\n").toLowerCase();
    expect(SECRETS.filter((s) => sent.includes(s.toLowerCase())), sent).toEqual([]);
    expect(sent).toContain("deployed with spring boot");
  });

  it("is sent exactly as written when there is nothing to remove", () => {
    const { system, messages, redactions } = build(INPUTS[key]);
    const prompt: { build(input: Inputs[Key]): unknown } = PROMPTS[key];
    expect({ system, messages }).toEqual(prompt.build(INPUTS[key]));
    expect(Object.values(redactions).every((n) => n === 0)).toBe(true);
  });

  it("asks for no salaries, and names none", () => {
    const { system, messages } = build(INPUTS[key]);
    expect(system).toContain("Never state a salary, pay or CTC figure");
    expect([system, ...messages.map((m) => m.content)].join("\n")).not.toMatch(/₹|LPA|lakh/i);
  });

  it("has a new version when its text changes", () => {
    const { id, version, system, messages } = build(INPUTS[key]);
    const sent = hash(JSON.stringify([system, messages]));
    expect(RECORDED[`${id}@${version}`], `The text of ${id}@${version} is not the recorded one. If you changed it, raise the version, then record "${id}@<version>": "${sent}".`).toBe(sent);
  });
});

it("records the interviewer's other instructions, which depend on what comes next", () => {
  const steps = [{ kind: "question" as const, text: "Why?" }, { kind: "end" as const }, null].map((next) => PROMPTS.interviewTurn.build({ role: "Backend Engineer", mode: "technical", history, notes: null, next }).system);
  expect(hash(JSON.stringify(steps)), "Raise the version of interview-turn, then record the new hash.").toBe("e9cda3a2dc41ff7e");
});

it("records the note on placeholders, which goes with every prompt", () => {
  const { system } = redact(PROMPTS.quiz, { skill: "Priya Sharma", level: "beginner" }, user);
  const note = system.replace(PROMPTS.quiz.build(INPUTS.quiz).system, "");
  expect(hash(note), "The note in redact/index.ts changed, so the text of every prompt did: raise all their versions, then record the new hash.").toBe("eb8b0fc942a0184f");
});

it("lets only redact() make a prompt that a provider accepts", () => {
  const { id, version, system, systemWithNote, messages, material, redactions, restore, restoreStream, redactMore, toolResult } = redact(PROMPTS.quiz, INPUTS.quiz, user);
  const lookalike = { id, version, system, systemWithNote, messages, material, redactions, restore, restoreStream, redactMore, toolResult };
  // @ts-expect-error Only the brand is missing, and nothing outside the redact module can add it.
  const prompt: RedactedPrompt = lookalike;
  expect(Object.getOwnPropertySymbols(prompt)).toEqual([]);
});

// Tested without redaction, which would hide some of what a careless prompt lets through.
describe("career insights profile", () => {
  const build = (p: schema.Profile | null) => PROMPTS.careerInsights.build({ resumeText, profile: p }).messages[0]!.content;
  const profileLine = (prompt: string) => JSON.parse(/^Profile: (.*)$/m.exec(prompt)?.[1] ?? "null");
  // A caller that mistakenly spreads the user row into the profile must still leak nothing.
  const prompt = build({ ...user, ...profile } as schema.Profile);

  it("never contains the user's email, name, id, photo or role", () => {
    for (const value of [user.email, user.name, user.id, user.image!, "admin"]) expect(prompt).not.toContain(value);
  });

  it("never contains college, degree or locations", () => {
    for (const value of ["VIT Vellore", "B.Tech", "Pune", "Remote"]) expect(prompt).not.toContain(value);
  });

  it("includes only the allowed profile fields", () => {
    expect(profileLine(prompt)).toEqual({ status: "student", yearsExperience: null, graduationYear: 2026, targetRoles: ["Backend Engineer", "DevOps Engineer"] });
  });

  it("drops a stale graduation year for a professional", () => {
    const p = build({ ...profile, status: "professional", yearsExperience: 4 });
    expect(profileLine(p)).toEqual({ status: "professional", yearsExperience: 4, graduationYear: null, targetRoles: ["Backend Engineer", "DevOps Engineer"] });
  });

  it("works with no profile", () => {
    expect(profileLine(build(null))).toEqual({ status: null, yearsExperience: null, graduationYear: null, targetRoles: [] });
  });
});
