import { ZodError, z } from "zod";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb, schema, type Database } from "@/lib/db";
import { ApiError } from "@/lib/http";
import {
  backgroundStep,
  fullProfile,
  getProfile,
  goalsStep,
  graduationYearRange,
  graduationYears,
  onboardingRedirect,
  resumeStep,
  saveOnboardingStep,
  saveProfile,
  statusStep,
  type ProfileState,
} from "@/lib/profile";
import { toFormValues } from "@/lib/profile/form";

const NOW = new Date("2026-12-11T12:00:00Z");

/** Field errors as the API returns them. */
function errorsOf(schema: z.ZodType, input: unknown) {
  const r = schema.safeParse(input);
  if (r.success) return {};
  return z.flattenError(r.error).fieldErrors as Record<string, string[]>;
}

const student = { college: "VIT Vellore", degree: "B.Tech CSE", graduationYear: "2027" };
const professional = { currentTitle: "Software Engineer", yearsExperience: "3" };
const goals = { targetRoles: ["Backend Engineer"], preferredLocations: ["Pune"] };

describe("graduation year", () => {
  it("runs from ten years back to six ahead", () => {
    expect(graduationYearRange(NOW)).toEqual({ min: 2016, max: 2032 });
    const years = graduationYears(NOW);
    expect(years[0]).toBe(2032);
    expect(years.at(-1)).toBe(2016);
    expect(years).toHaveLength(17);
  });

  it.each([2016, 2026, 2032])("accepts %i", (y) => {
    expect(backgroundStep("student", NOW).safeParse({ ...student, graduationYear: y }).success).toBe(true);
  });

  it.each([2015, 2033, 1990])("rejects %i with the range in the message", (y) => {
    expect(errorsOf(backgroundStep("student", NOW), { ...student, graduationYear: y }).graduationYear).toEqual(["Graduation year must be between 2016 and 2032"]);
  });

  it("asks for a year when it is missing", () => {
    expect(errorsOf(backgroundStep("student", NOW), { ...student, graduationYear: "" }).graduationYear).toEqual(["Choose your graduation year"]);
  });

  it("rejects a non-year", () => {
    expect(errorsOf(backgroundStep("student", NOW), { ...student, graduationYear: "soon" }).graduationYear).toEqual(["Choose a year from the list"]);
    expect(errorsOf(backgroundStep("student", NOW), { ...student, graduationYear: "2027.5" }).graduationYear).toEqual(["Choose a year from the list"]);
  });
});

describe("step validation", () => {
  it("status: one clear message", () => {
    expect(errorsOf(statusStep, {}).status).toEqual(["Choose whether you're a student or working"]);
    expect(errorsOf(statusStep, { status: "intern" }).status).toEqual(["Choose whether you're a student or working"]);
  });

  it("student background: a message for each missing field", () => {
    expect(errorsOf(backgroundStep("student", NOW), { college: " ", degree: "", graduationYear: "" })).toEqual({
      college: ["Enter your college or university"],
      degree: ["Enter your degree, such as B.Tech Computer Science"],
      graduationYear: ["Choose your graduation year"],
    });
  });

  it("professional background: title and whole years required, college optional", () => {
    const s = backgroundStep("professional", NOW);
    expect(errorsOf(s, {})).toEqual({ currentTitle: ["Enter your current job title"], yearsExperience: ["Enter your years of experience"] });
    expect(errorsOf(s, { ...professional, yearsExperience: "1.5" }).yearsExperience).toEqual(["Enter whole years, such as 2"]);
    expect(errorsOf(s, { ...professional, yearsExperience: "-1" }).yearsExperience).toEqual(["Years of experience can't be negative"]);
    expect(errorsOf(s, { ...professional, yearsExperience: "51" }).yearsExperience).toEqual(["Enter 50 or fewer years"]);
    expect(s.parse({ ...professional, yearsExperience: "0", college: "" })).toEqual({ currentTitle: "Software Engineer", yearsExperience: 0, college: null, degree: null });
  });

  it("text fields have a length limit with a message", () => {
    expect(errorsOf(backgroundStep("student", NOW), { ...student, college: "x".repeat(201) }).college).toEqual(["College must be 200 characters or fewer"]);
  });

  it("goals: one to three roles from the list, at least one location", () => {
    expect(errorsOf(goalsStep, { targetRoles: [], preferredLocations: [] })).toEqual({
      targetRoles: ["Choose at least one target role"],
      preferredLocations: ["Choose at least one location"],
    });
    expect(errorsOf(goalsStep, { ...goals, targetRoles: ["Frontend Engineer", "Backend Engineer", "Data Analyst", "DevOps Engineer"] }).targetRoles).toEqual(["Choose up to three target roles"]);
    expect(errorsOf(goalsStep, { ...goals, targetRoles: ["Astronaut"] }).targetRoles).toEqual(["Choose roles from the list"]);
    expect(errorsOf(goalsStep, { ...goals, preferredLocations: ["Mars"] }).preferredLocations).toEqual(["Choose locations from the list"]);
  });

  it("goals: a repeated role counts once", () => {
    expect(goalsStep.parse({ ...goals, targetRoles: ["Backend Engineer", "Backend Engineer", "Data Analyst", "Data Analyst"] }).targetRoles).toEqual(["Backend Engineer", "Data Analyst"]);
  });

  it("full profile follows the status", () => {
    expect(fullProfile(NOW).safeParse({ status: "student", ...student, ...goals }).success).toBe(true);
    expect(fullProfile(NOW).safeParse({ status: "professional", ...professional, ...goals }).success).toBe(true);
    expect(fullProfile(NOW).safeParse({ status: "professional", ...student, ...goals }).success).toBe(false);
    expect(errorsOf(fullProfile(NOW), { ...student, ...goals }).status).toEqual(["Choose whether you're a student or working"]);
  });
});

