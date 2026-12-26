import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { ROLES } from "@/lib/analysis/taxonomy";
import { getDb, schema, type Database } from "@/lib/db";
import { dedupeKey } from "@/lib/jobs/dedupe";
import { salaryLabel } from "@/lib/jobs/salary";
import { LOCATION_OPTIONS } from "@/lib/profile/rules";

let db: Database;
beforeAll(async () => {
  db = await getDb();
}, 60_000);

const listing = (over: Partial<typeof schema.jobs.$inferInsert> = {}) => ({
  source: "greenhouse" as const, sourceId: crypto.randomUUID(), dedupeKey: "acme|backend engineer|pune", title: "Backend Engineer", company: "Acme", role: "Backend Engineer",
  city: "Pune" as const, location: "Pune, India", type: "full_time" as const, skills: ["Java"], description: "Text", publisher: "Acme", redirectUrl: "https://acme.example/jobs/1", ...over,
});
const add = async (over: Parameters<typeof listing>[0] = {}) => (await db.insert(schema.jobs).values(listing(over)).returning())[0]!;
/** The Postgres error code of a write that must fail. */
const refused = (write: Promise<unknown>) => write.then(() => null, (e: { cause?: { code?: string } }) => e.cause?.code);

describe("listings", () => {
  it("has demo jobs whose roles and cities are the ones we cover", async () => {
    const demo = await db.select().from(schema.jobs).where(eq(schema.jobs.source, "demo"));
    expect(new Set(demo.map((j) => j.role))).toEqual(new Set(ROLES.map((r) => r.title)));
    for (const j of demo) {
      expect(LOCATION_OPTIONS).toContain(j.city);
      expect(j.dedupeKey).toBe(dedupeKey(j));
    }
  });

  it("stores what a source does not say as unknown", async () => {
    expect(await add({ city: null, location: "Kochi" })).toMatchObject({ mode: null, experienceMin: null, city: null, salaryIsEstimate: false, isActive: true });
  });

  it("holds a listing once per source, and the same opening from two sources", async () => {
    const { sourceId } = await add();
    expect(await refused(add({ sourceId }))).toBe("23505");
    await add({ sourceId, source: "jsearch", publisher: "LinkedIn" });
  });

  it("needs an https apply link, except for a demo job", async () => {
    for (const redirectUrl of [null, "", "http://acme.example/1", "javascript:alert(1)", "//acme.example", "/login"]) expect(await refused(add({ redirectUrl })), String(redirectUrl)).toBe("23514");
    await add({ source: "demo", redirectUrl: null });
  });
});

describe("dedupe key", () => {
  const key = (company: string, title: string, city: string | null = "Pune", location = "") => dedupeKey({ company, title, city, location });

  it("ignores case, punctuation and the legal form of the company", () => {
    const same = key("Acme", "Full-Stack Engineer");
    for (const company of ["ACME Pvt. Ltd.", "Acme Private Limited", "Acme, Inc.", " acme  LLP"]) expect(key(company, "Full Stack  Engineer")).toBe(same);
  });

  it("keeps different openings apart", () => {
    const titles = ["C Developer", "C++ Developer", "C# Developer", "Senior C Developer"];
    expect(new Set(titles.map((t) => key("Acme", t))).size).toBe(titles.length);
    expect(key("Acme", "Tester", null, "Kochi")).not.toBe(key("Acme", "Tester", null, "Jaipur"));
    expect(key("Acme", "Tester", "Pune")).not.toBe(key("Acme", "Tester", "Mumbai"));
    expect(key("आकाश", "Tester")).not.toBe(key("विकास", "Tester"));
  });

  it("does not empty a company whose name is a legal form", () => expect(key("Limited", "Tester")).toBe("limited|tester|pune"));
});

describe("salary label", () => {
  const label = (salaryMinLpa: number | null, salaryMaxLpa: number | null, salaryIsEstimate = false) => salaryLabel({ salaryMinLpa, salaryMaxLpa, salaryIsEstimate });
  it("copes with a missing end and marks predicted salaries as estimates", () => {
    expect([label(12, 18), label(12, null), label(null, 18), label(12, 12), label(null, null), label(null, null, true)]).toEqual(["₹12–18 LPA", "From ₹12 LPA", "Up to ₹18 LPA", "₹12 LPA", null, null]);
    expect(label(12, 18, true)).toBe("₹12–18 LPA (estimated)");
  });
});
