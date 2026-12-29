import { z } from "zod";
import { interviewModes, statesPay } from "../ai/schemas";
import { ROLES, SKILLS } from "../analysis/taxonomy";

/**
 * The format of the knowledge base in /knowledge. Ids are permanent: saved reports will point to them, so an id never
 * changes and is never used again for something else.
 */

const skillNames = SKILLS.map((s) => s.name);
const roleTitles = ROLES.map((r) => r.title);

/** Our own texts follow the rule that we set for the models: nothing about pay or demand, because we have no source. */
const CLAIMS_DEMAND = /\b(?:in|high|huge|growing|strong|rising) demand\b|\bfastest[- ]growing\b|\bdemand (?:for|is)\b/i;
/** Skills that are ordinary words are lower case in a sentence; only the tags keep the capitals of the taxonomy. */
const CAPITALS = /\b(?:System Design|Data Visualization|Unit Testing|End-to-end Testing|Machine Learning|Deep Learning|Web Performance|User Research|Design Systems|Interaction Design|Product Strategy|Stakeholder Management|Requirements Gathering|Operating Systems|Problem Solving)\b/;
const prose = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .refine((s) => s === s.trim() && !/ {2}/.test(s), "Has spaces that do not belong there")
    .refine((s) => !statesPay(s), "States a salary, and we have no source for salaries")
    .refine((s) => !CLAIMS_DEMAND.test(s), "Says something about demand, and we have no source for it")
    .refine((s) => !CAPITALS.test(s), "Writes the name of a skill with capitals in a sentence");

const id = (prefix: string) => z.string().regex(new RegExp(`^${prefix}-[a-z0-9]+(?:-[a-z0-9]+)*$`), `Must look like ${prefix}-some-words`);
const skills = z.array(z.enum(skillNames)).min(1).max(5).refine((s) => new Set(s).size === s.length, "Names a skill twice");
const level = z.enum(["beginner", "intermediate", "advanced"]);

export const resourceSchema = z.strictObject({
  id: id("res"),
  title: z.string().min(3).max(120),
  /** Who publishes it. */
  by: z.string().min(2).max(80),
  url: z.url({ protocol: /^https$/ }),
  kind: z.enum(["course", "docs", "book", "practice", "video", "article"]),
  /** "part" means that a useful part is free. */
  cost: z.enum(["free", "part", "paid"]),
  level,
  /** The main one first. */
  skills,
  /** What it teaches and whom it suits, in our own words. Never copied from the site. */
  summary: prose(80, 400),
});
export type Resource = z.infer<typeof resourceSchema>;

const questionFields = {
  mode: z.enum(interviewModes),
  level,
  question: prose(15, 300),
  /** What a strong answer covers. */
  strong: z.array(prose(15, 260)).min(3).max(5),
  mistakes: z.array(prose(15, 220)).min(2).max(3),
  followUp: prose(10, 220),
};
export const questionSchema = z.union([
  /** `roles` has more than one role for the computer science basics, which campus interviews ask for every coding role. */
  z.strictObject({ id: id("q"), roles: z.array(z.enum(roleTitles)).min(1), ...questionFields, mode: z.enum(["technical", "system_design"]), skills }),
  /** Behavioural questions are the same for every role. */
  z.strictObject({ id: id("q-behavioral"), roles: z.literal("all"), ...questionFields, mode: z.literal("behavioral"), skills }),
]);
export type Question = z.infer<typeof questionSchema>;

/** The headings of a role guide, in order. Each section is found and cited on its own. */
export const GUIDE_SECTIONS = { work: "The work", skills: "Skills that matter", entry: "Ways in", interviews: "Interviews", portfolio: "Projects to show" } as const;
type SectionKey = keyof typeof GUIDE_SECTIONS;
export type Guide = { id: string; role: string; sections: { id: string; key: SectionKey; title: string; text: string }[] };

const guideText = prose(300, 1_800);
export const slug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Reads "# <role>" and the fixed sections below it. */
export function parseGuide(markdown: string): Guide {
  const [head = "", ...parts] = markdown.replace(/\r\n/g, "\n").trim().split(/\n## /);
  const role = z.enum(roleTitles).parse(/^# (.+)$/.exec(head.trim())?.[1], { error: () => 'Must start with "# " and the title of a role, with nothing else before the first section' });
  const found = parts.map((p) => p.split("\n", 1)[0]!.trim());
  const wanted = Object.values(GUIDE_SECTIONS);
  if (found.join("|") !== wanted.join("|")) throw new Error(`Needs the sections ${wanted.join(", ")}, in this order; has ${found.join(", ")}`);
  const guideId = `guide-${slug(role)}`;
  const keys = Object.keys(GUIDE_SECTIONS) as SectionKey[];
  return {
    id: guideId,
    role,
    sections: keys.map((key, i) => ({ id: `${guideId}-${key}`, key, title: GUIDE_SECTIONS[key], text: guideText.parse(parts[i]!.slice(parts[i]!.indexOf("\n")).trim()) })),
  };
}