const blank: ProfileState = {
  status: null, college: null, degree: null, graduationYear: null, currentTitle: null, yearsExperience: null,
  targetRoles: [], preferredLocations: [], onboardingStep: 1, onboardingCompletedAt: null,
};

describe("onboarding routing", () => {
  const states: [string, ProfileState | null][] = [
    ["no profile", null],
    ["step 1", blank],
    ["step 3, unfinished", { ...blank, status: "student", college: "X", degree: "Y", graduationYear: 2027, onboardingStep: 3 }],
    ["finished", { ...blank, onboardingStep: 3, onboardingCompletedAt: NOW }],
  ];

  it.each(states)("%s: never loops between the app and /onboarding", (_, p) => {
    const fromApp = onboardingRedirect(p, "app");
    const fromOnboarding = onboardingRedirect(p, "onboarding");
    // Exactly one side redirects, and it redirects to the side that renders.
    expect([fromApp, fromOnboarding].filter(Boolean)).toHaveLength(1);
    if (fromApp) expect([fromApp, onboardingRedirect(p, "onboarding")]).toEqual(["/onboarding", null]);
    if (fromOnboarding) expect([fromOnboarding, onboardingRedirect(p, "app")]).toEqual(["/dashboard", null]);
  });

  it("a finished user opening /onboarding goes to /dashboard", () => {
    expect(onboardingRedirect({ onboardingCompletedAt: NOW }, "onboarding")).toBe("/dashboard");
  });

  it("an unfinished user opening the app goes to /onboarding", () => {
    expect(onboardingRedirect(null, "app")).toBe("/onboarding");
    expect(onboardingRedirect(blank, "app")).toBe("/onboarding");
  });

  it("resumes at the saved step", () => {
    expect(resumeStep(null, NOW)).toBe(1);
    expect(resumeStep({ ...blank, status: "student", onboardingStep: 2 }, NOW)).toBe(2);
    expect(resumeStep({ ...blank, status: "student", college: "X", degree: "Y", graduationYear: 2027, onboardingStep: 3 }, NOW)).toBe(3);
  });

  it("never resumes past a step that is no longer valid", () => {
    expect(resumeStep({ ...blank, onboardingStep: 3 }, NOW)).toBe(1);
    // Switched to professional after filling the student background.
    expect(resumeStep({ ...blank, status: "professional", college: "X", degree: "Y", graduationYear: 2027, onboardingStep: 3 }, NOW)).toBe(2);
  });

  it("form values drop roles no longer on the list", () => {
    expect(toFormValues({ ...blank, targetRoles: ["Backend Engineer", "Chief Vibes Officer"] }).targetRoles).toEqual(["Backend Engineer"]);
  });
});

