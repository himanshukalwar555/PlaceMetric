import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as apply } from "@/app/(app)/jobs/[id]/apply/route";
import { DELETE, PATCH } from "@/app/api/jobs/[id]/application/route";
import { getDb, schema, type Database } from "@/lib/db";
import { recordClick, saveJob, trackJob } from "@/lib/jobs/applications";
import { dedupeKey } from "@/lib/jobs/dedupe";
import { defaultLevel, jobsUrl, loadJobParams } from "@/lib/jobs/filters";
import { PAGE_SIZE, searchJobs, trackedJobs, type JobFilters } from "@/lib/jobs/search";
import { LINKEDIN_GEO_IDS, searchTarget, siteLinks, targetText } from "@/lib/jobs/search-links";
import { LOCATION_OPTIONS, ROLE_OPTIONS } from "@/lib/profile/rules";

const session = vi.hoisted(() => ({ user: { id: "" } }));
vi.mock("@/lib/auth/session", () => ({ requireApiUser: async () => session.user, requireUser: async () => session.user }));

const { jobs, jobClicks, jobApplications, user } = schema;
let db: Database;
beforeAll(async () => {
  db = await getDb();
}, 60_000);
const newUser = async () => (await db.insert(user).values({ name: "Priya", email: `${crypto.randomUUID()}@example.com` }).returning())[0]!.id;
beforeEach(async () => {
  for (const table of [jobClicks, jobApplications, jobs, user]) await db.delete(table);
  session.user = { id: await newUser() };
});

const DAY = 86_400_000;
/** Each listing gets a company of its own, so that only tests about grouping group. */
let n = 0;
async function add({ age = 1, ...over }: Partial<typeof jobs.$inferInsert> & { age?: number } = {}) {
  const job = { source: "greenhouse" as const, sourceId: crypto.randomUUID(), title: "Backend Engineer", company: `Acme ${++n}`, role: "Backend Engineer", city: "Pune" as const, location: "Pune, India", type: "full_time" as const, skills: ["Java"], description: "Text", publisher: "Acme", redirectUrl: "https://acme.example/jobs/1", postedAt: new Date(Date.now() - age * DAY), ...over };
  return (await db.insert(jobs).values({ ...job, dedupeKey: over.dedupeKey ?? dedupeKey({ ...job, city: job.city ?? null }) }).returning())[0]!;
}
const ALL: JobFilters = { q: "", roles: [], city: null, mode: null, type: null, exp: "any", posted: "90", salary: null, source: null };
const search = (over: Partial<JobFilters> = {}, page = 1, skills: Set<string> | null = null) => searchJobs(db, session.user.id, { ...ALL, ...over }, page, skills);
const titles = async (over: Partial<JobFilters> = {}) => (await search(over)).groups.flatMap((g) => g.openings.map((o) => o.title)).sort();

