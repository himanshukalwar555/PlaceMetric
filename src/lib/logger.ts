import { DrizzleQueryError } from "drizzle-orm/errors";

type Level = "debug" | "info" | "warn" | "error";

function write(level: Level, msg: string, meta?: Record<string, unknown>) {
  const line = JSON.stringify({ level, msg, time: new Date().toISOString(), ...meta });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else if (process.env.NODE_ENV !== "test") console.log(line);
}

export const logger = {
  debug: (msg: string, meta?: Record<string, unknown>) => process.env.NODE_ENV === "development" && write("debug", msg, meta),
  info: (msg: string, meta?: Record<string, unknown>) => write("info", msg, meta),
  warn: (msg: string, meta?: Record<string, unknown>) => write("warn", msg, meta),
  error: (msg: string, meta?: Record<string, unknown>) => write("error", msg, meta),
};

/**
 * An error as it may appear in a log. The message of a failed query quotes its parameters, which can be a whole
 * resume or an email address, so only the statement and the database's error code are kept.
 */
export function errorForLog(err: unknown): { error: string; code?: string } {
  if (err instanceof DrizzleQueryError) {
    return { error: `Failed query: ${err.query.slice(0, 200)}`, code: (err.cause as { code?: string } | undefined)?.code };
  }
  return { error: err instanceof Error ? err.message : String(err) };
}
