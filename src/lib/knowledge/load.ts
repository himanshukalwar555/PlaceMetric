import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { ROLES } from "../analysis/taxonomy";
import { parseGuide, questionSchema, resourceSchema, slug, type Guide, type Question, type Resource } from "./schema";

export type Knowledge = { resources: Resource[]; questions: Question[]; guides: Guide[] };

/** Reads every file in /knowledge. For scripts and tests: the app itself will read the database. */
export function loadKnowledge(root = "knowledge"): { knowledge: Knowledge; problems: string[] } {
  const problems: string[] = [];
  const files = (folder: string, ending: string) => readdirSync(join(root, folder)).filter((f) => f.endsWith(ending)).sort().map((f) => ({ file: `${folder}/${f}`, text: readFileSync(join(root, folder, f), "utf8") }));

  const items = <T>(folder: string, schema: z.ZodType<T>) =>
    files(folder, ".json").flatMap(({ file, text }) => {
      let list: unknown;
      try {
        list = JSON.parse(text);
      } catch (err) {
        problems.push(`${file}: ${(err as Error).message}`);
      }
      if (list !== undefined && !Array.isArray(list)) problems.push(`${file}: must be a list`);
      return (Array.isArray(list) ? list : []).flatMap((entry: unknown, i) => {
        const r = schema.safeParse(entry);
        if (r.success) return [r.data];
        const name = (entry as { id?: string } | null)?.id ?? `entry ${i + 1}`;
        problems.push(...r.error.issues.map((issue) => `${file}: ${name}: ${issue.path.join(".")}: ${issue.message}`));
        return [];
      });
    });

  const guides = files("roles", ".md").flatMap(({ file, text }) => {
    try {
      const guide = parseGuide(text);
      if (file !== `roles/${slug(guide.role)}.md`) problems.push(`${file}: must be called ${slug(guide.role)}.md`);
      return [guide];
    } catch (err) {
      problems.push(`${file}: ${err instanceof z.ZodError ? err.issues.map((i) => i.message).join("; ") : (err as Error).message}`);
      return [];
    }
  });
  const knowledge = { resources: items("resources", resourceSchema), questions: items("questions", questionSchema), guides };
  return { knowledge, problems: [...problems, ...gaps(knowledge)] };
}

/** At least: of its own, and shared ones about computer science basics for a role with coding interviews. */
export const QUESTIONS_PER_ROLE = 24;
export const SHARED_PER_CODING_ROLE = 4;
export const CODING_ROLES = ["Frontend Engineer", "Backend Engineer", "Full-Stack Engineer", "Machine Learning Engineer", "DevOps Engineer", "Mobile Developer"];
const repeated = (values: string[]) => [...new Set(values.filter((v, i) => values.indexOf(v) !== i))];
const sameText = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim();

/** What is missing or there twice. A role counts as covered once it has a guide, and then needs everything else too. */
export function gaps({ resources, questions, guides }: Knowledge): string[] {
  const covered = ROLES.filter((r) => guides.some((g) => g.role === r.title));
  const own = (role: string) => questions.filter((q) => q.roles.length === 1 && q.roles[0] === role);
  const shared = (role: string) => questions.filter((q) => q.roles !== "all" && q.roles.length > 1 && q.roles.includes(role));
  const teaching = (skill: string) => resources.filter((r) => r.skills.includes(skill)).length;
  return [
    ...repeated([...resources, ...questions, ...guides].map((x) => x.id)).map((id) => `The id ${id} is used twice`),
    ...repeated(resources.map((r) => r.url.replace(/\/$/, ""))).map((url) => `${url} is listed twice`),
    ...repeated(questions.map((q) => sameText(q.question))).map((q) => `The question "${q}" is there twice`),
    ...covered.flatMap((role) => [
      ...role.critical.filter((s) => teaching(s) < 2).map((s) => `${role.title}: needs 2 resources for ${s}, has ${teaching(s)}`),
      ...role.important.filter((s) => teaching(s) < 1).map((s) => `${role.title}: needs a resource for ${s}`),
      ...role.critical.filter((s) => !own(role.title).some((q) => q.skills.includes(s))).map((s) => `${role.title}: no question about ${s}`),
      ...role.critical.filter((s) => !guides.find((g) => g.role === role.title)!.sections.some((x) => x.key === "skills" && x.text.toLowerCase().includes(s.toLowerCase()))).map((s) => `${role.title}: the guide's skills section leaves out ${s}`),
    ]),
    ...ROLES.flatMap((role) => {
      const [count, basics, coding] = [own(role.title).length, shared(role.title).length, CODING_ROLES.includes(role.title)];
      if (!covered.includes(role)) return count ? [`${role.title}: has questions but no guide`] : [];
      return [
        ...(count < QUESTIONS_PER_ROLE ? [`${role.title}: has ${count} questions of its own, needs ${QUESTIONS_PER_ROLE}`] : []),
        ...(coding && basics < SHARED_PER_CODING_ROLE ? [`${role.title}: has ${basics} shared questions about the basics, needs ${SHARED_PER_CODING_ROLE}`] : []),
      ];
    }),
  ];
}
