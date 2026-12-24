import "server-only";
import { formatEnvIssues, parseEnv } from "./env-schema";

// Strict everywhere except `next build`, which validates nothing (see parseEnv).
const parsed = parseEnv(process.env);
if (!parsed.ok) throw new Error(formatEnvIssues(parsed.issues));

const raw = parsed.env;

export const env = {
  ...raw,
  // Production requires a real secret (enforced in env-schema); this keeps a fresh clone running locally.
  AUTH_SECRET: raw.AUTH_SECRET ?? "dev-only-insecure-secret-change-me-0123456789",
};

let checked = false;

/**
 * Strict validation, ignoring the build phase. Called before the database and auth
 * are first used, so a server that skipped the startup check (or still carries
 * NEXT_PHASE from a build) never connects with placeholder or missing secrets.
 */
export function assertValidEnv() {
  if (checked) return;
  const r = parseEnv(process.env, { strict: true });
  if (!r.ok) throw new Error(formatEnvIssues(r.issues));
  checked = true;
}
