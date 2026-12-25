import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota, requireResume } from "@/lib/guards";
import { careerInsights } from "@/lib/ai/service";
import { getProfile } from "@/lib/profile";

export const maxDuration = 60;

export const POST = route(async () => {
  const user = await requireApiUser();
  const resume = await requireResume(user.id);
  await aiQuota(user.id);
  const { result, provider } = await careerInsights(resume.content, await getProfile(user.id), user);
  const db = await getDb();
  const [row] = await db.insert(schema.careerInsights).values({ userId: user.id, result, provider }).returning();
  return NextResponse.json({ insights: row }, { status: 201 });
});
