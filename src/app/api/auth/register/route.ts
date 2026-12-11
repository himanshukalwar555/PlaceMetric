import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/guards";

const body = z.object({
  name: z.string().trim().min(2, "Enter your full name").max(120),
  email: z.email("Enter a valid email address").transform((e) => e.toLowerCase()),
  password: z.string().min(8, "Use at least 8 characters for your password").max(128),
});

export const POST = route(async (req) => {
  rateLimit(`register:${clientIp(req)}`, 5);
  const { name, email, password } = await readJson(req, body);
  const db = await getDb();
  const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (exists) throw new ApiError(409, "email_taken", "An account with this email already exists. Sign in instead.");
  const [user] = await db.insert(schema.users).values({ name, email, passwordHash: await hashPassword(password) }).returning();
  await createSession(user!);
  return NextResponse.json({ ok: true }, { status: 201 });
});
