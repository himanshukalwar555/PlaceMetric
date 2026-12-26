import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROLES } from "@/lib/analysis/taxonomy";
import { BOARDS, type BoardSource } from "@/lib/jobs/boards";
import { agreesWithPay, decodeText, experienceFrom, experienceInTitle, htmlToText, isAbroad, isPlaceholder, modeFromText, placeOf, roleForTitle, salaryLpa, toListing, typeOf, type RawListing } from "@/lib/jobs/normalise";
import { fetchBoard, jsearchId, readJsearch, searchJsearch, SourceError } from "@/lib/jobs/sources";

// Recorded answers of the real APIs (2026-12-25 and 26), shortened. No test calls a live service.

const fixture = (name: string) => readFileSync(`tests/fixtures/jobs/${name}.json`, "utf8");
const answers = (body: string, status = 200) => (async () => new Response(body, { status })) as typeof fetch;
const board = (source: BoardSource, body = fixture(source)) => fetchBoard({ source, token: "acme", company: "Acme" }, answers(body), []);

describe("recorded answers", () => {
  it("reads a Greenhouse board and keeps only our roles in India", async () => {
    const { total, unreadable, listings } = await board("greenhouse");
    expect({ total, unreadable }).toEqual({ total: 6, unreadable: 0 });
    // Left out: "Remote" from Toronto, an analyst in finance, and California.
    expect(listings.map((l) => [l.title, l.role, l.city, l.mode])).toEqual([
      ["Senior Software Engineer", "Backend Engineer", "Bengaluru", null],
      ["Deep Learning Research Engineer", "Machine Learning Engineer", "Bengaluru", "hybrid"],
      ["Enterprise Applications Developer, Enterprise AI", "Machine Learning Engineer", "Bengaluru", null],
    ]);
    expect(listings[0]).toMatchObject({ source: "greenhouse", sourceId: "8039085", company: "Acme", publisher: "Acme", redirectUrl: "https://www.okta.com/company/careers/job-listing/?gh_jid=8039085", postedAt: new Date("2026-08-04T12:41:16Z") });
    for (const l of listings) expect(l.description).not.toMatch(/<\/?[a-z]+[ >]|&[a-z]+;/i);
  });

  it("reads a Lever board, with its lists and a salary in rupees", async () => {
    const { total, unreadable, listings } = await board("lever");
    expect({ total, unreadable }).toEqual({ total: 5, unreadable: 0 });
    // Left out: "Remote" from the US.
    expect(listings.map((l) => [l.title, l.role, l.city, l.mode, l.experienceMin, l.salaryMinLpa, l.salaryMaxLpa])).toEqual([
      ["Product Management - UPI Product | Experience : 2-3 yrs", "Product Manager", "Bengaluru", "onsite", 2, null, null],
      ["SDE II", "Backend Engineer", "Bengaluru", "onsite", null, null, null],
      ["Full Stack Builder (Team of One)", "Full-Stack Engineer", "Remote", "remote", null, null, null],
      ["AI Creative Engineer", "Machine Learning Engineer", "Remote", "remote", 4, 30, 50],
    ]);
    const raw = (JSON.parse(fixture("lever")) as { text: string; lists: { text: string }[] }[])[1]!;
    for (const heading of raw.lists) expect(listings[1]!.description).toContain(heading.text.trim());
  });

  it("reads an Ashby board, with second locations and a salary", async () => {
    const { total, unreadable, listings } = await board("ashby");
    expect({ total, unreadable }).toEqual({ total: 4, unreadable: 0 });
    // Left out: "Remote" in Europe. The second one is listed in the US and also in India.
    expect(listings.map((l) => [l.title, l.city, l.location, l.salaryMinLpa, l.salaryMaxLpa])).toEqual([
      ["Product Manager", "Bengaluru", "Bengaluru, India", null, null],
      ["Senior Infrastructure Engineer - Postgres", "Remote", "India", null, null],
      ["Sr. Backend Engineer", "Remote", "India", 64.1, 96.2],
    ]);
  });

  it("reads a JSearch answer, with the site that has the listing and its original link", () => {
    const { total, unreadable, listings } = readJsearch(JSON.parse(fixture("jsearch")));
    expect({ total, unreadable, kept: listings.length }).toEqual({ total: 10, unreadable: 0, kept: 8 });
    expect(listings.map((l) => l.title)).not.toContain("AUTOSAR BSW Verification Team Lead");
    expect(listings[1]).toMatchObject({ source: "jsearch", sourceId: "VynIygii8yQaGkkWAAAAAA==", company: "NatWest Digital X", publisher: "NatWest Group Careers", city: "Bengaluru", redirectUrl: "https://jobs.natwestgroup.com/jobs/18602611-software-engineer" });
    // $50–$70 an hour is not converted.
    expect(listings[0]).toMatchObject({ city: "Remote", mode: "remote", type: "contract", publisher: "LinkedIn", salaryMinLpa: null, salaryMaxLpa: null });
  });

  it("reads the listings that the first sync got wrong", () => {
    const { total, unreadable, listings } = readJsearch(JSON.parse(fixture("jsearch-first-sync")));
    expect({ total, unreadable }).toEqual({ total: 6, unreadable: 0 });
    // Left out: a job in Bangkok, a content creator and a "TBD" placeholder.
    expect(listings.map((l) => [l.company, l.role, l.city, l.salaryMinLpa, l.salaryMaxLpa])).toEqual([
      ["Synthires", "Data Scientist", "Remote", null, null],
      ["Serggo", "Full-Stack Engineer", "Bengaluru", 1.8, 3.6],
      ["Paytm", "DevOps Engineer", "Bengaluru", null, null],
    ]);
    expect(listings[2]!.description).toContain("consumers & merchants – and we use Q&A sessions, R&D and");
  });

  it("marks no salary as an estimate, because no source says that it predicted one", async () => {
    const all = [...(await Promise.all((["greenhouse", "lever", "ashby"] as const).map((s) => board(s)))).flatMap((r) => r.listings), ...readJsearch(JSON.parse(fixture("jsearch"))).listings];
    expect(all.every((l) => l.salaryIsEstimate === false)).toBe(true);
  });
});

