import "server-only";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().optional().transform((v) => (v ? v : undefined)),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters").optional(),
  AI_PROVIDER: z.enum(["auto", "anthropic", "openai", "mock"]).default("auto"),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().optional(),
  AI_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
}

const raw = parsed.data;

if (raw.NODE_ENV === "production" && !raw.AUTH_SECRET && process.env.NEXT_PHASE !== "phase-production-build") {
  throw new Error("AUTH_SECRET is required in production");
}

export const env = {
  ...raw,
  AUTH_SECRET: raw.AUTH_SECRET ?? "dev-only-insecure-secret-change-me-0123456789",
};
