import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { idParam, type IdCtx } from "@/lib/guards";

export const PATCH = route<IdCtx>(async (req, ctx) => {
  const user = await requireApiUser();
  const id = await idParam(ctx);
  const { saved } = await readJson(req, z.object({ saved: z.boolean() }));
  const db = await getDb();
  const updated = await db.update(schema.ideas).set({ saved }).where(and(eq(schema.ideas.id, id), eq(schema.ideas.userId, user.id))).returning({ id: schema.ideas.id });
  if (!updated.length) throw new ApiError(404, "not_found", "That idea doesn't exist.");
  return NextResponse.json({ saved });
});