describe("JSearch ids", () => {
  it("are the same for one listing in two searches", () => {
    const id = (token: string) => Buffer.from(`VynIygii8yQaGkkWAAAAAA==:${token}`).toString("base64");
    expect(jsearchId(id("EswBCowBQUREYldl"))).toBe(jsearchId(id("Ab12other")));
    expect(jsearchId("plain-id-123")).toBe("plain-id-123");
  });
});

describe("a source that fails", () => {
  const code = (doFetch: typeof fetch, retry: number[] = []) => fetchBoard({ source: "lever", token: "acme", company: "Acme" }, doFetch, retry).then(() => null, (e: SourceError) => e.code);

  it("gives a short code, never the request", async () => {
    expect(await code(answers("Not found", 404))).toBe("http_404");
    expect(await code(answers("<html>"))).toBe("not_json");
    expect(await code(answers('{"ok":false}'))).toBe("unexpected_shape");
    expect(await code(async () => { throw new TypeError("fetch failed for https://secret.example"); })).toBe("network");
    expect(await code(async () => { throw new DOMException("late", "TimeoutError"); })).toBe("timeout");
  });

  it("is asked again only for a passing error", async () => {
    const counted = (statuses: number[]) => { let calls = 0; return { fetch: (async () => new Response("[]", { status: statuses[calls++] })) as typeof fetch, calls: () => calls }; };
    const passing = counted([503, 429, 200]);
    expect(await code(passing.fetch, [0, 0])).toBeNull();
    expect(passing.calls()).toBe(3);
    const gone = counted([404, 200]);
    expect(await code(gone.fetch, [0, 0])).toBe("http_404");
    expect(gone.calls()).toBe(1);
  });

  it("never repeats a JSearch request, which would cost quota", async () => {
    let calls = 0;
    const failing = (async () => { calls++; return new Response("", { status: 503 }); }) as typeof fetch;
    await expect(searchJsearch({ role: "Data Analyst", city: "Pune" }, "key", failing)).rejects.toThrow("http_503");
    expect(calls).toBe(1);
  });

  it("counts entries it cannot read and keeps the rest", async () => {
    const jobs = JSON.parse(fixture("lever")) as unknown[];
    const { total, unreadable, listings } = await board("lever", JSON.stringify([{ id: 5 }, ...jobs]));
    expect({ total, unreadable, kept: listings.length }).toEqual({ total: 6, unreadable: 1, kept: 4 });
  });
});

