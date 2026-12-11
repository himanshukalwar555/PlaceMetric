import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { destroySession, requireApiUser } from "@/lib/auth/session";
import { profileRequest } from "@/lib/ai/schemas";

const orNull = <T,>(v: T | "" | undefined) => (v === "" || v === undefined ? null : v);

export const PATCH = route(async (req) => {
  const user = await requireApiUser();
  const b = await readJson(req, profileRequest);
  const db = await getDb();
  await db
    .update(schema.users)
    .set({
      name: b.name,
      targetRole: orNull(b.targetRole),
      experience: b.experience,
      college: orNull(b.college),
      branch: orNull(b.branch),
      cgpa: orNull(b.cgpa),
      graduationYear: orNull(b.graduationYear),
    })
    .where(eq(schema.users.id, user.id));
  return NextResponse.json({ ok: true });
});

export const DELETE = route(async () => {
  const user = await requireApiUser();
  const db = await getDb();
  await db.delete(schema.users).where(eq(schema.users.id, user.id));
  await destroySession();
  return NextResponse.json({ ok: true });
});
