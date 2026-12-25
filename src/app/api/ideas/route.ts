import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota } from "@/lib/guards";
import { ideasRequest } from "@/lib/ai/schemas";
import { generateIdeas } from "@/lib/ai/service";
import { latestResume } from "@/lib/data";

export const maxDuration = 60;

export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { interest, difficulty } = await readJson(req, ideasRequest);
  await aiQuota(user.id);
  const resume = await latestResume(user.id);
  const { ideas } = await generateIdeas(resume?.content ?? "", interest, difficulty, user);
  const db = await getDb();
  const rows = await db.insert(schema.ideas).values(ideas.map((idea) => ({ userId: user.id, idea }))).returning();
  return NextResponse.json({ ideas: rows }, { status: 201 });
});
