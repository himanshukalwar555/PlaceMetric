import { z } from "zod";

/**
 * Environment validation without framework imports, so the app, `npm run doctor`
 * and the tests all apply the same rules. Every problem is collected and reported
 * together, naming the variable and the likely fix.
 */

const text = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
/** Chosen after npm run ai:probe on 2026-12-26. qwen/qwen3.8-27b had more valid outputs, but its free plan allows only 1,000 output tokens a minute. */
export const DEFAULT_GROQ_FALLBACK_MODEL = "openai/gpt-oss-20b";
/** Chosen with npm run ai:probe on 2026-12-25. NVIDIA retires models: doctor fails once this one is no longer listed. */
export const DEFAULT_NIM_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b";
/** Chosen with npm run embed:probe on 2026-12-27. Vectors of two models cannot be compared: another model means embedding everything again. */
export const DEFAULT_EMBEDDING_MODEL = "@cf/qwen/qwen3-embedding-0.6b";

const raw = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PHASE: text,

  DATABASE_URL: text,
  DATABASE_URL_DIRECT: text,
  // Development only: "remote" opts in to DATABASE_URL (npm run dev:neon); otherwise local PGlite.
  DB_TARGET: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.enum(["local", "remote"]).optional()),

  AUTH_SECRET: text,
  BETTER_AUTH_URL: text,
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  RESEND_API_KEY: text,
  EMAIL_FROM: text,
  ADMIN_EMAILS: text,

  // "offline" forces the built-in engine; "auto" runs the provider chain (two Groq models, then offline).
  AI_PROVIDER: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.enum(["auto", "offline"]).default("auto")),
  // Comma-separated providers to skip without removing their keys, such as "groq-primary" or "groq-primary,groq-secondary".
  AI_DISABLED_PROVIDERS: text,
  GROQ_API_KEY: text,
  GROQ_MODEL: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().default(DEFAULT_GROQ_MODEL)),
  // Asked when GROQ_MODEL gives no usable answer. Groq's rate limits are per model, so it has its own.
  GROQ_FALLBACK_MODEL: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().default(DEFAULT_GROQ_FALLBACK_MODEL)),
  // For local tests with invented data only: NVIDIA's trial terms allow neither production use nor personal data.
  NVIDIA_API_KEY: text,
  NIM_MODEL: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().default(DEFAULT_NIM_MODEL)),
  NIM_BASE_URL: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().default("https://integrate.api.nvidia.com/v1")),
  // In production NIM stays off, even with a key, unless this is "true".
  NIM_IN_PRODUCTION: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toLowerCase() : undefined), z.enum(["true", "false"]).default("false")),
  AI_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
  AI_DAILY_LIMIT: z.coerce.number().int().positive().default(50),

  // Cloudflare Workers AI, for embeddings only. Without it, search uses keywords.
  CLOUDFLARE_ACCOUNT_ID: text,
  CLOUDFLARE_API_TOKEN: text,
  EMBEDDING_MODEL: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().default(DEFAULT_EMBEDDING_MODEL)),

  // "true" makes the app search and match as if Cloudflare were down, without removing the keys. The syncs ignore it.
  EMBEDDINGS_DISABLED: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim().toLowerCase() : undefined), z.enum(["true", "false"]).default("false")),

  // Job sync only (GitHub Actions and local scripts); never set in Vercel.
  JSEARCH_API_KEY: text,
});

/** The places in the chain, in order. The two Groq ones differ only in the model. */
export const AI_PROVIDERS = ["groq-primary", "groq-secondary", "nim"] as const;
export type AIProviderName = (typeof AI_PROVIDERS)[number];

/** Variables the deployed app cannot run without. */
export const REQUIRED_IN_PRODUCTION = [
  "DATABASE_URL",
  "AUTH_SECRET",
  "BETTER_AUTH_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
] as const;

