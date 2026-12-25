import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { ZodError } from "zod";
import { getDb, schema } from "@/lib/db";
import { ApiError, route } from "@/lib/http";
import { getAuth } from "@/lib/auth/auth";
import { requireApiUser } from "@/lib/auth/session";
import { accountNameRequest } from "@/lib/ai/schemas";
import { deleteUserCounters } from "@/lib/limits";
import { fullProfile, saveProfile } from "@/lib/profile";

export const PATCH = route(async (req) => {
  const user = await requireApiUser();
  const body: unknown = await req.json().catch(() => {
    throw new ApiError(400, "invalid_json", "Request body must be valid JSON.");
  });
  // Validate the name and the profile together, so the form shows every field error at once.
  const name = accountNameRequest.safeParse(body);
  const profile = fullProfile().safeParse(body);
  if (!name.success || !profile.success) throw new ZodError([...(name.error?.issues ?? []), ...(profile.error?.issues ?? [])]);
  const db = await getDb();
  await db.update(schema.user).set({ name: name.data.name }).where(eq(schema.user.id, user.id));
  await saveProfile(user.id, profile.data, { db });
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
  await deleteUserCounters(db, user.id);
  const res = NextResponse.json({ ok: true });
  for (const cookie of signedOut.headers.getSetCookie()) res.headers.append("set-cookie", cookie);
  return res;
});
