import { describe, expect, it } from "vitest";
import { DEFAULT_GROQ_FALLBACK_MODEL, DEFAULT_NIM_MODEL, parseEnv, REQUIRED_IN_PRODUCTION, senderAddress } from "@/lib/env-schema";

const valid = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://u:p@ep-cool-rain-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
  DATABASE_URL_DIRECT: "postgresql://u:p@ep-cool-rain-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
  AUTH_SECRET: "x".repeat(48),
  BETTER_AUTH_URL: "https://placemetric.vercel.app",
  GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "GOCSPX-secret",
  RESEND_API_KEY: "re_123",
  EMAIL_FROM: "PlaceMetric <onboarding@resend.dev>",
  ADMIN_EMAILS: "Owner@Example.com, second@example.com",
};

const issuesFor = (overrides: Record<string, string | undefined>) => {
  const r = parseEnv({ ...valid, ...overrides });
  return r.ok ? [] : r.issues;
};

describe("environment validation", () => {
  it("accepts a complete production config and normalises admin emails", () => {
    const r = parseEnv(valid);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.env.ADMIN_EMAILS).toEqual(["owner@example.com", "second@example.com"]);
  });

  it("lets a fresh clone run in development with nothing set", () => {
    expect(parseEnv({}).ok).toBe(true);
  });

  it("lists every missing production variable at once", () => {
    const r = parseEnv({ NODE_ENV: "production" });
    expect(r.ok).toBe(false);
    if (!r.ok) for (const name of REQUIRED_IN_PRODUCTION) expect(r.issues.some((i) => i.startsWith(`${name} `))).toBe(true);
  });

  it("does not require runtime secrets during next build", () => {
    expect(parseEnv({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build" }).ok).toBe(true);
  });

  it("validates nothing during next build, so Vercel's [SENSITIVE] placeholders pass", () => {
    const placeholders = Object.fromEntries(Object.keys(valid).filter((k) => k !== "NODE_ENV").map((k) => [k, "[SENSITIVE]"]));
    const build = parseEnv({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build", ...placeholders, AI_RATE_LIMIT_PER_MINUTE: "[SENSITIVE]" });
    expect(build.ok).toBe(true);
    if (build.ok) expect(build.env.AI_RATE_LIMIT_PER_MINUTE).toBe(10);
    const strict = parseEnv({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build", ...placeholders }, { strict: true });
    expect(strict.ok).toBe(false);
  });

  it("treats blank values as missing", () => {
    expect(issuesFor({ AUTH_SECRET: "   " })).toEqual(["AUTH_SECRET is required in production"]);
  });

  it("catches the pooled Neon string pasted into DATABASE_URL_DIRECT", () => {
    expect(issuesFor({ DATABASE_URL_DIRECT: valid.DATABASE_URL })[0]).toMatch(/^DATABASE_URL_DIRECT .*pooled/);
  });

  it("rejects a non-Postgres connection string", () => {
    expect(issuesFor({ DATABASE_URL: "https://console.neon.tech/app/projects" })[0]).toMatch(/^DATABASE_URL must be a connection string/);
  });

  it("requires both halves of the Google client", () => {
    expect(issuesFor({ GOOGLE_CLIENT_SECRET: undefined })).toContain(
      "GOOGLE_CLIENT_SECRET is missing; Google sign-in needs both the client id and the client secret",
    );
  });

  it("flags values that look pasted into the wrong variable", () => {
    expect(issuesFor({ GOOGLE_CLIENT_ID: "GOCSPX-secret" })[0]).toMatch(/^GOOGLE_CLIENT_ID /);
    expect(issuesFor({ RESEND_API_KEY: "sk_live_123" })[0]).toMatch(/^RESEND_API_KEY /);
  });

  it("requires https and no path for the production auth URL", () => {
    expect(issuesFor({ BETTER_AUTH_URL: "http://placemetric.vercel.app" })[0]).toMatch(/https/);
    expect(issuesFor({ BETTER_AUTH_URL: "https://placemetric.vercel.app/api/auth" })[0]).toMatch(/no path/);
  });

  it("validates the sender and admin addresses", () => {
    expect(issuesFor({ EMAIL_FROM: "PlaceMetric" })[0]).toMatch(/^EMAIL_FROM /);
    expect(issuesFor({ ADMIN_EMAILS: "owner@example.com; other" })[0]).toMatch(/^ADMIN_EMAILS /);
  });

  it("reads the sender address from either format", () => {
    expect(senderAddress("PlaceMetric <onboarding@resend.dev>")).toBe("onboarding@resend.dev");
    expect(senderAddress("auth@placemetric.dev")).toBe("auth@placemetric.dev");
  });

  describe("AI providers", () => {
    it("defaults to the chain, a model for each provider and the per-user limits, also where a line is left blank", () => {
      const r = parseEnv({ ...valid, GROQ_MODEL: "", GROQ_FALLBACK_MODEL: "", NIM_MODEL: " ", NIM_BASE_URL: "", NIM_IN_PRODUCTION: "" });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.env.AI_PROVIDER).toBe("auto");
      expect(r.env.GROQ_MODEL).toBe("openai/gpt-oss-120b");
      expect(r.env.GROQ_FALLBACK_MODEL).toBe(DEFAULT_GROQ_FALLBACK_MODEL);
      expect(r.env.NIM_MODEL).toBe(DEFAULT_NIM_MODEL);
      expect(r.env.NIM_IN_PRODUCTION).toBe("false");
      expect(r.env.NIM_BASE_URL).toBe("https://integrate.api.nvidia.com/v1");
      expect(r.env.AI_DISABLED_PROVIDERS).toEqual([]);
      expect(r.env.AI_RATE_LIMIT_PER_MINUTE).toBe(10);
      expect(r.env.AI_DAILY_LIMIT).toBe(50);
    });

    it("accepts auto and offline only, so a leftover old provider name is caught", () => {
      expect(issuesFor({ AI_PROVIDER: "offline" })).toEqual([]);
      for (const old of ["anthropic", "openai", "mock"]) expect(issuesFor({ AI_PROVIDER: old }).some((i) => i.startsWith("AI_PROVIDER "))).toBe(true);
    });

    it("normalises AI_DISABLED_PROVIDERS and rejects unknown names", () => {
      const r = parseEnv({ ...valid, AI_DISABLED_PROVIDERS: " Groq-Primary , nim " });
      expect(r.ok && r.env.AI_DISABLED_PROVIDERS).toEqual(["groq-primary", "nim"]);
      expect(issuesFor({ AI_DISABLED_PROVIDERS: "groq-primary,openai" }).some((i) => i.startsWith("AI_DISABLED_PROVIDERS ") && i.includes("openai"))).toBe(true);
      // The old name, which could mean either Groq model.
      expect(issuesFor({ AI_DISABLED_PROVIDERS: "groq" }).some((i) => i.includes("groq-primary, groq-secondary, nim"))).toBe(true);
    });

    it("wants the Cloudflare account id and token together, and well formed", () => {
      const id = "0123456789abcdef".repeat(2);
      expect(issuesFor({ CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: "token" })).toEqual([]);
      expect(issuesFor({ CLOUDFLARE_ACCOUNT_ID: id })).toEqual([expect.stringMatching(/^CLOUDFLARE_API_TOKEN is missing/)]);
      expect(issuesFor({ CLOUDFLARE_API_TOKEN: "token" })).toEqual([expect.stringMatching(/^CLOUDFLARE_ACCOUNT_ID is missing/)]);
      expect(issuesFor({ CLOUDFLARE_ACCOUNT_ID: "my-account", CLOUDFLARE_API_TOKEN: "token" })).toEqual([expect.stringMatching(/^CLOUDFLARE_ACCOUNT_ID should be 32/)]);
      expect(issuesFor({ EMBEDDING_MODEL: "bge-m3" })).toEqual([expect.stringMatching(/^EMBEDDING_MODEL should start/)]);
    });

    it("reads EMBEDDINGS_DISABLED in any case, off by default, and refuses other words", () => {
      const read = (value?: string) => {
        const r = parseEnv({ ...valid, EMBEDDINGS_DISABLED: value });
        return r.ok && r.env.EMBEDDINGS_DISABLED;
      };
      expect([read(), read(""), read("false"), read(" True ")]).toEqual(["false", "false", "false", "true"]);
      expect(issuesFor({ EMBEDDINGS_DISABLED: "yes" })).toEqual([expect.stringMatching(/^EMBEDDINGS_DISABLED /)]);
    });

    it("flags keys pasted into the wrong variable", () => {
      const issues = issuesFor({ GROQ_API_KEY: "nvapi-abc", NVIDIA_API_KEY: "gsk_abc" });
      expect(issues.some((i) => i.startsWith("GROQ_API_KEY "))).toBe(true);
      expect(issues.some((i) => i.startsWith("NVIDIA_API_KEY "))).toBe(true);
      expect(issuesFor({ GROQ_API_KEY: "gsk_abc", NVIDIA_API_KEY: "nvapi-abc" })).toEqual([]);
    });

    it("needs an https base URL for NIM", () => {
      expect(issuesFor({ NIM_BASE_URL: "http://integrate.api.nvidia.com/v1" }).some((i) => i.startsWith("NIM_BASE_URL "))).toBe(true);
      expect(issuesFor({ NIM_BASE_URL: "not a url" }).some((i) => i.startsWith("NIM_BASE_URL "))).toBe(true);
    });

    it("lets [SENSITIVE] AI keys through next build", () => {
      const r = parseEnv({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build", GROQ_API_KEY: "[SENSITIVE]", NVIDIA_API_KEY: "[SENSITIVE]", AI_DAILY_LIMIT: "[SENSITIVE]" });
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.env.AI_DAILY_LIMIT).toBe(50);
    });
  });
});
