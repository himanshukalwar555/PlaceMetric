import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, describe, expect, it } from "vitest";

// Runs migrations 0000-0004, adds users with the old profile columns, then runs
// 0005 and checks what it carried over to `profiles`.

const FOLDER = path.join(process.cwd(), "drizzle");
const before = mkdtempSync(path.join(tmpdir(), "pm-migrations-"));
afterAll(() => rmSync(before, { recursive: true, force: true }));

describe("migration 0005 (profiles)", () => {
  it("copies profile values from user, leaves onboarding unfinished, drops the old columns", async () => {
    cpSync(FOLDER, before, { recursive: true });
    const journal = JSON.parse(readFileSync(path.join(FOLDER, "meta", "_journal.json"), "utf8"));
    journal.entries = journal.entries.filter((e: { tag: string }) => e.tag < "0005");
    writeFileSync(path.join(before, "meta", "_journal.json"), JSON.stringify(journal));

    const client = new PGlite({ extensions: { vector } });
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: before });

    await client.exec(`
      INSERT INTO "user" (id, name, email, target_role, experience, college, graduation_year) VALUES
        ('00000000-0000-4000-8000-000000000001', 'A', 'a@example.com', 'Backend Engineer', 'student', 'VIT', 2027),
        ('00000000-0000-4000-8000-000000000002', 'B', 'b@example.com', '  ', 'mid', '', NULL),
        ('00000000-0000-4000-8000-000000000003', 'C', 'c@example.com', NULL, 'entry', NULL, NULL);
    `);

    await migrate(db, { migrationsFolder: FOLDER });

    const { rows } = await client.query<Record<string, unknown>>(
      `SELECT user_id, status, college, graduation_year, target_roles, preferred_locations, onboarding_step, onboarding_completed_at FROM profiles ORDER BY user_id`,
    );
    expect(rows).toEqual([
      { user_id: "00000000-0000-4000-8000-000000000001", status: "student", college: "VIT", graduation_year: 2027, target_roles: ["Backend Engineer"], preferred_locations: [], onboarding_step: 1, onboarding_completed_at: null },
      { user_id: "00000000-0000-4000-8000-000000000002", status: null, college: null, graduation_year: null, target_roles: [], preferred_locations: [], onboarding_step: 1, onboarding_completed_at: null },
      { user_id: "00000000-0000-4000-8000-000000000003", status: null, college: null, graduation_year: null, target_roles: [], preferred_locations: [], onboarding_step: 1, onboarding_completed_at: null },
    ]);

    const cols = await client.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name = 'user' ORDER BY column_name`);
    expect(cols.rows.map((r) => r.column_name)).toEqual(["created_at", "email", "email_verified", "id", "image", "name", "role", "updated_at"]);
    const enumGone = await client.query(`SELECT 1 FROM pg_type WHERE typname = 'experience_level'`);
    expect(enumGone.rows).toHaveLength(0);
    await client.close();
  }, 60_000);
});
