import "server-only";
import { formatEnvIssues, parseEnv } from "./env-schema";

const parsed = parseEnv(process.env);
if (!parsed.ok) throw new Error(formatEnvIssues(parsed.issues));

const raw = parsed.env;

export const env = {
  ...raw,
  // Production requires a real secret (enforced in env-schema); this keeps a fresh clone running locally.
  AUTH_SECRET: raw.AUTH_SECRET ?? "dev-only-insecure-secret-change-me-0123456789",
};
