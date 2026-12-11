import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { passwordRequest } from "@/lib/ai/schemas";
import { rateLimit } from "@/lib/rate-limit";

export const PATCH = route(async (req) => {
  const user = await requireApiUser();
  rateLimit(`password:${user.id}`, 5);
  const { currentPassword, newPassword } = await readJson(req, passwordRequest);
  if (!(await verifyPassword(currentPassword, user.passwordHash))) throw new ApiError(400, "wrong_password", "Your current password is incorrect.");
  const db = await getDb();
  await db.update(schema.users).set({ passwordHash: await hashPassword(newPassword) }).where(eq(schema.users.id, user.id));
  return NextResponse.json({ ok: true });
});
