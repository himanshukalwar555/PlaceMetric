import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

const FOLDER = path.join(process.cwd(), "drizzle");

/** An empty in-memory database and `migrateTo("0008")`, which runs the migrations up to and including that number. */
export function migrationTarget() {
  const client = new PGlite({ extensions: { vector } });
  const db = drizzle(client);
  async function migrateTo(last: string) {
    const folder = mkdtempSync(path.join(tmpdir(), "pm-migrations-"));
    try {
      cpSync(FOLDER, folder, { recursive: true });
      const file = path.join(folder, "meta", "_journal.json");
      const journal = JSON.parse(readFileSync(file, "utf8")) as { entries: { tag: string }[] };
      writeFileSync(file, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.tag.slice(0, 4) <= last) }));
      await migrate(db, { migrationsFolder: folder });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }
  return { client, migrateTo };
}
