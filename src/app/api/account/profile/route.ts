import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { getAuth } from "@/lib/auth/auth";
import { requireApiUser } from "@/lib/auth/session";
import { profileRequest } from "@/lib/ai/schemas";

const orNull = <T,>(v: T | "" | undefined) => (v === "" || v === undefined ? null : v);

export const PATCH = route(async (req) => {
  const user = await requireApiUser();
  const b = await readJson(req, profileRequest);
  const db = await getDb();
  await db
    .update(schema.user)
    .set({
      name: b.name,
      targetRole: orNull(b.targetRole),
      experience: b.experience,
      college: orNull(b.college),
      graduationYear: orNull(b.graduationYear),
    })
    .where(eq(schema.user.id, user.id));
  return NextResponse.json({ ok: true });
});

export const DELETE = route(async () => {
  const user = await requireApiUser();
  // Sign out first so the response clears the session cookie; deleting the user
  // then cascades to its sessions, accounts and every user-owned row.
  const auth = await getAuth();
  const signedOut = await auth.api.signOut({ headers: await headers(), returnHeaders: true });
  const db = await getDb();
  await db.delete(schema.user).where(eq(schema.user.id, user.id));
  const res = NextResponse.json({ ok: true });
  for (const cookie of signedOut.headers.getSetCookie()) res.headers.append("set-cookie", cookie);
  return res;
});
