import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REQUIRED_IN_PRODUCTION } from "@/lib/env-schema";

// `next build` imports every route without runtime secrets; the server must still
// refuse to start without them. npm run build:ci checks both against a real build.

const g = globalThis as { __db?: unknown; __auth?: unknown };

function productionEnv(phase?: string) {
  vi.resetModules();
  delete g.__db;
  delete g.__auth;
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PHASE", phase ?? "");
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  for (const name of REQUIRED_IN_PRODUCTION) vi.stubEnv(name, "");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  delete g.__db;
  delete g.__auth;
});

// Fresh module imports are slow when the whole suite runs in parallel.
describe("startup configuration", { timeout: 30_000 }, () => {
  it("lets next build import the database and auth modules with no secrets", async () => {
    productionEnv("phase-production-build");
    await expect(import("@/lib/db")).resolves.toBeDefined();
    await expect(import("@/lib/auth/session")).resolves.toBeDefined();
  });

  it("refuses to start a production server with no DATABASE_URL, listing every missing variable", async () => {
    productionEnv();
    const { register } = await import("@/instrumentation");
    const error = await register().then(() => null, (e: Error) => e);
    expect(error?.message).toMatch(/^Invalid environment configuration \(7 problems\)/);
    for (const name of REQUIRED_IN_PRODUCTION) expect(error?.message).toContain(`${name} is required in production`);
  });

  it("still refuses to connect if the startup check is bypassed", async () => {
    // Build-phase env parses without secrets; the database must not quietly fall back to PGlite.
    productionEnv("phase-production-build");
    const { getDb } = await import("@/lib/db");
    await expect(getDb()).rejects.toThrow("DATABASE_URL is required in production");
  });

  it("keeps build:ci's list of required variables in step with the env schema", () => {
    const script = readFileSync(path.join(process.cwd(), "scripts", "build-ci.mjs"), "utf8");
    const list = /const REQUIRED = (\[[^\]]*\]);/.exec(script)?.[1];
    expect(list && JSON.parse(list)).toEqual([...REQUIRED_IN_PRODUCTION]);
  });
});