describe("filters", () => {
  it("finds every word in the title, company, place or skills, and takes % and _ as they are", async () => {
    await add({ title: "SDE One", company: "Zeta", skills: ["Go"] });
    await add({ title: "SDE Two", company: "Yotta", skills: ["Kotlin"] });
    await add({ title: "100% Remote_SDE", company: "Xeno" });
    expect(await titles({ q: "sde kotlin" })).toEqual(["SDE Two"]);
    expect(await titles({ q: "ZETA" })).toEqual(["SDE One"]);
    expect(await titles({ q: "%" })).toEqual(["100% Remote_SDE"]);
    expect(await titles({ q: "_" })).toEqual(["100% Remote_SDE"]);
    expect(await titles({ q: "\\ ' \" ;--" })).toEqual([]);
  });

  it("matches every city a listing names, and a remote job that also has a city", async () => {
    await add({ title: "Two cities", city: "Bengaluru", location: "Bangalore; Mumbai" });
    await add({ title: "Remote with city", city: "Bengaluru", location: "Bangalore, India - Remote", mode: "remote" });
    await add({ title: "Remote", city: "Remote", location: "Remote" });
    await add({ title: "Elsewhere", city: null, location: "Kochi" });
    expect(await titles({ city: "Mumbai" })).toEqual(["Two cities"]);
    expect(await titles({ city: "Bengaluru" })).toEqual(["Remote with city", "Two cities"]);
    expect(await titles({ city: "Remote" })).toEqual(["Remote", "Remote with city"]);
  });

  it("filters by role, mode, type and source", async () => {
    await add({ title: "A", role: "Data Analyst", mode: "hybrid", source: "jsearch" });
    await add({ title: "B", type: "internship" });
    expect(await titles({ roles: ["Data Analyst"] })).toEqual(["A"]);
    expect(await titles({ mode: "hybrid" })).toEqual(["A"]);
    expect(await titles({ type: "internship" })).toEqual(["B"]);
    expect([await titles({ source: "sites" }), await titles({ source: "company" })]).toEqual([["A"], ["B"]]);
  });

  it("leaves out closed listings, and older ones unless asked", async () => {
    await add({ title: "Closed", isActive: false });
    await add({ title: "Old", age: 100 });
    await add({ title: "Month", age: 40 });
    await add({ title: "New", age: 0 });
    expect(await titles()).toEqual(["Month", "New"]);
    expect(await titles({ posted: "1" })).toEqual(["New"]);
    expect(await titles({ posted: "any" })).toEqual(["Month", "New", "Old"]);
  });

  it("compares the top of the stated salary, and leaves out listings without one", async () => {
    await add({ title: "Range", salaryMinLpa: 5, salaryMaxLpa: 12 });
    await add({ title: "From", salaryMinLpa: 11 });
    await add({ title: "Low", salaryMaxLpa: 6 });
    await add({ title: "None" });
    expect(await titles({ salary: 10 })).toEqual(["From", "Range"]);
  });

  it("puts each listing in a level by its title first and its years second", async () => {
    const cases: [string, number | null, string | null, ("internship" | "full_time")?][] = [
      ["Software Engineer", 0, "entry"], ["Software Engineer", 2, "entry"], ["Software Engineer", 3, "mid"], ["Software Engineer", 6, "senior"], ["Software Engineer", null, null], ["Senior Software Engineer", 2, "senior"],
      ["Sr. SDE", null, "senior"], ["Technical Lead", null, "senior"], ["SDE II", null, "mid"], ["Software Engineer 3", null, "mid"], ["Junior Developer", 3, "entry"], ["Data Science", 5, "entry", "internship"], ["LeadGen Developer", null, null], ["Internal Tools Developer", null, null],
    ];
    for (const [title, experienceMin, , type] of cases) await add({ title, experienceMin, ...(type && { type }) });
    const found = (await search()).groups.flatMap((g) => g.openings).map((o) => `${o.title}|${o.experienceMin}|${o.level}`).sort();
    expect(found).toEqual(cases.map(([title, years, level]) => `${title}|${years}|${level}`).sort());
    const levels = async (exp: JobFilters["exp"]) => new Set((await search({ exp })).groups.flatMap((g) => g.openings.map((o) => o.level)));
    // What does not say its level is shown with the lower ones, never as a senior job.
    expect([await levels("entry"), await levels("mid"), await levels("senior")]).toEqual([new Set(["entry", null]), new Set(["mid", null]), new Set(["senior"])]);
  });
});

describe("look-alikes and pages", () => {
  it("shows the same company, title and city as one card, newest first", async () => {
    const same = { company: "Okta", title: "Staff Software Engineer" };
    const old = await add({ ...same, age: 9 });
    const recent = await add({ ...same, company: "Okta Inc.", age: 2 });
    await add({ ...same, city: "Mumbai", location: "Mumbai", age: 5 });
    const { groups, total, openings } = await search();
    expect([total, openings]).toEqual([2, 3]);
    expect(groups[0]!.openings.map((o) => o.id)).toEqual([recent.id, old.id]);
    // Only the openings that match the filters count.
    expect((await search({ posted: "7" })).groups[0]!.openings).toHaveLength(1);
  });

  it("gives every card once over the pages, and the last page for one that does not exist", async () => {
    for (let i = 0; i < PAGE_SIZE * 2 + 3; i++) await add({ postedAt: new Date("2026-12-20T00:00:00Z"), age: 1 });
    const pages = [await search({ posted: "any" }, 1), await search({ posted: "any" }, 2), await search({ posted: "any" }, 3)];
    expect(pages.map((p) => p.groups.length)).toEqual([PAGE_SIZE, PAGE_SIZE, 3]);
    expect(new Set(pages.flatMap((p) => p.groups.map((g) => g.key))).size).toBe(PAGE_SIZE * 2 + 3);
    expect(await search({ posted: "any" }, 99)).toMatchObject({ page: 3, pages: 3 });
    expect(await search({ posted: "any" }, -5)).toMatchObject({ page: 1 });
    expect(await search({ q: "nothing" }, 4)).toEqual({ groups: [], total: 0, openings: 0, page: 1, pages: 1 });
  });

  it("scores against the resume, and gives no score without one or without known skills", async () => {
    await add({ company: "A", skills: ["Java", "SQL", "Go"] });
    await add({ company: "B", skills: [] });
    const fits = async (skills: Set<string> | null) => Object.fromEntries((await search({}, 1, skills)).groups.map((g) => [g.openings[0]!.company, g.openings[0]!.fit]));
    expect(await fits(new Set(["Java"]))).toEqual({ A: 33, B: null });
    expect(await fits(null)).toEqual({ A: null, B: null });
  });

  it("sends a short description and never the address to apply at", async () => {
    await add({ description: "word \n\n".repeat(2_000) });
    const [o] = (await search()).groups[0]!.openings;
    expect(o!.description.length).toBeLessThanOrEqual(320);
    expect(o!.description).not.toContain("\n");
    expect(JSON.stringify(o)).not.toContain("acme.example");
  });
});

