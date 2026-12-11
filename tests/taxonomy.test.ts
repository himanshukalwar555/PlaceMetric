import { describe, expect, it } from "vitest";
import { extractSkills, findRole } from "@/lib/analysis/taxonomy";

const names = (t: string) => extractSkills(t).map((s) => s.name);

describe("extractSkills", () => {
  it("matches symbol-heavy skills without false positives", () => {
    expect(names("Fluent in C++ and C#, built APIs in Node.js")).toEqual(expect.arrayContaining(["C++", "C#", "Node.js"]));
    expect(names("I enjoy C programming")).not.toContain("C++");
  });

  it("only trusts short skill names in their exact casing", () => {
    expect(names("Wrote services in Go and R")).toEqual(expect.arrayContaining(["Go", "R"]));
    expect(names("ready to go far")).not.toContain("Go");
    expect(names("our team")).not.toContain("R");
  });

  it("resolves aliases to canonical names", () => {
    expect(names("k8s, postgres, sklearn, golang")).toEqual(expect.arrayContaining(["Kubernetes", "PostgreSQL", "scikit-learn", "Go"]));
  });
});

describe("findRole", () => {
  it.each([
    ["Backend Engineer", "Backend Engineer"],
    ["backend developer", "Backend Engineer"],
    ["SDE-1", "Backend Engineer"],
    ["MERN stack developer", "Full-Stack Engineer"],
    ["SRE", "DevOps Engineer"],
  ])("%s → %s", (q, expected) => {
    expect(findRole(q)?.title).toBe(expected);
  });

  it("returns undefined for unknown roles", () => {
    expect(findRole("Pastry chef")).toBeUndefined();
  });
});
