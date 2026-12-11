import { describe, expect, it } from "vitest";
import { resolveDbTarget } from "@/lib/db/target";
import { parseEnv } from "@/lib/env-schema";

const NEON = "postgresql://u:p@ep-cool-rain-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
const LOCAL_PG = "postgres://placemetric:placemetric@db:5432/placemetric";

describe("database target", () => {
  it("uses local PGlite in development even when DATABASE_URL is set", () => {
    expect(resolveDbTarget({ NODE_ENV: "development", DATABASE_URL: NEON })).toEqual({ kind: "pglite", persist: true });
    expect(resolveDbTarget({ NODE_ENV: "development", DATABASE_URL: NEON, DB_TARGET: "local" })).toEqual({ kind: "pglite", persist: true });
  });

  it("uses Neon in development only when DB_TARGET=remote", () => {
    expect(resolveDbTarget({ NODE_ENV: "development", DATABASE_URL: NEON, DB_TARGET: "remote" })).toMatchObject({ kind: "neon" });
  });

  it("uses an in-memory database for tests, whatever is configured", () => {
    expect(resolveDbTarget({ NODE_ENV: "test", DATABASE_URL: NEON, DB_TARGET: "remote" })).toEqual({ kind: "pglite", persist: false });
  });

  it("uses DATABASE_URL in production, with the Neon driver only for Neon hosts", () => {
    expect(resolveDbTarget({ NODE_ENV: "production", DATABASE_URL: NEON })).toMatchObject({ kind: "neon", host: "ep-cool-rain-123-pooler.ap-southeast-1.aws.neon.tech" });
    expect(resolveDbTarget({ NODE_ENV: "production", DATABASE_URL: LOCAL_PG })).toMatchObject({ kind: "postgres", host: "db" });
  });

  it("refuses DB_TARGET=remote without a connection string", () => {
    expect(() => resolveDbTarget({ NODE_ENV: "development", DB_TARGET: "remote" })).toThrow(/DATABASE_URL/);
    const r = parseEnv({ DB_TARGET: "remote" });
    expect(r.ok ? [] : r.issues).toEqual(["DB_TARGET is remote but DATABASE_URL is not set"]);
  });

  it("rejects an unknown DB_TARGET value", () => {
    expect(parseEnv({ DB_TARGET: "neon" }).ok).toBe(false);
  });
});
