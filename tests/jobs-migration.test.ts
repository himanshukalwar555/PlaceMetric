import { afterEach, describe, expect, it } from "vitest";
import { dedupeKey } from "@/lib/jobs/dedupe";
import { migrationTarget } from "./helpers/migrations";

// Runs the older migrations, adds rows in the old format, then runs the new one and checks what it carried over.

const DEMO = [
  ["Software Engineer I (Backend)", "Ledgerline", "Backend Engineer", "Bengaluru"],
  ["Frontend Engineer", "Kitepath", "Frontend Engineer", "Remote"],
  ["Data Analyst Intern", "Greenmart Retail", "Data Analyst", "Pune"],
  ["Machine Learning Engineer", "Vaani AI", "Machine Learning Engineer", "Hyderabad"],
  ["Full-Stack Developer", "Tiffinbox", "Full-Stack Engineer", "Mumbai"],
  ["DevOps Engineer", "Cloudnine Systems", "DevOps Engineer", "Chennai"],
  ["Associate Product Manager", "Ledgerline", "Product Manager", "Bengaluru"],
  ["Flutter Developer Intern", "Mandi Connect", "Mobile Developer", "Remote"],
  ["Data Scientist", "Healthpulse", "Data Scientist", "Delhi NCR"],
  ["Product Designer", "Kitepath", "Product Designer", "Bengaluru"],
] as const;

const id = (kind: "a" | "b", n: number) => `00000000-0000-4000-${kind}000-${String(n).padStart(12, "0")}`;

let open: ReturnType<typeof migrationTarget> | undefined;
afterEach(async () => {
  await open?.client.close();
  open = undefined;
});

async function oldDatabase(titles: readonly (readonly string[])[] = DEMO) {
  open = migrationTarget();
  await open.migrateTo("0008");
  for (const [i, [title, company]] of titles.entries()) {
    await open.client.query(
      `insert into jobs (id, title, company, location, type, mode, experience_min, skills, description) values ($1, $2, $3, 'Somewhere', 'full_time', 'hybrid', 2, '["SQL"]', 'Text')`,
      [id("a", i), title, company],
    );
  }
  return open;
}

describe("migration 0009 (job sources)", () => {
  it("runs on an empty jobs table, which is what Neon has", async () => {
    const { client, migrateTo } = await oldDatabase([]);
    await migrateTo("0009");
    expect((await client.query("select * from jobs")).rows).toEqual([]);
  }, 60_000);

  it("turns the demo jobs of a local database into listings of the source demo", async () => {
    const { client, migrateTo } = await oldDatabase();
    await migrateTo("0009");
    const { rows } = await client.query<Record<string, unknown>>("select id, source, source_id, publisher, role, city, dedupe_key, redirect_url, mode, experience_min, salary_is_estimate, is_active from jobs order by id");
    expect(rows).toEqual(
      DEMO.map(([title, company, role, city], i) => ({
        id: id("a", i), source: "demo", source_id: id("a", i), publisher: company, role, city, dedupe_key: dedupeKey({ title, company, city, location: "" }),
        redirect_url: null, mode: "hybrid", experience_min: 2, salary_is_estimate: false, is_active: true,
      })),
    );
  }, 60_000);

  it("stops at a listing it does not know, and changes nothing", async () => {
    const { client, migrateTo } = await oldDatabase([["Astronaut", "Orbit"]]);
    await expect(migrateTo("0009")).rejects.toThrow();
    expect((await client.query<{ n: number }>("select count(*)::int as n from drizzle.__drizzle_migrations")).rows).toEqual([{ n: 9 }]);
    expect((await client.query("select title, apply_url from jobs")).rows).toEqual([{ title: "Astronaut", apply_url: null }]);
  }, 60_000);
});
