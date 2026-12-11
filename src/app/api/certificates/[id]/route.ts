import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { idParam, type IdCtx } from "@/lib/guards";

export const DELETE = route<IdCtx>(async (_req, ctx) => {
  const user = await requireApiUser();
  const id = await idParam(ctx);
  const db = await getDb();
  const c = schema.certificates;
  const deleted = await db.delete(c).where(and(eq(c.id, id), eq(c.userId, user.id), eq(c.source, "external"))).returning({ id: c.id });
  if (!deleted.length) throw new ApiError(404, "not_found", "Only certificates you added yourself can be removed.");
  return NextResponse.json({ ok: true });
});
