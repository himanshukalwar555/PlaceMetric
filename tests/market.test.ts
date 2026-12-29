import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, schema, type Database } from "@/lib/db";
import { MIN_LISTINGS, MIN_SALARIES, MIN_WEEKS, openingsByRoleAndCity, skillShares, statedPay, weeklyOpenings } from "@/lib/jobs/market";

const { jobs, marketSnapshots: snapshots } = schema;
let db: Database;
beforeAll(async () => {
  db = await getDb();
}, 60_000);
beforeEach(async () => {
  await db.delete(jobs);
  await db.delete(snapshots);
});

const add = (n: number, over: Partial<typeof jobs.$inferInsert> = {}) =>
  db.insert(jobs).values(Array.from({ length: n }, () => ({
    source: "greenhouse" as const, sourceId: crypto.randomUUID(), dedupeKey: "same", title: "T", company: "Acme", role: "Backend Engineer", city: "Pune" as const, location: "Pune", type: "full_time" as const, skills: ["Java"], description: "x", publisher: "Acme", redirectUrl: "https://acme.example/1", ...over,
  })));

describe("openings by role and city", () => {
  it("counts open listings, look-alikes too, without closed and demo ones", async () => {
    await add(3);
    await add(1, { city: null });
    await add(2, { role: "Data Analyst", city: "Remote" });
    await add(1, { isActive: false });
    await add(1, { source: "demo", redirectUrl: null });
    const counts = await openingsByRoleAndCity(db);
    expect(counts).toHaveLength(3);
    expect(counts).toEqual(expect.arrayContaining([{ role: "Backend Engineer", city: "Pune", openings: 3 }, { role: "Backend Engineer", city: null, openings: 1 }, { role: "Data Analyst", city: "Remote", openings: 2 }]));
  });
});

describe("skills by role", () => {
  it("gives the share of openings that name a skill, without soft skills and counting each opening once", async () => {
    await add(15, { skills: ["Java", "Java", "Communication"] });
    await add(4, { skills: ["SQL", "Java"], company: "Bolt" });
    await add(1, { skills: [] });
    await add(9, { skills: ["Go"], role: "Data Analyst" });
    await add(9, { skills: ["Go"], isActive: false });
    expect(await skillShares(db, "Backend Engineer")).toEqual({ listings: 20, companies: 2, skills: [{ name: "Java", openings: 19, share: 95 }, { name: "SQL", openings: 4, share: 20 }] });
  });

  it("shows none under the minimum, but says how many openings there are", async () => {
    await add(MIN_LISTINGS - 1);
    expect(await skillShares(db, "Backend Engineer")).toEqual({ listings: MIN_LISTINGS - 1, companies: 1, skills: [] });
    await add(1);
    expect((await skillShares(db, "Backend Engineer")).skills).toHaveLength(1);
    expect(await skillShares(db, "Mobile Developer")).toEqual({ listings: 0, companies: 0, skills: [] });
  });
});

describe("openings over time", () => {
  const monday = (week: number) => new Date(Date.UTC(2026, 11, 21 + week * 7));
  const snap = (week: number, openings: number, over: Partial<typeof snapshots.$inferInsert> = {}) =>
    db.insert(snapshots).values({ week: monday(week).toISOString().slice(0, 10), takenAt: new Date(+monday(week) + 3_600_000), source: "greenhouse", company: "Acme", role: "Backend Engineer", city: "Pune", openings, skills: {}, ...over });

  it("waits for enough weeks", async () => {
    for (let w = 0; w < MIN_WEEKS - 1; w++) await snap(w, 50);
    expect(await weeklyOpenings(db, "Backend Engineer")).toEqual({ weeks: MIN_WEEKS - 1, companies: 0, points: [] });
    await snap(MIN_WEEKS - 1, 60);
    expect(await weeklyOpenings(db, "Backend Engineer")).toEqual({ weeks: 4, companies: 1, points: [50, 50, 50, 60].map((openings, w) => ({ at: monday(w).toISOString().replace("T00:00:00.000Z", "T01:00:00Z"), openings })) });
  });

  it("leaves out companies that are not in every week, and JSearch", async () => {
    for (let w = 0; w < 4; w++) {
      await snap(w, 30);
      await snap(w, 5, { city: "Chennai" });
      await snap(w, 100 * w + 1, { source: "jsearch" });
      if (w) await snap(w, 200, { company: "Added later" });
      if (w < 3) await snap(w, 200, { company: "Lost" });
      // The same name on another board is another company.
      if (w === 0) await snap(w, 200, { source: "lever" });
    }
    const trend = await weeklyOpenings(db, "Backend Engineer");
    expect(trend.points.map((p) => p.openings)).toEqual([35, 35, 35, 35]);
    expect(trend.companies).toBe(1);
  });

  it("counts none, and not a gap, for a company that had nothing for the role that week", async () => {
    for (let w = 0; w < 4; w++) await snap(w, 25, w === 2 ? { role: "Data Analyst" } : {});
    expect((await weeklyOpenings(db, "Backend Engineer")).points.map((p) => p.openings)).toEqual([25, 25, 0, 25]);
  });

  it("shows nothing for a role with too few openings, and at most the last 12 weeks", async () => {
    for (let w = 0; w < 14; w++) {
      await snap(w, 100 + w);
      await snap(w, 3, { role: "Mobile Developer" });
    }
    expect((await weeklyOpenings(db, "Mobile Developer")).points).toEqual([]);
    expect((await weeklyOpenings(db, "Backend Engineer")).points.map((p) => p.openings)).toEqual(Array.from({ length: 12 }, (_, i) => 102 + i));
  });
});

describe("stated salaries", () => {
  it("shows a city from the minimum on, without estimates and listings that state none", async () => {
    await add(MIN_SALARIES - 1, { salaryMinLpa: 10, salaryMaxLpa: 20 });
    await add(5, { salaryMinLpa: 90, salaryIsEstimate: true });
    await add(5);
    expect(await statedPay(db)).toEqual([]);
    await add(1, { salaryMaxLpa: 40 });
    expect(await statedPay(db)).toEqual([{ city: "Pune", listings: 10, medianLpa: 15 }]);
  });
});