describe("/jobs/[id]/apply", () => {
  const open = (id: string, query = "") => apply(new Request(`http://localhost/jobs/${id}/apply${query}`), { params: Promise.resolve({ id }) });
  const clicks = () => db.select().from(jobClicks);

  it("records the click and sends the person to the stored address only", async () => {
    const job = await add({ redirectUrl: "https://jobs.example/1?a=1&b=2" });
    const res = await open(job.id, "?url=https://evil.example&redirect_url=https://evil.example");
    expect([res.status, res.headers.get("location"), res.headers.get("cache-control")]).toEqual([302, "https://jobs.example/1?a=1&b=2", "no-store"]);
    expect(await clicks()).toMatchObject([{ userId: session.user.id, jobId: job.id }]);
    // Opening is not saving.
    expect(await db.select().from(jobApplications)).toEqual([]);
  });

  it("keeps one row per person and job, with the last time", async () => {
    const job = await add();
    await open(job.id);
    await db.update(jobClicks).set({ clickedAt: new Date("2026-01-01") });
    await open(job.id);
    const rows = await clicks();
    expect(rows).toHaveLength(1);
    expect(Date.now() - +rows[0]!.clickedAt).toBeLessThan(60_000);
  });

  it("goes nowhere for a listing that is unknown or has no https address", async () => {
    const demo = await add({ source: "demo", redirectUrl: null });
    const odd = await add({ source: "demo", redirectUrl: "javascript:alert(1)" });
    for (const id of [demo.id, odd.id, crypto.randomUUID(), "x", "https://evil.example"]) {
      const res = await open(id);
      expect([res.status, res.headers.get("location")]).toEqual([404, null]);
    }
    expect(await clicks()).toEqual([]);
  });

  it("is deleted with the account and with the listing, and is shown only to the person", async () => {
    const job = await add();
    await open(job.id);
    const mine = session.user.id;
    expect((await search()).groups[0]!.openings[0]!.clickedAt).not.toBeNull();
    session.user = { id: await newUser() };
    expect((await search()).groups[0]!.openings[0]!).toMatchObject({ clickedAt: null, status: null });
    await open(job.id);
    await db.delete(user).where(eq(user.id, mine));
    expect((await clicks()).map((c) => c.userId)).toEqual([session.user.id]);
    await db.delete(jobs).where(eq(jobs.id, job.id));
    expect(await clicks()).toEqual([]);
  });
});