describe("saving onboarding (PGlite)", () => {
  let db: Database;
  const users: string[] = [];

  // Migrating the in-memory database is slow while other suites run in parallel.
  beforeAll(async () => {
    db = await getDb();
  }, 60_000);

  async function newUser() {
    const [u] = await db.insert(schema.user).values({ name: "Test User", email: `onb-${crypto.randomUUID()}@example.com` }).returning();
    users.push(u!.id);
    return u!.id;
  }
  const save = (id: string, step: 1 | 2 | 3, input: unknown) => saveOnboardingStep(id, step, input, { db, now: NOW });

  it("walks the three steps and marks onboarding complete", async () => {
    const id = await newUser();
    expect(await getProfile(id, db)).toBeNull();
    expect(await save(id, 1, { status: "student" })).toEqual({ done: false, nextStep: 2 });
    expect(resumeStep(await getProfile(id, db), NOW)).toBe(2);
    expect(await save(id, 2, student)).toEqual({ done: false, nextStep: 3 });
    expect(resumeStep(await getProfile(id, db), NOW)).toBe(3);
    expect(await save(id, 3, goals)).toEqual({ done: true });
    const p = await getProfile(id, db);
    expect(p).toMatchObject({ status: "student", college: "VIT Vellore", graduationYear: 2027, targetRoles: ["Backend Engineer"], preferredLocations: ["Pune"] });
    expect(p?.onboardingCompletedAt).toEqual(NOW);
    expect(onboardingRedirect(p, "onboarding")).toBe("/dashboard");
  });

  it("refuses a later step before a status is chosen", async () => {
    const id = await newUser();
    await expect(save(id, 2, student)).rejects.toBeInstanceOf(ApiError);
    await expect(save(id, 3, goals)).rejects.toMatchObject({ status: 409, code: "onboarding_order" });
  });

  it("saves nothing for an invalid step", async () => {
    const id = await newUser();
    await save(id, 1, { status: "student" });
    await expect(save(id, 2, { ...student, graduationYear: 2040 })).rejects.toBeInstanceOf(ZodError);
    expect(await getProfile(id, db)).toMatchObject({ college: null, onboardingStep: 2 });
  });

  it("does not finish when the background no longer fits the status", async () => {
    const id = await newUser();
    await save(id, 1, { status: "student" });
    await save(id, 2, student);
    await save(id, 1, { status: "professional" }); // went back and switched
    await expect(save(id, 3, goals)).rejects.toMatchObject({ status: 409, code: "onboarding_incomplete" });
    const p = await getProfile(id, db);
    expect(p?.onboardingCompletedAt).toBeNull();
    expect(p?.targetRoles).toEqual(["Backend Engineer"]); // the step's own data is kept
    expect(resumeStep(p, NOW)).toBe(2);
  });

  it("clears fields that don't apply to the status", async () => {
    const id = await newUser();
    await save(id, 1, { status: "student" });
    await save(id, 2, student);
    await save(id, 1, { status: "professional" });
    await save(id, 2, professional);
    expect(await getProfile(id, db)).toMatchObject({ currentTitle: "Software Engineer", yearsExperience: 3, graduationYear: null });
  });

  it("only ever writes the given user's row", async () => {
    const a = await newUser();
    const b = await newUser();
    await save(a, 1, { status: "student" });
    await save(b, 1, { status: "professional" });
    await save(b, 2, professional);
    expect((await getProfile(a, db))?.status).toBe("student");
    expect((await getProfile(a, db))?.currentTitle).toBeNull();
    await saveProfile(a, { status: "student", ...student, ...goals }, { db, now: NOW });
    expect((await getProfile(b, db))?.targetRoles).toEqual([]);
  });

  it("settings save keeps onboarding state", async () => {
    const id = await newUser();
    await save(id, 1, { status: "student" });
    await save(id, 2, student);
    await save(id, 3, goals);
    await saveProfile(id, { status: "professional", ...professional, ...goals, targetRoles: ["Data Analyst"] }, { db, now: NOW });
    expect(await getProfile(id, db)).toMatchObject({ status: "professional", graduationYear: null, targetRoles: ["Data Analyst"], onboardingCompletedAt: NOW });
  });

  it("the profile is deleted with the user", async () => {
    const id = await newUser();
    await save(id, 1, { status: "student" });
    const { eq } = await import("drizzle-orm");
    await db.delete(schema.user).where(eq(schema.user.id, id));
    expect(await getProfile(id, db)).toBeNull();
  });
});
