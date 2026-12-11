import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { env } from "../env";
import { logger } from "../logger";
import * as schema from "./schema";
import { seedIfEmpty } from "./seed";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

async function connect(): Promise<Database> {
  if (env.DATABASE_URL) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const pool = new Pool({ connectionString: env.DATABASE_URL, max: 10, idleTimeoutMillis: 30_000 });
    const db = drizzle(pool, { schema });
    if (process.env.MIGRATE_ON_BOOT !== "false") await migrate(db, { migrationsFolder: MIGRATIONS });
    if (process.env.SEED_DEMO_DATA !== "false") await seedIfEmpty(db as unknown as Database);
    logger.info("db_connected", { driver: "postgres" });
    return db as unknown as Database;
  }
  // Zero-setup local development: embedded Postgres (WASM) persisted to ./.data
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dataDir = process.env.NODE_ENV === "test" ? undefined : path.join(process.cwd(), ".data", "pglite");
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  await seedIfEmpty(db as unknown as Database);
  logger.info("db_connected", { driver: "pglite", dataDir });
  return db as unknown as Database;
}

// Reuse one connection across hot reloads and route invocations.
const globalForDb = globalThis as unknown as { __db?: Promise<Database> };

export function getDb(): Promise<Database> {
  if (!globalForDb.__db) {
    globalForDb.__db = connect().catch((err) => {
      globalForDb.__db = undefined;
      throw err;
    });
  }
  return globalForDb.__db;
}

export { schema };
