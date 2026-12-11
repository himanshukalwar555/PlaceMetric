import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { ApiError, readJson, route } from "@/lib/http";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/guards";

const body = z.object({
  email: z.email("Enter a valid email address").transform((e) => e.toLowerCase()),
  password: z.string().min(1, "Enter your password"),
});

// Constant-time-ish path for unknown emails, so response timing doesn't reveal accounts.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword("unused-placeholder-password"));

export const POST = route(async (req) => {
  rateLimit(`login:${clientIp(req)}`, 10);
  const { email, password } = await readJson(req, body);
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  const ok = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !ok) throw new ApiError(401, "invalid_credentials", "That email and password don't match. Check them and try again.");
  await createSession(user);
  return NextResponse.json({ ok: true });
});