describe("the tracker", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const patch = async (id: string, body: unknown) => (await PATCH(new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify(body) }), ctx(id))).status;
  const mine = (status: Parameters<typeof trackedJobs>[2] = "all", page = 1) => trackedJobs(db, session.user.id, status, page);

  it("marks a job as applied, saved before or not, and keeps the first date", async () => {
    const [a, b] = [await add({ title: "A" }), await add({ title: "B" })];
    await saveJob(db, session.user.id, a.id);
    for (const j of [a, b]) expect(await patch(j.id, { status: "applied" })).toBe(200);
    const first = new Date("2026-12-01T00:00:00Z");
    await db.update(jobApplications).set({ appliedAt: first, updatedAt: first });
    await patch(a.id, { status: "interviewing" });
    const { jobs: rows, counts } = await mine();
    expect(rows.map((r) => [r.title, r.status, r.appliedAt])).toEqual([["A", "interviewing", first.toISOString()], ["B", "applied", first.toISOString()]]);
    expect(counts).toEqual({ all: 2, saved: 0, applied: 1, interviewing: 1, offer: 0, rejected: 0 });
    await patch(a.id, { status: "saved" });
    expect((await mine("saved")).jobs).toMatchObject([{ title: "A", appliedAt: null }]);
  });

  it("keeps notes apart from the status", async () => {
    const job = await add();
    await patch(job.id, { status: "applied" });
    await patch(job.id, { notes: "  Call Ravi\0 " });
    await patch(job.id, { status: "offer" });
    expect((await mine()).jobs).toMatchObject([{ status: "offer", notes: "Call Ravi" }]);
    await patch(job.id, { notes: "" });
    expect((await mine()).jobs).toMatchObject([{ status: "offer", notes: null }]);
  });

  it("refuses what it does not know", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const job = await add();
    for (const body of [{}, { status: "hired" }, { notes: "x".repeat(2_001) }, { notes: 5 }]) expect(await patch(job.id, body)).toBe(400);
    expect(await patch(crypto.randomUUID(), { status: "applied" })).toBe(404);
    expect((await mine()).jobs).toEqual([]);
  });

  it("belongs to one person: others neither see, change nor remove it", async () => {
    const job = await add();
    const owner = session.user.id;
    await trackJob(db, owner, job.id, { status: "applied", notes: "Mine" });
    session.user = { id: await newUser() };
    expect((await mine()).jobs).toEqual([]);
    await patch(job.id, { status: "rejected", notes: "Theirs" });
    await DELETE(new Request("http://localhost/x", { method: "DELETE" }), ctx(job.id));
    expect((await mine()).jobs).toEqual([]);
    session.user = { id: owner };
    expect((await mine()).jobs).toMatchObject([{ status: "applied", notes: "Mine" }]);
    await DELETE(new Request("http://localhost/x", { method: "DELETE" }), ctx(job.id));
    expect((await mine()).jobs).toEqual([]);
  });

  it("keeps a closed listing with its first details, and pages", async () => {
    const job = await add({ title: "First title" });
    await trackJob(db, session.user.id, job.id, { status: "applied" });
    await recordClick(db, session.user.id, job.id);
    await db.update(jobs).set({ title: "Changed", isActive: false }).where(eq(jobs.id, job.id));
    expect((await mine()).jobs).toMatchObject([{ title: "First title", closed: true, canApply: true, clickedAt: expect.any(String) }]);
    for (let i = 0; i < PAGE_SIZE; i++) await saveJob(db, session.user.id, (await add()).id);
    await db.update(jobApplications).set({ updatedAt: sql`now()` });
    const pages = [await mine("all", 1), await mine("all", 2)];
    expect(pages.map((p) => p.jobs.length)).toEqual([PAGE_SIZE, 1]);
    expect(new Set(pages.flatMap((p) => p.jobs.map((j) => j.jobId))).size).toBe(PAGE_SIZE + 1);
  });
});

describe("the URL", () => {
  const load = (query: string) => loadJobParams(new URLSearchParams(query));

  it("has defaults, and takes a value that is not on a list as not given", () => {
    const none = { q: "", role: null, city: null, mode: null, type: null, exp: null, posted: "90", salary: null, source: null, sort: "newest", status: null, page: 1 };
    expect(load("")).toEqual(none);
    expect(load("role=Astronaut&city=Paris&mode=x&type=x&exp=x&posted=5000&salary=7&source=demo&status=x&page=abc")).toEqual(none);
  });

  it("holds every filter and reads it back", () => {
    const params = { q: "java & go", role: "Data Analyst", city: "Delhi NCR", mode: "hybrid", type: "contract", exp: "any", posted: "any", salary: 10, source: "sites", sort: "match", status: "all", page: 3 } as const;
    expect(load(jobsUrl(params).split("?")[1]!)).toEqual(params);
    expect(jobsUrl({ posted: "90", page: 1 })).toBe("/jobs");
    expect(jobsUrl({ role: "any", page: 2 })).toBe("/jobs?role=any&page=2");
    expect(load("role=any").role).toBe("any");
  });

  it("starts students at entry level, and nobody else", () => expect([defaultLevel("student"), defaultLevel("professional"), defaultLevel(null)]).toEqual(["entry", "any", "any"]));
});

