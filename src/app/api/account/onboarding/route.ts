import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { saveOnboardingStep } from "@/lib/profile";

const body = z.object({ step: z.union([z.literal(1), z.literal(2), z.literal(3)]), data: z.record(z.string(), z.unknown()) });

/** Saves one onboarding step for the signed-in user. Field errors come back as 400 with `fields`. */
export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { step, data } = await readJson(req, body);
  return NextResponse.json(await saveOnboardingStep(user.id, step, data));
});