const EMAIL = /^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$/;
const FROM = /^(?:[^<>]+<\s*([^<>\s]+)\s*>|([^<>\s]+))$/;

export function isNeonPooledUrl(url: string) {
  try {
    return new URL(url).hostname.includes("-pooler.");
  } catch {
    return false;
  }
}

/** The address part of EMAIL_FROM, from either `a@b.c` or `Name <a@b.c>`. */
export function senderAddress(from: string) {
  const m = FROM.exec(from);
  const address = m?.[1] ?? m?.[2];
  return address && EMAIL.test(address) ? address : null;
}

const list = (v: string | undefined) => v?.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean) ?? [];

const normalise = <T extends z.infer<typeof raw>>(e: T) => ({
  ...e,
  ADMIN_EMAILS: list(e.ADMIN_EMAILS),
  AI_DISABLED_PROVIDERS: list(e.AI_DISABLED_PROVIDERS).filter((p): p is AIProviderName => (AI_PROVIDERS as readonly string[]).includes(p)),
});

const schema = raw
  .superRefine((e, ctx) => {
    const issue = (name: string, message: string) => ctx.addIssue({ code: "custom", path: [name], message });

    for (const name of ["DATABASE_URL", "DATABASE_URL_DIRECT"] as const) {
      const v = e[name];
      if (v && !/^postgres(ql)?:\/\/[^/]+/.test(v)) issue(name, "must be a connection string starting with postgres:// or postgresql://");
    }
    if (e.DATABASE_URL_DIRECT && isNeonPooledUrl(e.DATABASE_URL_DIRECT)) {
      issue("DATABASE_URL_DIRECT", "is Neon's pooled connection string (host contains -pooler). Use the direct one; migrations need it.");
    }

    if (e.DB_TARGET === "remote" && !e.DATABASE_URL) issue("DB_TARGET", "is remote but DATABASE_URL is not set");

    if (e.AUTH_SECRET && e.AUTH_SECRET.length < 32) issue("AUTH_SECRET", "must be at least 32 characters. Generate one with: openssl rand -base64 48");

    if (e.BETTER_AUTH_URL) {
      let url: URL | null = null;
      try {
        url = new URL(e.BETTER_AUTH_URL);
      } catch {
        issue("BETTER_AUTH_URL", "must be a full URL, such as http://localhost:3000");
      }
      if (url && url.pathname !== "/") issue("BETTER_AUTH_URL", "must be the site's base URL with no path, such as https://placemetric.vercel.app");
      if (url && e.NODE_ENV === "production" && url.protocol !== "https:" && url.hostname !== "localhost") {
        issue("BETTER_AUTH_URL", "must use https:// in production");
      }
    }

    if (!!e.GOOGLE_CLIENT_ID !== !!e.GOOGLE_CLIENT_SECRET) {
      issue(e.GOOGLE_CLIENT_ID ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID", "is missing; Google sign-in needs both the client id and the client secret");
    }
    if (e.GOOGLE_CLIENT_ID && !e.GOOGLE_CLIENT_ID.endsWith(".apps.googleusercontent.com")) {
      issue("GOOGLE_CLIENT_ID", "should end in .apps.googleusercontent.com; check you copied the client id, not the project id or secret");
    }

    if (e.RESEND_API_KEY && !e.RESEND_API_KEY.startsWith("re_")) issue("RESEND_API_KEY", "should start with re_; copy it from resend.com/api-keys");
    if (e.RESEND_API_KEY && !e.EMAIL_FROM) issue("EMAIL_FROM", "is missing; set the sender, such as PlaceMetric <onboarding@resend.dev>");
    if (e.EMAIL_FROM && !senderAddress(e.EMAIL_FROM)) issue("EMAIL_FROM", "must be an address or Name <address>, such as PlaceMetric <onboarding@resend.dev>");

    for (const a of e.ADMIN_EMAILS?.split(",").map((s) => s.trim()).filter(Boolean) ?? []) {
      if (!EMAIL.test(a)) issue("ADMIN_EMAILS", `"${a}" is not an email address; use a comma-separated list`);
    }

    for (const p of list(e.AI_DISABLED_PROVIDERS)) {
      if (!(AI_PROVIDERS as readonly string[]).includes(p)) issue("AI_DISABLED_PROVIDERS", `"${p}" is not a provider; use a comma-separated list of ${AI_PROVIDERS.join(", ")}`);
    }
    if (e.GROQ_API_KEY && !e.GROQ_API_KEY.startsWith("gsk_")) issue("GROQ_API_KEY", "should start with gsk_; copy it from console.groq.com/keys");
    if (e.NVIDIA_API_KEY && !e.NVIDIA_API_KEY.startsWith("nvapi-")) issue("NVIDIA_API_KEY", "should start with nvapi-; copy it from build.nvidia.com");
    try {
      if (new URL(e.NIM_BASE_URL).protocol !== "https:") issue("NIM_BASE_URL", "must use https://");
    } catch {
      issue("NIM_BASE_URL", "must be a full URL, such as https://integrate.api.nvidia.com/v1");
    }

    if (!!e.CLOUDFLARE_ACCOUNT_ID !== !!e.CLOUDFLARE_API_TOKEN) {
      issue(e.CLOUDFLARE_ACCOUNT_ID ? "CLOUDFLARE_API_TOKEN" : "CLOUDFLARE_ACCOUNT_ID", "is missing; embeddings need both the account id and the API token");
    }
    if (e.CLOUDFLARE_ACCOUNT_ID && !/^[0-9a-f]{32}$/.test(e.CLOUDFLARE_ACCOUNT_ID)) issue("CLOUDFLARE_ACCOUNT_ID", "should be 32 characters, 0-9 and a-f; copy it from the Workers AI page of the Cloudflare dashboard");
    if (!e.EMBEDDING_MODEL.startsWith("@cf/")) issue("EMBEDDING_MODEL", "should start with @cf/, such as @cf/qwen/qwen3-embedding-0.6b");

    if (e.NODE_ENV === "production") {
      for (const name of REQUIRED_IN_PRODUCTION) if (!e[name]) issue(name, "is required in production");
    }
  })
  .transform(normalise);

export type Env = z.infer<typeof schema>;

export type EnvResult = { ok: true; env: Env } | { ok: false; issues: string[] };

export const isBuildPhase = (source: Record<string, string | undefined>) => source.NEXT_PHASE === "phase-production-build";

/**
 * `next build` evaluates server modules to collect page data, with no runtime
 * secrets (CI) or with placeholders (Vercel hands Sensitive variables to
 * `vercel pull` as "[SENSITIVE]"). Nothing is validated then: values are read as
 * they are, and any that do not even have the right type fall back to defaults.
 * The server validates strictly at start (src/instrumentation.ts) and again on
 * first use of the database and auth (`strict`), whatever NEXT_PHASE says.
 */
function readWithoutValidation(source: Record<string, string | undefined>): Env {
  const copy = { ...source };
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = raw.safeParse(copy);
    if (r.success) return normalise(r.data);
    for (const i of r.error.issues) delete copy[String(i.path[0])];
  }
  return normalise(raw.parse({}));
}

export function parseEnv(source: Record<string, string | undefined>, options: { strict?: boolean } = {}): EnvResult {
  if (!options.strict && isBuildPhase(source)) return { ok: true, env: readWithoutValidation(source) };
  const r = schema.safeParse(source);
  if (r.success) return { ok: true, env: r.data };
  return { ok: false, issues: r.error.issues.map((i) => `${i.path.join(".") || "env"} ${i.message}`) };
}

export function formatEnvIssues(issues: string[]) {
  return `Invalid environment configuration (${issues.length} problem${issues.length === 1 ? "" : "s"}):\n${issues.map((i) => `  - ${i}`).join("\n")}`;
}
