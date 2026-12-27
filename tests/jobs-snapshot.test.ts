import { sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, schema, type Database } from "@/lib/db";
import type { Listing } from "@/lib/jobs/normalise";
import { takeSnapshot } from "@/lib/jobs/snapshot";
import { saveListings, syncJobs } from "@/lib/jobs/sync";

const { jobs, marketSnapshots: snapshots, jobSyncRuns } = schema;

let db: Database;
beforeAll(async () => {
  db = await getDb();
}, 60_000);
beforeEach(async () => {
  await db.delete(snapshots);
  await db.delete(jobSyncRuns);
  await db.delete(jobs).where(sql`${jobs.source} <> 'demo'`);
});

const listing = (over: Partial<Listing> = {}): Listing => ({
  source: "greenhouse", sourceId: crypto.randomUUID(), dedupeKey: "acme|backend engineer|pune", title: "Backend Engineer", company: "Acme", role: "Backend Engineer", city: "Pune", location: "Pune",
  type: "full_time", skills: ["Java"], description: "We build payment systems and are looking for someone to join the team. ".repeat(3), publisher: "Acme", redirectUrl: "https://acme.example/1", postedAt: new Date("2026-12-01T00:00:00Z"), ...over,
});
const stored = () => db.select().from(snapshots);

describe("the weekly market snapshot", () => {
  it("counts open listings and their skills by source, company, role and place", async () => {
    await saveListings(db, [
      listing({ skills: ["Java", "SQL"] }), listing({ skills: ["Java", "Java"] }), listing({ skills: [] }),
      listing({ city: null, location: "Indore" }), listing({ city: null, location: "Kochi" }),
      listing({ company: "Bolt" }), listing({ role: "Data Analyst" }),
    ]);
    await saveListings(db, [listing({ source: "jsearch" })]);
    expect(await takeSnapshot(db)).toMatchObject({ rows: 5, openings: 8 });
    const rows = await stored();
    const of = (over: object) => rows.filter((r) => Object.entries({ source: "greenhouse", company: "Acme", role: "Backend Engineer", city: "Pune", ...over }).every(([k, v]) => r[k as keyof typeof r] === v));
    expect(of({})).toMatchObject([{ openings: 3, skills: { Java: 2, SQL: 1 } }]);
    expect(of({ city: null })).toMatchObject([{ openings: 2, skills: { Java: 2 } }]);
    for (const other of [{ company: "Bolt" }, { role: "Data Analyst" }, { source: "jsearch" }]) expect(of(other)).toMatchObject([{ openings: 1 }]);
  });

  it("leaves out closed listings and the demo ones", async () => {
    await saveListings(db, [listing()]);
    await db.update(jobs).set({ isActive: false }).where(sql`${jobs.source} <> 'demo'`);
    expect(await db.$count(jobs)).toBeGreaterThan(1);
    expect(await takeSnapshot(db)).toMatchObject({ rows: 0, openings: 0 });
    expect(await stored()).toEqual([]);
  });

  it("belongs to the Monday of the week and is taken once, then again the next week", async () => {
    await saveListings(db, [listing()]);
    const { week } = await takeSnapshot(db);
    expect(new Date(`${week}T00:00:00Z`).getUTCDay()).toBe(1);
    const age = Date.now() - Date.parse(`${week}T00:00:00Z`);
    expect(age).toBeGreaterThanOrEqual(0);
    expect(age).toBeLessThan(7 * 86_400_000 + 60_000);

    await saveListings(db, [listing(), listing({ company: "Bolt" })]);
    expect(await takeSnapshot(db)).toEqual({ week, rows: 0, openings: 0 });
    expect(await stored()).toMatchObject([{ week, openings: 1 }]);

    await db.update(snapshots).set({ week: sql`${snapshots.week} - 7` });
    expect(await takeSnapshot(db)).toEqual({ week, rows: 2, openings: 3 });
    expect(await stored()).toHaveLength(3);
  });

  it("cannot store a group twice for one week, also without a city", async () => {
    await saveListings(db, [listing({ city: null, location: "Indore" })]);
    await takeSnapshot(db);
    const [row] = await stored();
    await expect(db.insert(snapshots).values({ ...row!, id: crypto.randomUUID() })).rejects.toThrow();
  });
});

describe("the snapshot in a sync", () => {
  const run = (database = db) => syncJobs(database, { boards: [], jsearchKey: undefined });

  it("is taken by the first run of the week, even when a source fails", async () => {
    await saveListings(db, [listing()]);
    const first = await run();
    expect(first.errors).toEqual(["jsearch: JSEARCH_API_KEY_missing"]);
    expect(first.snapshot).toMatchObject({ rows: 1, openings: 1 });
    expect((await run()).snapshot).toMatchObject({ rows: 0 });
    expect(await stored()).toHaveLength(1);
  });

  it("does not count a listing that the same run closes", async () => {
    await saveListings(db, [listing(), listing({ company: "Old" })]);
    await db.update(jobs).set({ lastSeenAt: sql`now() - interval '15 days'` }).where(sql`${jobs.company} = 'Old'`);
    await run();
    expect((await stored()).map((r) => r.company)).toEqual(["Acme"]);
  });

  it("is reported when it fails, after the cleanup is done", async () => {
    await saveListings(db, [listing()]);
    await db.execute(sql`alter table market_snapshots rename to market_snapshots_away`);
    try {
      const report = await run();
      expect(report.cleanup).not.toBeNull();
      expect(report.snapshot).toBeNull();
      expect(report.errors).toContain("snapshot: database_42P01");
    } finally {
      await db.execute(sql`alter table market_snapshots_away rename to market_snapshots`);
    }
  });
});
