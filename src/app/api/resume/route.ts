import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { ApiError, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { aiQuota } from "@/lib/guards";
import { analyzeResume } from "@/lib/ai/service";
import { extractResumeText, normalizeResumeText } from "@/lib/resume/extract";

export const maxDuration = 60;

export const POST = route(async (req) => {
  const user = await requireApiUser();
  // Before the file is read, because reading a PDF is heavy too.
  await aiQuota(user.id);
  const form = await req.formData().catch(() => {
    throw new ApiError(400, "invalid_form", "Send the resume as a file upload or pasted text.");
  });
  const file = form.get("file");
  const pasted = form.get("text");
  let content: string;
  let fileName: string | null = null;
  if (file instanceof File && file.size > 0) {
    content = await extractResumeText(file);
    fileName = file.name.slice(0, 255);
  } else if (typeof pasted === "string" && pasted.trim()) {
    content = normalizeResumeText(pasted);
  } else {
    throw new ApiError(400, "resume_missing", "Upload a PDF or paste your resume text.");
  }

  const { result, provider } = await analyzeResume(content, user);
  const db = await getDb();
  const analysis = await db.transaction(async (tx) => {
    const [resume] = await tx.insert(schema.resumes).values({ userId: user.id, fileName, content }).returning({ id: schema.resumes.id });
    const [row] = await tx
      .insert(schema.resumeAnalyses)
      .values({ userId: user.id, resumeId: resume!.id, overallScore: result.overallScore, result, provider })
      .returning();
    return row!;
  });
  return NextResponse.json({ analysis }, { status: 201 });
});
