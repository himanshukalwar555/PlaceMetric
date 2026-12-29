import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { assertValidEnv, env } from "../env";
import { logger } from "../logger";
import * as schema from "./schema";
import { seedIfEmpty } from "./seed";
import { resolveDbTarget, type DbTarget } from "./target";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

/**
 * Resolved on first connection, not at import: `next build` imports every route to
 * collect page data, and CI builds without runtime secrets. A production server with
 * no DATABASE_URL still refuses to start (src/instrumentation.ts validates the whole
 * environment first), and this validates again on first use, so a bypassed check or
 * build-time placeholders such as "[SENSITIVE]" never reach a connection.
 */
function dbTarget(): DbTarget {
  assertValidEnv();
  return resolveDbTarget(env);
}

/**
 * Remote databases (Neon, or any Postgres) are never migrated or seeded here:
 * migrations run as a pipeline step (npm run db:migrate), which keeps serverless
 * cold starts fast and means the app never changes the real database on its own.
 */
async function connect(): Promise<Database> {
  const target = dbTarget();

  if (target.kind === "neon") {
    // Serverless driver over WebSockets (Node 22+ provides a global WebSocket).
    // A Pool, not the HTTP driver, because auth needs interactive transactions.
    const { Pool } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    const pool = new Pool({ connectionString: target.url, max: 5, idleTimeoutMillis: 10_000 });
    pool.on("error", (err: Error) => logger.error("db_pool_error", { error: err.message }));
    logger.info("db_connected", { driver: "neon", host: target.host });
    return drizzle(pool, { schema }) as unknown as Database;
  }

  if (target.kind === "postgres") {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const pool = new Pool({ connectionString: target.url, max: 10, idleTimeoutMillis: 30_000 });
    pool.on("error", (err) => logger.error("db_pool_error", { error: err.message }));
    logger.info("db_connected", { driver: "postgres", host: target.host });
    return drizzle(pool, { schema }) as unknown as Database;
  }

  // Local development and tests: embedded Postgres (WASM) with pgvector, persisted to
  // ./.data. It is migrated and seeded with demo jobs automatically; nothing else is.
  const { PGlite } = await import("@electric-sql/pglite");
  const { vector } = await import("@electric-sql/pglite-pgvector");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dataDir = target.persist ? path.join(process.cwd(), ".data", "pglite") : undefined;
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  // Options form, not `new PGlite(dataDir, opts)`: with an undefined dataDir (tests,
  // in memory) that form drops `extensions`, and the pgvector migration fails.
  const client = new PGlite({ dataDir, extensions: { vector } });
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  await seedIfEmpty(db as unknown as Database);
  if (target.persist) await loadLocalKnowledge(db as unknown as Database);
  logger.info("db_connected", { driver: "pglite", dataDir });
  if (env.DATABASE_URL && env.NODE_ENV === "development") {
    logger.info("db_local_by_default", { note: "DATABASE_URL is set but ignored; run `npm run dev:neon` to use it" });
  }
  return db as unknown as Database;
}

/** Without vectors, so local search is by keyword only. Tests load it themselves when they need it. */
async function loadLocalKnowledge(db: Database) {
  const { loadKnowledge } = await import("../knowledge/load");
  const { syncKnowledge } = await import("../knowledge/sync");
  await syncKnowledge(db, loadKnowledge().knowledge, null, env.EMBEDDING_MODEL);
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
