/**
 * The 7 tools of the coach. The person is always the one of the session: no tool takes an id, and an input with a field
 * that we do not know is refused. Six only read; the seventh saves a suggestion that does nothing until it is confirmed.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import type { Embedder } from "../ai/embeddings";
import type { RedactedPrompt, RedactedResult } from "../ai/redact";
import { redactQuery } from "../ai/redact";
import { statesPay } from "../ai/schemas";
import { ROLES } from "../analysis/taxonomy";
import type { Database } from "../db";
import { jobs, profiles, resumeAnalyses, skillGapReports } from "../db/schema";
import { defaultLevel, LEVEL_LABELS, MODE_LABELS, TYPE_LABELS, type Level } from "../jobs/filters";
import { searchJobs, type Opening } from "../jobs/search";
import { searchKnowledge } from "../knowledge/search";
import { errorForLog, logger } from "../logger";
import { LOCATION_OPTIONS } from "../profile/rules";
import { progressFor } from "../progress";
import { payFilter, plainText, sentences } from "./answer";
import type { SavedSource } from "./sources";
import { activeGoals, proposeGoal, type Goal } from "./store";

const MAX_ENTRIES = 4;
const MAX_ENTRY = 700;
const MAX_JOBS = 5;
/** Of the text of a listing. */
const MAX_PASSAGE = 500;
const MAX_GOALS = 3;
/** Each one costs a request to check the listings. Later searches of the same turn come without the text. */
const MAX_SCREENED = 2;

const role = z.enum(ROLES.map((r) => r.title) as [string, ...string[]]).nullable();
const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as [T, ...T[]];
const goalText = (max: number) => z.string().trim().min(3).max(max).refine((s) => !statesPay(s), "Leave out every pay figure: we have no source for them");

const INPUTS = {
  get_profile: z.strictObject({}),
  get_resume_report: z.strictObject({}),
  get_skill_gap: z.strictObject({}),
  get_progress: z.strictObject({}),
  search_knowledge: z.strictObject({
    query: z.string().trim().min(2).max(200).describe("In full English words: write out abbreviations and translate Hindi"),
    kind: z.enum(["resource", "question", "guide"]).nullable().describe("resource: courses, books and docs. question: interview questions with what a strong answer covers. guide: what a role is about. Null for all"),
    role: role.describe("Only what suits this role, or null"),
  }),
  search_jobs: z.strictObject({
    role: role.describe("Null for the person's target roles"),
    city: z.enum(LOCATION_OPTIONS).nullable().describe("Null for anywhere in India"),
    level: z.enum([...keysOf(LEVEL_LABELS), "any"]).nullable().describe("Null for what suits the person"),
    keyword: z.string().trim().max(40).nullable().describe("One company or technology that the person named, or null"),
  }),
  create_learning_goal: z.strictObject({
    title: goalText(120).describe("What the person will be able to do or will have built"),
    why: goalText(300).describe("One sentence on how it helps this person"),
    weeks: z.number().int().min(1).max(26),
  }),
} as const;
export type ToolName = keyof typeof INPUTS;

/** For `coach:eval`, which starts again when they change. */
export const coachToolInputs: Record<string, z.ZodType> = INPUTS;

const DESCRIPTIONS: Record<ToolName, string> = {
  get_profile: "The person's status, experience, target roles and preferred cities",
  get_resume_report: "The latest analysis of their resume: scores, strengths and what to improve",
  get_skill_gap: "Their latest skill analysis: readiness for a role, missing skills and the learning path",
  get_progress: "Their scores over time, tests, applications and goals",
  search_knowledge: "Searches our knowledge base of learning resources, interview questions and role guides",
  search_jobs: "Searches the open jobs that we list, best match with the person's resume first",
  create_learning_goal: "Suggests one learning goal, which the person can confirm. It saves nothing by itself",
};

export const COACH_TOOLS: ToolSet = Object.fromEntries((Object.keys(INPUTS) as ToolName[]).map((name) => [name, tool({ description: DESCRIPTIONS[name], inputSchema: INPUTS[name] as z.ZodType })]));

