"use client";
import { createAuthClient } from "better-auth/react";

/** Browser-side auth calls. Same origin, so no base URL; no provider keys ever reach here. */
export const authClient = createAuthClient();

/** Only same-site paths, so a crafted ?next= can't send someone to another site. */
export function safeNext(next: string | null | undefined, fallback = "/dashboard") {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}

/** Better Auth's error codes, in the words the forms show. */
export function authErrorMessage(error: { code?: string; message?: string; status?: number } | null | undefined) {
  switch (error?.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "That email and password don't match. Check them, or reset your password.";
    case "EMAIL_NOT_VERIFIED":
      return "Confirm your email first. We've sent you a new link.";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "An account with this email already exists. Sign in instead.";
    case "PASSWORD_TOO_SHORT":
      return "Use at least 8 characters.";
    case "PASSWORD_TOO_LONG":
      return "Use at most 128 characters.";
    case "INVALID_PASSWORD":
      return "Your current password is incorrect.";
    case "INVALID_TOKEN":
      return "This link has expired or was already used. Ask for a new one.";
  }
  if (error?.status === 429) return "Too many attempts. Wait a minute and try again.";
  return error?.message || "Something went wrong. Try again.";
}