describe("links to job sites", () => {
  type Filters = Parameters<typeof searchTarget>[0];
  const none: Filters = { role: null, city: null, mode: null };
  const target = (filters: Partial<Filters>, profile: Parameters<typeof searchTarget>[1] = null) => searchTarget({ ...none, ...filters }, profile);
  const urls = (filters: Partial<Filters>) => siteLinks(target(filters)).map((l) => l.url);
  const role = "Data Analyst";

  it("search for the role and place", () => {
    expect(urls({ role, city: "Pune" })).toEqual(["https://www.linkedin.com/jobs/search-results/?keywords=Data+Analyst&geoId=114806696", "https://www.naukri.com/data-analyst-jobs-in-pune", "https://in.indeed.com/jobs?q=Data+Analyst&l=Pune"]);
    expect(urls({ role: "Full-Stack Engineer", city: "Bengaluru" })[1]).toBe("https://www.naukri.com/full-stack-engineer-jobs-in-bangalore");
  });

  it("give LinkedIn its own id for every city", () => {
    const ids = { Bengaluru: "105214831", Hyderabad: "105556991", Pune: "114806696", Chennai: "106888327", Mumbai: "106164952", "Delhi NCR": "106187582" };
    expect(LINKEDIN_GEO_IDS).toEqual({ ...ids, Noida: "104869687", Gurugram: "115884833" });
    for (const place of LOCATION_OPTIONS) if (place !== "Remote") expect(urls({ role, city: place })[0]).toBe(`https://www.linkedin.com/jobs/search-results/?keywords=Data+Analyst&geoId=${ids[place]}`);
    expect(urls({ role })[0]).toBe("https://www.linkedin.com/jobs/search/?keywords=Data+Analyst&location=India");
  });

  it("search for remote work whether it is chosen as city or as work mode, and keep a city", () => {
    const remote = ["https://www.linkedin.com/jobs/search/?keywords=Data+Analyst+remote&location=India", "https://www.naukri.com/remote-data-analyst-jobs", "https://in.indeed.com/jobs?q=Data+Analyst&l=Remote"];
    expect(urls({ role, city: "Remote" })).toEqual(remote);
    expect(urls({ role, mode: "remote" })).toEqual(remote);
    expect(urls({ role, city: "Pune", mode: "remote" })).toEqual(["https://www.linkedin.com/jobs/search-results/?keywords=Data+Analyst+remote&geoId=114806696", "https://www.naukri.com/remote-data-analyst-jobs-in-pune", "https://in.indeed.com/jobs?q=Data+Analyst+remote&l=Pune"]);
  });

  it("leave out on-site and hybrid", () => {
    for (const mode of ["onsite", "hybrid"] as const) expect(urls({ role, city: "Pune", mode })).toEqual(urls({ role, city: "Pune" }));
  });

  it("are https on the three sites for every role, place and mode", () => {
    for (const r of [...ROLE_OPTIONS, "any"] as const) for (const city of [...LOCATION_OPTIONS, null]) for (const mode of ["remote", null] as const) expect(urls({ role: r, city, mode }).map((u) => new URL(u).origin)).toEqual(["https://www.linkedin.com", "https://www.naukri.com", "https://in.indeed.com"]);
  });

  it("use the filters first, then the profile", () => {
    const profile = { targetRoles: ["Product Manager"], preferredLocations: ["Remote", "Chennai"] };
    const text = (filters: Partial<Filters>, p: typeof profile | null = profile) => targetText(target(filters, p));
    expect(text({ role, city: "Remote" })).toBe("remote Data Analyst jobs");
    expect(text({ mode: "remote" })).toBe("remote Product Manager jobs (from your profile)");
    expect(text({ mode: "remote", city: "Pune" })).toBe("remote Product Manager jobs (from your profile) in Pune");
    expect(text({})).toBe("Product Manager jobs (from your profile) in Chennai");
    expect(text({}, null)).toBe("jobs in India");
    const onlyRemote = { ...profile, preferredLocations: ["Remote"] };
    expect(text({}, onlyRemote)).toBe("remote Product Manager jobs (from your profile)");
    expect(text({ mode: "onsite" }, onlyRemote)).toBe("Product Manager jobs (from your profile) in India");
  });

  it("take nothing from the profile once a role or All roles is chosen", () => {
    const profile = { targetRoles: ["Product Manager"], preferredLocations: ["Chennai"] };
    const text = (filters: Partial<Filters>) => targetText(target(filters, profile));
    expect([text({ role }), text({ role: "any" }), text({ role: "any", city: "Pune" })]).toEqual(["Data Analyst jobs in India", "jobs in India", "jobs in Pune"]);
    expect([text({ role: "any", mode: "remote" }), text({ role: "any", city: "Remote" }), text({ role: "any", city: "Pune", mode: "remote" })]).toEqual(["remote jobs", "remote jobs", "remote jobs in Pune"]);
    expect(urls({ role: "any" })).toEqual(["https://www.linkedin.com/jobs/search/?location=India", "https://www.naukri.com/jobs-in-india", "https://in.indeed.com/jobs?l=India"]);
    expect(urls({ role: "any", city: "Pune", mode: "remote" })).toEqual(["https://www.linkedin.com/jobs/search-results/?keywords=remote&geoId=114806696", "https://www.naukri.com/remote-jobs-in-pune", "https://in.indeed.com/jobs?q=remote&l=Pune"]);
  });
});
