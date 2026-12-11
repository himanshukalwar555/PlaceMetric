export type Role = "user" | "admin";

/** Admins are whoever ADMIN_EMAILS lists (already lowercased by env validation). */
export function roleFor(email: string, adminEmails: readonly string[]): Role {
  return adminEmails.includes(email.trim().toLowerCase()) ? "admin" : "user";
}
