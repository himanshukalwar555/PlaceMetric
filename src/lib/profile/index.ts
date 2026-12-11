import "server-only";
import { eq } from "drizzle-orm";
import { ApiError } from "../http";
import { getDb, schema, type Database } from "../db";
import type { Profile } from "../db/schema";
import { backgroundColumns, backgroundStep, fullProfile, goalsStep, ONBOARDING_STEPS, statusStep, type OnboardingStep } from "./rules";

export * from "./rules";

const p = schema.profiles;

/** The user's profile, or null before onboarding saves anything. */
export async function getProfile(userId: string, db?: Database): Promise<Profile | null> {
  const d = db ?? (await getDb());
  const [row] = await d.select().from(p).where(eq(p.userId, userId)).limit(1);
  return row ?? null;
}

async function upsert(db: Database, userId: string, values: Partial<typeof p.$inferInsert>) {
  await db
    .insert(p)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: p.userId, set: values });
}

export type StepResult = { done: false; nextStep: OnboardingStep } | { done: true };

/**
 * Validates and saves one onboarding step, then moves the saved step on. The last
 * step also checks the whole profile and, if it holds, marks onboarding complete.
 * Throws ZodError (field errors) or ApiError (steps out of order).
 */
export async function saveOnboardingStep(userId: string, step: OnboardingStep, input: unknown, opts: { db?: Database; now?: Date } = {}): Promise<StepResult> {
  const db = opts.db ?? (await getDb());
  const now = opts.now ?? new Date();
  const current = await getProfile(userId, db);
  const advance = (n: number) => Math.max(current?.onboardingStep ?? 1, Math.min(n, ONBOARDING_STEPS));

  if (step === 1) {
    const { status } = statusStep.parse(input);
    await upsert(db, userId, { status, onboardingStep: advance(2) });
    return { done: false, nextStep: 2 };
  }

  if (!current?.status) throw new ApiError(409, "onboarding_order", "Choose whether you're a student or working first.");

  if (step === 2) {
    const data = backgroundStep(current.status, now).parse(input);
    await upsert(db, userId, { ...backgroundColumns(data), onboardingStep: advance(3) });
    return { done: false, nextStep: 3 };
  }

  const goals = goalsStep.parse(input);
  await upsert(db, userId, { ...goals, onboardingStep: ONBOARDING_STEPS });
  if (!fullProfile(now).safeParse({ ...current, ...goals }).success) {
    throw new ApiError(409, "onboarding_incomplete", "Some of your background details need another look. Go back a step to check them.");
  }
  await db.update(p).set({ onboardingCompletedAt: now }).where(eq(p.userId, userId));
  return { done: true };
}

/** Saves the whole profile from settings. Onboarding state is left as it is. */
export async function saveProfile(userId: string, input: unknown, opts: { db?: Database; now?: Date } = {}) {
  const db = opts.db ?? (await getDb());
  const data = fullProfile(opts.now ?? new Date()).parse(input);
  await upsert(db, userId, {
    status: data.status,
    ...backgroundColumns(data),
    targetRoles: data.targetRoles,
    preferredLocations: data.preferredLocations,
  });
}