describe("role", () => {
  it.each([
    ["Software Engineer", "Backend Engineer"], ["SDE-III", "Backend Engineer"], ["Software Engineer, Workforce Management", "Backend Engineer"], ["Staff Software Engineer- Networking", "Backend Engineer"],
    ["Senior Full Stack Developer", "Full-Stack Engineer"], ["Front-End Engineer II", "Frontend Engineer"], ["React Native Developer", "Mobile Developer"], ["React Developer", "Frontend Engineer"],
    ["Software Engineer - Android", "Mobile Developer"], ["Site Reliability Engineer", "DevOps Engineer"], ["ML Platform Engineer", "Machine Learning Engineer"], ["Applied Scientist", "Data Scientist"],
    ["Data Scientist Intern", "Data Scientist"], ["Software Engineer - Creator Tools", "Backend Engineer"], ["Backend Engineer, Content Platform", "Backend Engineer"], ["Business Analyst", "Data Analyst"], ["UI/UX Designer", "Product Designer"], ["Associate Product Manager", "Product Manager"], ["Product Management - UPI", "Product Manager"],
  ])("%s is %s", (title, role) => expect(roleForTitle(title)).toBe(role));

  it.each([
    "Sales Engineer", "Account Director - Agentic AI Enterprise Sales", "Engineering Manager, Backend", "Senior Manager, Software Engineering", "Software Development Engineer in Test", "QA Engineer", "Customer Support Engineer",
    "Product Marketing Manager", "Director - Product Management", "Data Engineer", "Network Engineer", "Mechanical Design Engineer", "Member of Technical Staff - Firmware", "Internal Audit Analyst", "Graphic Designer", "Accountant",
    "Content Creator – Data Science & Analytics", "Data Science Content Creator", "Technical Content Writer - Machine Learning", "Data Science Educator", "Assistant Professor, Machine Learning", "Content Editor (Software Engineering)", "Python Tutor / Software Developer",
  ])("%s is none of ours", (title) => expect(roleForTitle(title)).toBeNull());

  it("is always one of the roles in the taxonomy", () => {
    const titles = ROLES.map((r) => r.title);
    for (const t of titles) expect(roleForTitle(t)).toBe(t);
  });
});

describe("place", () => {
  const place = (places: string[], more: Partial<Parameters<typeof placeOf>[0]> = {}) => { const p = placeOf({ places, ...more }); return p && [p.city, p.location]; };

  it.each([
    [["Bangalore, IND"], "Bengaluru"], [["IN-Pune"], "Pune"], [["Noida, Uttar Pradesh"], "Delhi NCR"], [["Gurugram"], "Delhi NCR"], [["Navi Mumbai"], "Mumbai"], [["Secunderabad, India"], "Hyderabad"],
    [["Remote - India"], "Remote"], [["Bangalore, India - Remote"], "Bengaluru"], [["Remote, Canada; Remote, India"], "Remote"], [["Remote Globally"], "Remote"], [["Anywhere"], "Remote"], [["Remote"], "Remote"], [["Kochi, India"], null],
  ])("%s is kept", (places, city) => expect(place(places)?.[0]).toBe(city) );

  it.each([["Remote - USA"], ["Remote, United Kingdom"], ["Indianapolis, IN"], ["Indiana, Remote"], ["Hyderabad, Pakistan"], ["Singapore"], [""], ["New York; Remote"]])("%s is not", (p) => expect(place([p])).toBeNull());

  it("takes a plain Remote only when nothing else says that it is abroad", () => {
    expect(place(["Remote"], { others: ["Remote", "United States of America"] })).toBeNull();
    expect(place(["Remote"], { country: "US" })).toBeNull();
    expect(place(["Remote"], { others: ["India", "United Kingdom"] })).toEqual(["Remote", "Remote"]);
    expect(place(["Remote"], { country: "IN" })).toEqual(["Remote", "Remote"]);
  });

  it("believes a country abroad over a city name that India shares", () => {
    expect(place(["Hyderabad"], { country: "PK" })).toBeNull();
    expect(place(["Bangalore, India"], { country: "US" })).toEqual(["Bengaluru", "Bangalore, India"]);
    expect(place(["New York", "Pune"], { country: "US" })).toEqual(["Pune", "Pune"]);
  });

  it.each([
    ["Engineer (Bangkok based, Relocation provided)", ""], ["Engineer - Singapore-based", ""], ["Engineer, relocation to Dubai", ""], ["Engineer", "This role is based in London."], ["Engineer", "You must be willing to relocate to Germany"],
  ])("sees that %s %s is abroad", (title, text) => expect(isAbroad(title, text)).toBe(true));

  it.each([
    ["Engineer (Bangalore based, relocation provided)", ""], ["Product Manager - US market", ""], ["Engineer - Cloud based systems", ""], ["Engineer (Pune), work with our London-based team", ""],
    ["Engineer", "We are based in London and have an office in Pune."], ["Engineer", "This role is based in Bengaluru. Relocation provided."],
  ])("does not take %s %s for a job abroad", (title, text) => expect(isAbroad(title, text)).toBe(false));

  it("uses the source's country and remote flag, and names only the places in India", () => {
    expect(place(["Kochi"], { country: "IN" })).toEqual([null, "Kochi"]);
    expect(place(["India"], { remote: true })).toEqual(["Remote", "India"]);
    expect(place(["London", "Pune", "Mumbai"])).toEqual(["Pune", "Pune; Mumbai"]);
    expect(place([], { remote: true, country: "US" })).toBeNull();
  });
});

