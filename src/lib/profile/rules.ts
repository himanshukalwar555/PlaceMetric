/**
 * Profile validation and onboarding routing. Pure (no database, no server-only
 * imports) so the same rules run in the API, the pages and the tests.
 */
import { z } from "zod";
import { ROLES } from "../analysis/taxonomy";

export const ROLE_OPTIONS = ROLES.map((r) => r.title) as [string, ...string[]];
/** The cities job sync covers, plus remote work. */
export const LOCATION_OPTIONS = ["Bengaluru", "Hyderabad", "Pune", "Chennai", "Delhi NCR", "Mumbai", "Remote"] as const;
export const MAX_TARGET_ROLES = 3;
export const ONBOARDING_STEPS = 3;
export const MAX_YEARS_EXPERIENCE = 50;

export type CareerStatus = "student" | "professional";
export type OnboardingStep = 1 | 2 | 3;

/** Graduation years offered and accepted: ten years back through six ahead (UTC year). */
export function graduationYearRange(now = new Date()) {
  const year = now.getUTCFullYear();
  return { min: year - 10, max: year + 6 };
}

export function graduationYears(now = new Date()) {
  const { min, max } = graduationYearRange(now);
  return Array.from({ length: max - min + 1 }, (_, i) => max - i);
}

// ── Field schemas ───────────────────────────────────────

/** Empty strings and nulls count as "not given", so required fields get their own message. */
const blankToUndefined = (v: unknown) => (v === null || (typeof v === "string" && v.trim() === "") ? undefined : v);

const requiredText = (label: string, max: number, missing: string) =>
  z.preprocess(blankToUndefined, z.string({ error: missing }).trim().max(max, `${label} must be ${max} characters or fewer`));

const optionalText = (label: string, max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max, `${label} must be ${max} characters or fewer`).optional()).transform((v) => v ?? null);

const wholeNumber = (missing: string, notNumber: string) =>
  z.preprocess(
    (v) => {
      const b = blankToUndefined(v);
      return typeof b === "string" ? Number(b.trim()) : b;
    },
    z.number({ error: (iss) => (iss.input === undefined ? missing : notNumber) }).int(notNumber),
  );

function graduationYearField(now: Date) {
  const { min, max } = graduationYearRange(now);
  const range = `Graduation year must be between ${min} and ${max}`;
  return wholeNumber("Choose your graduation year", "Choose a year from the list").pipe(z.number().min(min, range).max(max, range));
}

const yearsExperienceField = wholeNumber("Enter your years of experience", "Enter whole years, such as 2").pipe(
  z.number().min(0, "Years of experience can't be negative").max(MAX_YEARS_EXPERIENCE, `Enter ${MAX_YEARS_EXPERIENCE} or fewer years`),
);

const dedupe = (v: unknown) => (Array.isArray(v) ? [...new Set(v)] : v);

const targetRolesField = z.preprocess(
  dedupe,
  z
    .array(z.enum(ROLE_OPTIONS, { error: "Choose roles from the list" }), { error: "Choose at least one target role" })
    .min(1, "Choose at least one target role")
    .max(MAX_TARGET_ROLES, "Choose up to three target roles"),
);

const locationsField = z.preprocess(
  dedupe,
  z
    .array(z.enum(LOCATION_OPTIONS, { error: "Choose locations from the list" }), { error: "Choose at least one location" })
    .min(1, "Choose at least one location"),
);

// ── Step schemas ────────────────────────────────────────

export const statusStep = z.object({
  status: z.enum(["student", "professional"], { error: "Choose whether you're a student or working" }),
});

export function studentBackground(now = new Date()) {
  return z.object({
    college: requiredText("College", 200, "Enter your college or university"),
    degree: requiredText("Degree", 120, "Enter your degree, such as B.Tech Computer Science"),
    graduationYear: graduationYearField(now),
  });
}

export const professionalBackground = z.object({
  currentTitle: requiredText("Job title", 120, "Enter your current job title"),
  yearsExperience: yearsExperienceField,
  college: optionalText("College", 200),
  degree: optionalText("Degree", 120),
});

export function backgroundStep(status: CareerStatus, now = new Date()) {
  return status === "student" ? studentBackground(now) : professionalBackground;
}

export const goalsStep = z.object({ targetRoles: targetRolesField, preferredLocations: locationsField });

/** The whole profile, as settings saves it and as onboarding checks it before finishing. */
export function fullProfile(now = new Date()) {
  return z.discriminatedUnion(
    "status",
    [
      z.object({ status: z.literal("student"), ...studentBackground(now).shape, ...goalsStep.shape }),
      z.object({ status: z.literal("professional"), ...professionalBackground.shape, ...goalsStep.shape }),
    ],
    { error: "Choose whether you're a student or working" },
  );
}
export type FullProfile = z.infer<ReturnType<typeof fullProfile>>;

/** Background columns for a status. Fields that don't apply to it are cleared. */
export function backgroundColumns(data: z.infer<ReturnType<typeof studentBackground>> | z.infer<typeof professionalBackground>) {
  if ("graduationYear" in data) {
    return { college: data.college, degree: data.degree, graduationYear: data.graduationYear, currentTitle: null, yearsExperience: null };
  }
  return { college: data.college, degree: data.degree, graduationYear: null, currentTitle: data.currentTitle, yearsExperience: data.yearsExperience };
}

// ── Onboarding routing ──────────────────────────────────

export type ProfileState = {
  status: CareerStatus | null;
  college: string | null;
  degree: string | null;
  graduationYear: number | null;
  currentTitle: string | null;
  yearsExperience: number | null;
  targetRoles: string[];
  preferredLocations: string[];
  onboardingStep: number;
  onboardingCompletedAt: Date | null;
};

export function isOnboarded(p: Pick<ProfileState, "onboardingCompletedAt"> | null) {
  return !!p?.onboardingCompletedAt;
}

/**
 * The step to show: the saved step, but never past an earlier step that is no
 * longer valid (no status yet, or the status changed and the background no longer fits it).
 */
export function resumeStep(p: ProfileState | null, now = new Date()): OnboardingStep {
  if (!p || !statusStep.safeParse(p).success || !p.status) return 1;
  if (p.onboardingStep >= 2 && !backgroundStep(p.status, now).safeParse(p).success) return 2;
  return Math.min(Math.max(p.onboardingStep, 1), ONBOARDING_STEPS) as OnboardingStep;
}

/**
 * Where a request should go instead, or null to render it. The app sends anyone
 * not yet onboarded to /onboarding; /onboarding sends anyone onboarded to /dashboard.
 * For any profile at most one side redirects, so the two can never loop.
 */
export function onboardingRedirect(p: Pick<ProfileState, "onboardingCompletedAt"> | null, area: "app" | "onboarding"): string | null {
  if (area === "app") return isOnboarded(p) ? null : "/onboarding";
  return isOnboarded(p) ? "/dashboard" : null;
}
