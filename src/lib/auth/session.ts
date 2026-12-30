import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { ApiError } from "../http";
import { getDb, schema } from "../db";
import { getAuth } from "./auth";

/** The Better Auth session for this request, checked against the database. */
export const getSession = cache(async () => {
  // Read the request first: during `next build` this marks the page dynamic before
  // anything connects to the database, so no page is prerendered from build-time data.
  const requestHeaders = await headers();
  const auth = await getAuth();
  return auth.api.getSession({ headers: requestHeaders });
});

/** The signed-in user's full row, or null. */
export const getCurrentUser = cache(async () => {
  const session = await getSession();
  if (!session) return null;
  const db = await getDb();
  const [user] = await db.select().from(schema.user).where(eq(schema.user.id, session.user.id)).limit(1);
  return user ?? null;
});

/** For pages: the signed-in user, or a redirect to sign in. */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** For API routes: the signed-in user, or a 401. */
export async function requireApiUser() {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "unauthorized", "Sign in to continue.");
  return user;
}

/** For admin pages. Everybody else gets a 404, signed in or not, so that nothing shows that the page exists. */
export async function requireAdmin() {
  const user = await getCurrentUser();
  if (user?.role !== "admin") notFound();
  return user;
}
