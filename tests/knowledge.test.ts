import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/analysis/taxonomy";
import { gaps, loadKnowledge, type Knowledge } from "@/lib/knowledge/load";
import { parseGuide, questionSchema, resourceSchema } from "@/lib/knowledge/schema";

const { knowledge, problems } = loadKnowledge();
const [resource] = knowledge.resources;
const question = knowledge.questions.find((q) => q.roles[0] === "Backend Engineer" && q.roles.length === 1)!;
const says = (result: { error?: { issues: { message: string }[] } }) => result.error?.issues.map((i) => i.message).join("; ") ?? "";

it("the files in /knowledge are complete and follow the format", () => expect(problems).toEqual([]));

it("covers every role, with the planned number of resources and behavioural questions", () => {
  expect(knowledge.guides.map((g) => g.role).sort()).toEqual(ROLES.map((r) => r.title).sort());
  expect(knowledge.resources.length).toBeGreaterThanOrEqual(150);
  expect(knowledge.questions.filter((q) => q.roles === "all").length).toBeGreaterThanOrEqual(60);
});

describe("format", () => {
  it.each(["Backend engineers earn ₹12 lakh at first, and this course explains how to become one of them.", "Kubernetes is in high demand, so take this course as soon as you know the basics of Docker."])("refuses %j", (summary) => {
    expect(says(resourceSchema.safeParse({ ...resource, summary }))).toMatch(/we have no source/);
  });

  it("wants skills in lower case in a sentence, except at its start", () => {
    const summary = "A free course for people who have never drawn a chart before, with exercises. It teaches Data Visualization.";
    expect(says(resourceSchema.safeParse({ ...resource, summary }))).toMatch(/with capitals/);
    expect(resourceSchema.safeParse({ ...resource, summary: `Data visualization is what it teaches. ${summary.replace("Data Visualization", "data visualization")}` }).success).toBe(true);
  });

  it("refuses a link without https, an unknown skill, an id of another kind and a field it does not know", () => {
    for (const change of [{ url: "http://example.com" }, { skills: ["Cooking"] }, { skills: ["SQL", "SQL"] }, { id: "q-sqlbolt" }, { id: "res-SQL bolt" }, { rating: 5 }]) {
      expect(resourceSchema.safeParse({ ...resource, ...change }).success, JSON.stringify(change)).toBe(false);
    }
  });

  it("keeps behavioural questions apart from those of a role", () => {
    expect(questionSchema.safeParse(question).success).toBe(true);
    expect(questionSchema.safeParse({ ...question, roles: "all" }).success).toBe(false);
    expect(questionSchema.safeParse({ ...question, mode: "behavioral" }).success).toBe(false);
  });

  it("reads a guide only with all its sections in order", () => {
    const text = "This says something useful about the role. ".repeat(10).trim();
    const guide = (titles: string[], role = "Data Analyst") => `# ${role}\n\n${titles.map((t) => `## ${t}\n\n${text}`).join("\n\n")}\n`;
    const titles = ["The work", "Skills that matter", "Ways in", "Interviews", "Projects to show"];
    expect(parseGuide(guide(titles).replace(/\n/g, "\r\n"))).toMatchObject({ id: "guide-data-analyst", role: "Data Analyst", sections: [{ id: "guide-data-analyst-work", text }, {}, {}, {}, { key: "portfolio" }] });
    expect(() => parseGuide(guide(titles.slice(1)))).toThrow("Needs the sections");
    expect(() => parseGuide(guide(titles.toReversed()))).toThrow("Needs the sections");
    expect(() => parseGuide(guide(titles, "Astronaut"))).toThrow("title of a role");
  });
});

describe("coverage", () => {
  const without = (change: Partial<Knowledge>) => gaps({ ...knowledge, ...change });

  it("names what a covered role lacks", () => {
    expect(without({ resources: knowledge.resources.filter((r) => !r.skills.includes("Git")) })).toContain("Backend Engineer: needs 2 resources for Git, has 0");
    expect(without({ resources: knowledge.resources.filter((r) => !r.skills.includes("Tableau")) })).toContain("Data Analyst: needs a resource for Tableau");
    expect(without({ questions: knowledge.questions.filter((q) => q !== question) })).toEqual(["Backend Engineer: has 23 questions of its own, needs 24"]);
  });

  it("wants shared questions about the basics for coding roles only", () => {
    const own = knowledge.questions.filter((q) => q.roles === "all" || q.roles.length === 1);
    const missing = without({ questions: own }).filter((p) => p.includes("about the basics"));
    expect(missing).toContain("Backend Engineer: has 0 shared questions about the basics, needs 4");
    expect(missing.join()).not.toContain("Data Analyst");
  });

  it("notices questions for a role that has no guide", () => {
    expect(without({ guides: knowledge.guides.filter((g) => g.role !== "Data Analyst") })).toEqual(["Data Analyst: has questions but no guide"]);
  });

  it("notices an id, a link or a question that is there twice", () => {
    expect(without({ resources: [...knowledge.resources, { ...resource!, id: "res-again", url: `${resource!.url}/` }] })).toEqual([`${resource!.url} is listed twice`]);
    expect(without({ resources: [...knowledge.resources, { ...resource!, url: "https://example.com" }] })).toEqual([`The id ${resource!.id} is used twice`]);
    expect(without({ questions: [...knowledge.questions, { ...knowledge.questions.find((q) => q.roles === "all")!, id: "q-behavioral-again" }] })).toEqual([expect.stringContaining("is there twice")]);
  });

  it("reports a broken file and goes on with the others", () => {
    const root = mkdtempSync(join(tmpdir(), "knowledge-"));
    try {
      for (const folder of ["resources", "questions", "roles"]) mkdirSync(join(root, folder));
      writeFileSync(join(root, "resources/a.json"), "[{");
      writeFileSync(join(root, "resources/b.json"), JSON.stringify([resource, { ...resource, id: "wrong" }]));
      writeFileSync(join(root, "roles/data.md"), "# Data Analyst");
      const result = loadKnowledge(root);
      expect(result.knowledge.resources).toEqual([resource]);
      expect(result.problems).toEqual([expect.stringMatching(/^roles\/data\.md: Needs the sections/), expect.stringMatching(/^resources\/a\.json: /), expect.stringMatching(/^resources\/b\.json: wrong: id: Must look like/)]);
    } finally {
      rmSync(root, { recursive: true });
    }
  });
});