type Context = {
  db: Database;
  user: { id: string; name: string };
  conversationId: string;
  prompt: RedactedPrompt;
  embedder: Embedder | null;
  /** The person's resume, if they have one. `compareText`: its stored vector may be used. */
  resume: { id: string; skills: ReadonlySet<string>; compareText: boolean } | null;
  embeddingModel: string;
  /** Filled with everything that a search of this turn returned, by number. Nothing else can be cited. */
  found: Map<string, SavedSource>;
  screen(texts: string[], leftMs: number): Promise<(string | null)[]>;
  onTool(name: ToolName): void;
  onGoal(goal: Goal): void;
};

const day = (date: Date) => date.toISOString().slice(0, 10);
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")} …` : text);
const NO_REPORT = { resume: "There is no resume report yet. The person can upload a resume on the Resume Analyzer page.", skills: "There is no skill analysis yet. The person can run one on the Skill Analysis page, for the role they want." };

export function coachTools({ db, user, conversationId, prompt, embedder, resume, embeddingModel, found, screen, onTool, onGoal }: Context) {
  const goals: Goal[] = [];
  let screened = 0;

  const refOf = (kind: "knowledge" | "job", id: string) => {
    const known = [...found.values()].find((s) => s.kind === kind && s.id === id);
    if (known) return known.ref;
    const ref = `${kind === "job" ? "J" : "K"}${[...found.values()].filter((s) => s.kind === kind).length + 1}`;
    found.set(ref, { ref, kind, id });
    return ref;
  };

  const profile = async () => (await db.select().from(profiles).where(eq(profiles.userId, user.id)).limit(1))[0] ?? null;

  const run: { [N in ToolName]: (input: z.infer<(typeof INPUTS)[N]>, leftMs: number) => Promise<string> } = {
    async get_profile() {
      const p = await profile();
      if (!p) return "There is no profile yet.";
      const about = p.status === "student" ? [`Student${p.graduationYear ? `, graduates in ${p.graduationYear}` : ""}`] : p.status === "professional" ? [`Working${p.currentTitle ? ` as ${p.currentTitle}` : ""}`, p.yearsExperience === null ? "" : `${p.yearsExperience} years of experience`] : [];
      return [...about, `Target roles: ${p.targetRoles.join(", ") || "none chosen"}`, `Preferred cities: ${p.preferredLocations.join(", ") || "none chosen"}`, resume ? `Skills on the resume: ${[...resume.skills].slice(0, 40).join(", ") || "none that we know"}` : "No resume uploaded yet"].filter(Boolean).join("\n");
    },

    async get_resume_report() {
      const [row] = await db.select().from(resumeAnalyses).where(eq(resumeAnalyses.userId, user.id)).orderBy(desc(resumeAnalyses.createdAt)).limit(1);
      if (!row) return NO_REPORT.resume;
      const r = row.result;
      return [
        `Resume report of ${day(row.createdAt)}: ${row.overallScore} of 100, ${r.atsScore} for applicant tracking systems`,
        `Sections: ${r.sections.map((s) => `${s.name} ${s.score}`).join(", ")}`,
        `Strengths: ${r.strengths.slice(0, 4).join("; ")}`,
        "To improve:",
        ...r.improvements.slice(0, 5).map((i) => `- ${i.priority}: ${i.issue} ${i.suggestion}`),
      ].map((line) => cut(line, 350)).join("\n");
    },

    async get_skill_gap() {
      const [row] = await db.select().from(skillGapReports).where(eq(skillGapReports.userId, user.id)).orderBy(desc(skillGapReports.createdAt)).limit(1);
      if (!row) return NO_REPORT.skills;
      const r = row.result;
      return [
        `Skill analysis of ${day(row.createdAt)} for ${row.targetRole}: ${row.readiness} of 100 ready`,
        `Has: ${r.matchedSkills.slice(0, 15).map((s) => `${s.name} (${s.strength})`).join(", ") || "none of the skills for it"}`,
        `Missing: ${r.missingSkills.slice(0, 12).map((s) => `${s.name} (${s.importance.replaceAll("_", " ")})`).join(", ") || "nothing"}`,
        "Learning path:",
        ...r.roadmap.map((p, i) => `${i + 1}. ${p.title}, ${p.weeks} weeks: ${p.goals.join("; ")}`),
      ].map((line) => cut(line, 450)).join("\n");
    },

    async get_progress() {
      const [p, active] = await Promise.all([progressFor(db, user.id), activeGoals(db, user.id)]);
      const course = (scores: { score: number }[]) => (scores.length > 1 ? `${scores[0]!.score} at first, ${scores.at(-1)!.score} now (${scores.length} times)` : scores.length ? String(scores[0]!.score) : "none yet");
      const { all, ...byStatus } = p.applications;
      return [
        `Resume score: ${course(p.resume)}`,
        `Readiness${p.readiness ? ` for ${p.readiness.role}` : ""}: ${course(p.readiness?.scores ?? [])}`,
        `Mock interviews: ${course(p.interviews)}`,
        `Best test scores: ${p.subjects.slice(0, 8).map((s) => `${s.subject} ${s.best}`).join(", ") || "no tests yet"}`,
        `Learning path: ${p.goals?.map((g) => `${g.phase} ${g.done} of ${g.goals}`).join("; ") || "none yet"}`,
        `Goals: ${active.map((g) => `${g.title} (${g.weeks} weeks)`).join("; ") || "none yet"}`,
        `Jobs in the tracker: ${all ? Object.entries(byStatus).filter(([, n]) => n).map(([status, n]) => `${n} ${status}`).join(", ") : "none"}`,
      ].map((line) => cut(line, 400)).join("\n");
    },

    async search_knowledge({ query, kind, role }) {
      const { hits } = await searchKnowledge(db, embedder, { query: redactQuery(query, user.name), kinds: kind ? [kind] : undefined, role: role ?? undefined, limit: MAX_ENTRIES });
      if (!hits.length) return "Nothing found.";
      const lines = hits.map((h) => `${refOf("knowledge", h.id)}: ${h.title} (${h.kind === "resource" && "cost" in h.data ? `${h.data.kind}, ${h.data.level}, ${h.data.cost === "part" ? "partly free" : h.data.cost}` : h.kind === "question" ? "interview question; a strong answer covers the points below" : "role guide"})\n${cut(h.text, MAX_ENTRY)}`);
      return `${lines.join("\n\n")}\n\nThese are the nearest entries. They may not fit the question. Write the number of each one that you use, such as [${refOf("knowledge", hits[0]!.id)}].`;
    },

    async search_jobs({ role, city, level, keyword }, leftMs) {
      const p = await profile();
      const roles = role ? [role] : (p?.targetRoles ?? []);
      const wanted: Level | "any" = level ?? defaultLevel(p?.status);
      const page = await searchJobs(db, user.id, { q: keyword ?? "", roles, city, exp: wanted, mode: null, type: null, posted: "90", salary: null, source: null }, 1, resume?.skills ?? null, resume && { resumeId: resume.compareText ? resume.id : null, model: embeddingModel });
      const searched = `Searched: ${roles.join(", ") || "all roles"}; ${city ?? "anywhere"}; ${wanted === "any" ? "any level" : LEVEL_LABELS[wanted]}${keyword ? `; "${keyword}"` : ""}; posted in the last 90 days.`;
      const openings = page.groups.slice(0, MAX_JOBS).map((g) => g.openings[0]!);
      if (!openings.length) return `${searched} No open jobs found.`;

      const rows = await db.select({ id: jobs.id, role: jobs.role, city: jobs.city, description: jobs.description }).from(jobs).where(and(inArray(jobs.id, openings.map((o) => o.id)), eq(jobs.isActive, true)));
      const listings = openings.flatMap((opening) => {
        const row = rows.find((r) => r.id === opening.id);
        return row ? [{ opening, row, text: listingText(opening, row.description, prompt.redactMore) }] : [];
      });
      const texts = screened++ < MAX_SCREENED ? await screen(listings.map((l) => l.text), leftMs) : listings.map(() => null);
      const lines = listings.map(({ opening: o, row }, i) => {
        // Our own words for the listing: nothing in this line was written by whoever posted it.
        const facts = [row.role, row.city, o.mode && MODE_LABELS[o.mode], TYPE_LABELS[o.type], o.level ? LEVEL_LABELS[o.level] : "experience not stated", `posted ${o.postedAt.slice(0, 10)}`].filter(Boolean).join(", ");
        const asks = `Asks for ${[...o.matched, ...o.missing].slice(0, 12).join(", ") || "no skill that we know"}`;
        const skills = resume && o.missing.length ? `${asks}; of these the person's resume lacks ${o.missing.slice(0, 10).join(", ")}` : asks;
        return `${refOf("job", o.id)}: ${facts}. ${skills}.\n${texts[i] ?? "The text of the listing could not be checked, so it is left out. The job's card shows its title and company."}`;
      });
      return `${searched} ${page.total} found, the best ${lines.length}:\n\n${lines.join("\n\n")}\n\nThe person sees a job only if you write its number, such as [${refOf("job", openings[0]!.id)}].`;
    },

    async create_learning_goal({ weeks, ...texts }) {
      const title = plainText(prompt.restore(texts.title)).slice(0, 120);
      const why = plainText(prompt.restore(texts.why)).slice(0, 300);
      if (!title || !why) return "Error: write the title and the reason in plain words, without links.";
      if (goals.some((g) => g.title.toLowerCase() === title.toLowerCase())) return "Error: you have already suggested this goal.";
      if (goals.length >= MAX_GOALS) return `Error: no more than ${MAX_GOALS} goals in one answer.`;
      const goal = await proposeGoal(db, user.id, conversationId, { title, why, weeks });
      goals.push(goal);
      onGoal(goal);
      return "The suggestion is shown below your answer with a button to confirm it. It is not saved unless the person presses it.";
    },
  };

  return {
    /** Never throws: whatever goes wrong, the model reads about it and goes on. */
    async run(name: string, input: unknown, leftMs: number): Promise<RedactedResult> {
      const tool = name as ToolName;
      const checked = INPUTS[tool].safeParse(input);
      if (!checked.success) return prompt.toolResult(`Error: the input does not fit.\n${checked.error.issues.slice(0, 5).map((i) => `- ${i.path.join(".") || "input"}: ${i.message}`).join("\n")}`);
      onTool(tool);
      try {
        return prompt.toolResult(await (run[tool] as (input: unknown, leftMs: number) => Promise<string>)(checked.data, leftMs));
      } catch (err) {
        logger.error("coach_tool_failed", { tool, ...errorForLog(err) });
        return prompt.toolResult("Error: this lookup does not work right now. Answer without it, and say so.");
      }
    },
  };
}

const REQUIREMENTS = /(?:requirements?|qualifications?|what (?:you(?:['’]ll| will)? (?:need|bring|have)|we(?:['’]re| are) looking for)|must[- ]haves?|who you are|skills required|about you)\b/i;

/** What the coach gets to read of a listing: what it asks for, if the text has such a part, and no pay. */
export function listingText({ title, company, location }: Pick<Opening, "title" | "company" | "location">, description: string, redactMore: (text: string) => string): string {
  const text = redactMore(description);
  const from = REQUIREMENTS.exec(text)?.index ?? 0;
  const statesAPay = payFilter();
  const passage = sentences(text.slice(from, from + MAX_PASSAGE * 3)).filter((s) => !statesAPay(s)).join("").replace(/\s+/g, " ").trim();
  return `${redactMore(`${title} at ${company}, ${location}`)}\n${cut(passage, MAX_PASSAGE)}`;
}
