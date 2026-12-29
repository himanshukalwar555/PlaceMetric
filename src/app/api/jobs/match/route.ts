import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota, requireResume } from "@/lib/guards";
import { jobMatch } from "@/lib/ai/service";
import { jobMatchRequest } from "@/lib/ai/schemas";
import { sourcesById } from "@/lib/knowledge/context";

export const maxDuration = 60;

export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { jobDescription } = await readJson(req, jobMatchRequest);
  const resume = await requireResume(user.id);
  await aiQuota(user.id);
  const { result, provider } = await jobMatch(resume.content, jobDescription, user);
  const db = await getDb();
  const [row] = await db
    .insert(schema.jobMatches)
    .values({ userId: user.id, jobTitle: result.jobTitle.slice(0, 200), company: result.company?.slice(0, 200), matchScore: result.matchScore, result, provider })
    .returning();
  return NextResponse.json({ match: row, sources: await sourcesById(result.resources?.map((r) => r.resource) ?? []) }, { status: 201 });
});
