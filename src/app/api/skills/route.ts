import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota, requireResume } from "@/lib/guards";
import { skillGap } from "@/lib/ai/service";
import { skillGapRequest } from "@/lib/ai/schemas";

export const maxDuration = 60;

export const POST = route(async (req) => {
  const user = await requireApiUser();
  const { targetRole } = await readJson(req, skillGapRequest);
  const resume = await requireResume(user.id);
  await aiQuota(user.id);
  const { result, provider } = await skillGap(resume.content, targetRole, user);
  const db = await getDb();
  const [report] = await db
    .insert(schema.skillGapReports)
    .values({ userId: user.id, targetRole: result.targetRole.slice(0, 120), readiness: result.readiness, result, provider })
    .returning();
  return NextResponse.json({ report }, { status: 201 });
});
