import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { env } from "../env";
import { ApiError } from "../http";
import { getDb, schema } from "../db";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession, verifySession, type SessionPayload } from "./token";

export async function createSession(user: { id: string; email: string; name: string }) {
  const token = await signSession({ sub: user.id, email: user.email, name: user.name }, env.AUTH_SECRET);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export const getSession = cache(async (): Promise<SessionPayload | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(token, env.AUTH_SECRET);
});

/** Loads the signed-in user from the database; the JWT alone is not trusted for existence. */
export const getCurrentUser = cache(async () => {
  const session = await getSession();
  if (!session) return null;
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, session.sub)).limit(1);
  return user ?? null;
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    // A valid token for a user that no longer exists must be cleared, or middleware
    // would keep redirecting /login back to the app.
    redirect((await getSession()) ? "/api/auth/logout" : "/login");
  }
  return user;
}

export async function requireApiUser() {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "unauthorized", "Sign in to continue.");
  return user;
}