describe("mode, type, experience and salary", () => {
  it("reads the work mode only from wording about this job", () => {
    expect(modeFromText("Engineer\nHybrid in Pune", "")).toBe("hybrid");
    expect(modeFromText("Engineer\nPune", "This is a hybrid role.")).toBe("hybrid");
    expect(modeFromText("Engineer\nPune", "This is a fully remote position")).toBe("remote");
    expect(modeFromText("Engineer\nPune", "Work from office, 5 days")).toBe("onsite");
    expect(modeFromText("Engineer\nPune", "We build hybrid cloud storage for remote teams.")).toBeNull();
  });

  it("maps the kinds of employment and leaves out part-time", () => {
    expect(["FULLTIME", "Full Time", null, "INTERN", "Internship", "CONTRACTOR", "Contract", "Part Time", "PARTTIME"].map((t) => typeOf("Engineer", t))).toEqual(["full_time", "full_time", "full_time", "internship", "internship", "contract", "contract", null, null]);
    expect(typeOf("Data Science Intern", "FULLTIME")).toBe("internship");
    expect(typeOf("Internal Tools Engineer", "FULLTIME")).toBe("full_time");
  });

  it.each([
    ["3+ years of experience in Java", 3], ["3-5 years of relevant work experience", 3], ["Experience: 2 to 4 years", 2], ["Exp - 3 to 6 Years", 3], ["Minimum 0 – 1 years’ experience", 0],
    ["For 25 years, we have built banks", null], ["We have 50 years of experience in steel", null], ["Great team", null],
  ])("%s", (text, years) => expect(experienceFrom(text)).toBe(years));

  it("reads bare years in a title", () => {
    expect(["Full stack- 6-9 Yrs", "Data Scientist | 5–9 Yrs | Pune", "SDE (3+ years)", "Engineer 2", "SDE II", "Finance 2026-27"].map(experienceInTitle)).toEqual([6, 5, 3, null, null, null]);
  });

  it("turns rupees into lakhs a year, and converts nothing else", () => {
    const lpa = (...[min, max, period = "year", currency = "INR"]: [number | null, number | null, ("year" | "month" | "other")?, string?]) => Object.values(salaryLpa({ min, max, period, currency }));
    expect(lpa(1_200_000, 1_800_000)).toEqual([12, 18]);
    expect(lpa(25_000, 35_000, "month")).toEqual([3, 4.2]);
    expect(lpa(null, 900_000)).toEqual([null, 9]);
    for (const none of [lpa(0, 0), lpa(50, 70, "other"), lpa(100_000, 200_000, "year", "USD"), lpa(12, 18), lpa(1_800_000, 1_200_000), lpa(7_680_000, 15_400_000), lpa(2_000, 5_000, "month"), lpa(1_200_000, 90_000_000)]) expect(none).toEqual([null, null]);
  });
});

describe("the listing's own words about pay", () => {
  it.each(["$60–$120/hr", "Compensation: $60 - $120 per hour", "₹500 per hour", "INR 4,000/day", "Hourly rate: 50", "Salary: $90,000 - $120,000", "€70k per year"])("%s contradicts a salary in rupees a year", (text) => expect(agreesWithPay(text)).toBe(false));
  it.each(["₹12–18 LPA", "₹15,000 – ₹30,000/month", "We raised $50M last year", "We process $2B a day", "Salary: $90,000 in the US, ₹40,00,000 in India", "24/7 support, 5 days a week", "Great pay"])("%s does not", (text) => expect(agreesWithPay(text)).toBe(true));

  it("drops the pay of a contract, whatever its period", () => {
    const make = (employment: string) => toListing({ source: "lever", sourceId: "1", title: "Backend Engineer", company: "Acme", publisher: "Acme", redirectUrl: "https://acme.example/1", description: "Real words. ".repeat(20), place: { places: ["Pune"] }, employment, pay: { min: 1_200_000, max: 1_800_000, currency: "INR", period: "year" } })!;
    expect([make("Full Time").salaryMaxLpa, make("Contractor").salaryMinLpa, make("Contractor").salaryMaxLpa]).toEqual([18, null, null]);
  });
});

