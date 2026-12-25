import { describe, expect, it } from "vitest";
import { measureResume } from "@/lib/analysis/engine";
import { mentionsC } from "@/lib/analysis/language-c";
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

describe("the language C", () => {
  it.each([
    "C", "Languages: C, C++, Java", "Languages: Java, C", "C/C++", "C / C++, Python", "C and C++", "C++ and C", "C#, C", "C C++ Java", "Languages\nC\nC++\nJava", "- C\n- Java", "• C • Java",
    "Programming (C, Python)", "Python | C | SQL", "Java and C", "Java & C", "C and Java", "Wrote a shell in C.", "Wrote a shell in C. Added job control", "drivers in C for STM32 boards", "Embedded C, RTOS",
    "using C to parse packets", "C (Intermediate), SQL", "C - Advanced", "C programming", "c programming", "C Language", "Basics of C-programming", "C code for a parser",
  ])("is in %j", (text) => expect(names(text)).toContain("C"));

  it.each([
    "C++", "C#", "C++, C#", "C++/C#", "Languages: C++, Java", "Objective-C", "Objective C, Swift", "CSS, Cloud, CI/CD", "C-suite reporting", "vitamin C", "vitamins B and C", "Hepatitis B, C",
    "Section C", "Class XII, Section: C", "Grade: C", "Grades: A, B, C", "Blocks C, D and E", "Block C, Sector 5", "Plan A/B/C", "C/o Ramesh Rao, Pune", "(C) 2026 Priya", "Sharma C", "Priya C. Sharma", "C. V. Raman",
    "Guided by A. Rao, C. Iyer", "worked with C. Rao", "36°C, humid", "C.G.P.A 8.4", "C's team", "MSc Physics", "abc, xyz", "Objective-C programming", "basic programming", "ready to c, or not",
  ])("is not in %j", (text) => expect(names(text)).not.toContain("C"));

  it("stays apart from C++ and C#", () => {
    const found = (text: string) => names(text).filter((n) => n.startsWith("C") && n.length < 4).sort();
    expect(found("Languages: C, Java")).toEqual(["C"]);
    expect(found("Languages: C++, Java")).toEqual(["C++"]);
    expect(found("Languages: C#, Java")).toEqual(["C#"]);
    expect(found("Languages: C, C++, C#")).toEqual(["C", "C#", "C++"]);
    expect(found("Languages: C++, C#")).toEqual(["C#", "C++"]);
  });

  it("is found in a resume", () => {
    const resume = (languages: string) => `Asha C. Verma\nSection C, Example College\n\nSKILLS\nLanguages: ${languages}\nTools: Git, Linux\n\nPROJECTS\n- Built a memory allocator, 30% faster than malloc`;
    const skills = (languages: string) => measureResume(resume(languages)).skills.map((s) => s.name);
    expect(skills("C, Python")).toEqual(expect.arrayContaining(["C", "Python", "Git", "Linux"]));
    expect(skills("C, Python")).not.toContain("C++");
    expect(skills("C++, Python")).not.toContain("C");
  });

  it("is quick to look for in a hostile text", () => {
    for (const piece of ["C ", "C,", "A, C, D ", "in C x", "C (", "\nC -", "c "]) {
      const text = piece.repeat(Math.ceil(40_000 / piece.length));
      const started = performance.now();
      mentionsC(text);
      expect(performance.now() - started, piece).toBeLessThan(500);
    }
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
