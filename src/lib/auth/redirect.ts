/** Only same-site paths, so a crafted ?next= can't send someone to another site. */
export function safeNext(next: string | null | undefined, fallback = "/dashboard") {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}

/**
 * Where an emailed verification link returns to. The page there finishes the job:
 * signed in, it continues to `next`; an expired or used link gets a resend form.
 */
export function verifyCallback(next: string) {
  return `/verify-email?next=${encodeURIComponent(next)}`;
}