describe("a listing", () => {
  const LONG = "We build payment systems and are looking for someone to join the team. ".repeat(3).trim();
  const raw = (over: Partial<RawListing> = {}): RawListing => ({ source: "lever", sourceId: "1", title: "Backend Engineer", company: "Acme", publisher: "Acme", redirectUrl: "https://acme.example/1", description: LONG, place: { places: ["Pune"] }, ...over });

  it("needs an https link and a description", () => {
    expect(toListing(raw())).not.toBeNull();
    for (const redirectUrl of ["http://acme.example", "javascript:alert(1)", "", "https://"]) expect(toListing(raw({ redirectUrl }))).toBeNull();
    expect(toListing(raw({ description: " \n" }))).toBeNull();
  });

  it("needs more than a placeholder for a description", () => {
    for (const text of ["TBD", "TBD - Posting for EMEA/APAC/ LATAM/ Canada & Mexico", "Coming soon", "Apply now", `TBD. ${LONG}`, `Test posting ${LONG}`]) expect(isPlaceholder(text), text).toBe(true);
    expect(isPlaceholder(LONG)).toBe(false);
    expect(isPlaceholder(`${LONG} Start date: TBD`)).toBe(false);
    expect(toListing(raw({ description: "TBD" }))).toBeNull();
  });

  it("decodes entities in every field, also those that are encoded twice", () => {
    expect(["Q&amp;A", "R&amp;amp;D", "C&#43;&#43;", "AT&T", "a &lt; b", "x&y;"].map(decodeText)).toEqual(["Q&A", "R&D", "C++", "AT&T", "a < b", "x&y;"]);
    expect(htmlToText("<p>5 &amp;lt; 6 &amp;amp; 7</p>")).toBe("5 < 6 & 7");
    expect(toListing(raw({ title: "Backend Engineer, R&amp;D", company: "Johnson &amp; Johnson", publisher: "J&#38;J" }))).toMatchObject({ title: "Backend Engineer, R&D", company: "Johnson & Johnson", publisher: "J&J" });
  });

  it("fits the columns, holds no NUL and is never posted in the future", () => {
    const now = new Date("2026-12-26T00:00:00Z");
    const l = toListing(raw({ title: `Backend Engineer ${"x".repeat(400)}`, description: `a\0b ${LONG}`, place: { places: Array.from({ length: 40 }, (_, i) => `Pune ${i}`) }, postedAt: "2027-01-05" }), now)!;
    expect([l.title.length, l.location.length <= 120, l.description, l.postedAt]).toEqual([200, true, `ab ${LONG}`, now]);
    expect(toListing(raw({ postedAt: "soon" }))!.postedAt).toBeNull();
  });

  it("turns HTML into text without running anything together", () => {
    expect(htmlToText("<p>One &amp; two</p><ul><li>Java</li><li>C&#43;&#43;</li></ul><script>x()</script><p>5 &lt; 6</p>")).toBe("One & two\n\n- Java\n- C++\n5 < 6");
  });

  it("stays fast on hostile text", () => {
    for (const piece of ["<", "<li ", "<br ", "<a ", "<script ", "&#", "1 to ", "9 years ", "ai ", "experience ", "hybrid ", "\n ", "<script>", "&amp;", "&amp;amp;", "$1 to ", "$1,", "₹9", "salary ", "pay $1 ", "bangkok ", "relocate ", "role is based in ", "tbd "]) {
      const text = piece.repeat(40_000 / piece.length);
      const started = performance.now();
      toListing(raw({ title: text, description: htmlToText(text) || "x" }));
      expect(performance.now() - started, piece).toBeLessThan(1_500);
    }
  });
});

describe("the list of boards", () => {
  it("has each board once, with a token that is safe in a URL", () => {
    expect(new Set(BOARDS.map((b) => `${b.source}/${b.token}`)).size).toBe(BOARDS.length);
    for (const b of BOARDS) expect(b.token).toMatch(/^[\w.-]+$/);
  });
});
