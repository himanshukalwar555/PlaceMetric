/**
 * Decides which database the app talks to. Development always uses the local
 * PGlite database unless DB_TARGET=remote is set explicitly (npm run dev:neon),
 * so having DATABASE_URL in .env.local never touches the real database by accident.
 */
export type DbTarget =
  | { kind: "pglite"; persist: boolean }
  | { kind: "neon"; url: string; host: string }
  | { kind: "postgres"; url: string; host: string };

type Source = { NODE_ENV: "development" | "test" | "production"; DATABASE_URL?: string; DB_TARGET?: "local" | "remote" };

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return "unknown-host";
  }
};

function remote(url: string): DbTarget {
  const host = hostOf(url);
  return host.endsWith(".neon.tech") ? { kind: "neon", url, host } : { kind: "postgres", url, host };
}

export function resolveDbTarget(e: Source): DbTarget {
  if (e.NODE_ENV === "test") return { kind: "pglite", persist: false };
  if (e.NODE_ENV === "production") {
    if (!e.DATABASE_URL) throw new Error("DATABASE_URL is required in production");
    return remote(e.DATABASE_URL);
  }
  if (e.DB_TARGET === "remote") {
    if (!e.DATABASE_URL) throw new Error("DB_TARGET=remote needs DATABASE_URL");
    return remote(e.DATABASE_URL);
  }
  return { kind: "pglite", persist: true };
}
