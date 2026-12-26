import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, POST } from "@/app/api/jobs/[id]/save/route";
import { ROLES } from "@/lib/analysis/taxonomy";
import { recommendedJobs } from "@/lib/data";
import { getDb, schema, type Database } from "@/lib/db";
import { dedupeKey } from "@/lib/jobs/dedupe";
import { salaryLabel } from "@/lib/jobs/salary";
import { LOCATION_OPTIONS } from "@/lib/profile/rules";

const session = vi.hoisted(() => ({ user: { id: "" } }));
vi.mock("@/lib/auth/session", () => ({ requireApiUser: async () => session.user }));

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

describe("saving a job", () => {
  const t = schema.jobApplications;
  const newUser = async () => (await db.insert(schema.user).values({ name: "Priya", email: `jobs-${crypto.randomUUID()}@example.com` }).returning())[0]!.id;
  const call = async (handler: typeof POST, jobId: string) => {
    const res = await handler(new Request("http://localhost/api/jobs/x/save", { method: "POST" }), { params: Promise.resolve({ id: jobId }) });
    return { status: res.status, body: await res.json() };
  };
  const tracked = (userId: string) => db.select().from(t).where(eq(t.userId, userId));
  const savedOnPage = async (jobId: string) => (await recommendedJobs(session.user.id)).find((x) => x.job.id === jobId)?.saved;

  beforeEach(async () => {
    session.user = { id: await newUser() };
  });

  it("adds it to the tracker once, with a copy of its details that later changes do not touch", async () => {
    const job = await add();
    expect(await savedOnPage(job.id)).toBe(false);
    for (let i = 0; i < 2; i++) expect(await call(POST, job.id)).toEqual({ status: 200, body: { saved: true } });
    await db.update(schema.jobs).set({ title: "Changed", redirectUrl: "https://changed.example" }).where(eq(schema.jobs.id, job.id));
    const rows = await tracked(session.user.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ jobId: job.id, status: "saved", title: "Backend Engineer", company: "Acme", city: "Pune", redirectUrl: "https://acme.example/jobs/1", notes: null, appliedAt: null });
    expect(await savedOnPage(job.id)).toBe(true);
  });

  it("answers 404 for a listing that is gone", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await call(POST, crypto.randomUUID())).status).toBe(404);
  });

  it("removes only the user's own row, and never an application that went further", async () => {
    const job = await add();
    const me = session.user.id;
    await call(POST, job.id);
    session.user = { id: await newUser() };
    await call(DELETE, job.id);
    expect(await tracked(me)).toHaveLength(1);
    session.user = { id: me };
    await db.update(t).set({ status: "applied", appliedAt: new Date() }).where(and(eq(t.userId, me), eq(t.jobId, job.id)));
    await call(POST, job.id);
    await call(DELETE, job.id);
    expect(await tracked(me)).toMatchObject([{ status: "applied" }]);
    await db.update(t).set({ status: "saved" }).where(eq(t.userId, me));
    expect(await call(DELETE, job.id)).toEqual({ status: 200, body: { saved: false } });
    expect(await tracked(me)).toEqual([]);
  });

  it("protects the job from deletion in every status, until the application is gone", async () => {
    const job = await add({ isActive: false });
    const remove = () => db.delete(schema.jobs).where(eq(schema.jobs.id, job.id));
    await call(POST, job.id);
    for (const status of schema.applicationStatus.enumValues) {
      await db.update(t).set({ status }).where(eq(t.userId, session.user.id));
      expect(await refused(remove().then(() => {})), status).toMatch(/^2(3503|3001)$/);
    }
    // Deleting the account removes the applications but not the job.
    await db.delete(schema.user).where(eq(schema.user.id, session.user.id));
    expect(await db.select().from(schema.jobs).where(eq(schema.jobs.id, job.id))).toHaveLength(1);
    await remove();
    expect(await db.select().from(schema.jobs).where(eq(schema.jobs.id, job.id))).toEqual([]);
  });
});

describe("the list of jobs", () => {
  it("leaves out closed listings, and gives no score to one without known skills", async () => {
    const closed = await add({ isActive: false });
    const noSkills = await add({ skills: [] });
    const list = await recommendedJobs(session.user.id);
    expect(list.some((x) => x.job.id === closed.id)).toBe(false);
    expect(list.find((x) => x.job.id === noSkills.id)?.fit).toBeNull();
    expect(list.at(-1)?.fit).toBeNull();
  });
});
