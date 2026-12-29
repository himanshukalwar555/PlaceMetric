import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { JobList } from "@/features/job-list";
import { JobSiteCard, JobSiteStrip, NoJobs } from "@/features/job-sites";
import { JobTracker } from "@/features/job-tracker";
import type { Opening, TrackedJob } from "@/lib/jobs/search";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

const opening = (over: Partial<Opening> = {}): Opening => ({
  id: "1", title: "Backend Engineer", company: "Acme", location: "Pune, India", type: "full_time", mode: null, salaryMinLpa: null, salaryMaxLpa: null, salaryIsEstimate: false, experienceMin: null, level: null,
  description: "Text", postedAt: "2026-12-26T00:00:00.000Z", fit: null, matched: [], missing: [], publisher: "LinkedIn", canApply: true, status: null, clickedAt: null, ...over,
});
const render = (...openings: Partial<Opening>[]) => renderToStaticMarkup(createElement(JobList, { groups: [{ key: "k", openings: openings.map(opening) }] }));
const links = (html: string) => html.match(/<a [\s\S]*?<\/a>/g) ?? [];

describe("apply link on a job card", () => {
  it("goes through our own address in a new tab and names the publisher", () => {
    const [link, ...others] = links(render({}));
    expect(others).toEqual([]);
    expect(link).toContain('href="/jobs/1/apply"');
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain("Apply on LinkedIn<");
  });

  it("names the company when there is no publisher, and is left out without an address", () => {
    expect(links(render({ publisher: "" }))[0]).toContain("Apply on Acme<");
    expect(links(render({ canApply: false }))).toEqual([]);
  });

  it("asks whether the person applied only after they opened it, and not once they said so", () => {
    const clickedAt = "2026-12-26T05:00:00.000Z";
    expect(render({})).not.toContain("Mark as applied");
    expect(render({ clickedAt })).toContain("You opened this on 26 Dec 2026. Did you apply?");
    expect(render({ clickedAt, status: "saved" })).toContain("Mark as applied");
    expect(render({ clickedAt, status: "applied" })).not.toContain("Mark as applied");
  });
});

describe("a job card", () => {
  it("counts look-alike openings and hides the others behind a button", () => {
    const html = render({}, { id: "2" }, { id: "3" });
    expect(html).toContain("3 openings");
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("the other 2 openings");
    expect(links(html)).toHaveLength(1);
    expect(render({})).not.toContain("openings");
  });

  it("labels the percentage as the skill match, and shows none without a resume", () => {
    const [withFit, without] = [render({ fit: 60 }), render({ fit: null })].map((html) => html.replace(/<[^>]+>/g, ""));
    expect(withFit).toContain("Skill match 60%");
    expect(without).not.toContain("Skill match");
  });

  it("says when the experience is not stated, and marks a predicted salary", () => {
    expect(render({})).toContain("Experience not stated");
    expect(render({ level: "senior" })).not.toContain("Experience");
    expect(render({ experienceMin: 2, level: "entry", salaryMinLpa: 6, salaryIsEstimate: true })).toMatch(/2\+ years · From ₹6 LPA \(estimated\)/);
  });
});

describe("the tracker", () => {
  const tracked = (over: Partial<TrackedJob> = {}): TrackedJob => ({ jobId: "9", status: "applied", notes: "Call Ravi", appliedAt: "2026-12-20T05:00:00.000Z", addedAt: "2026-12-19T05:00:00.000Z", title: "SDE", company: "Acme", city: "Pune", publisher: "Acme", canApply: true, clickedAt: null, closed: false, ...over });
  const html = (over?: Partial<TrackedJob>) => renderToStaticMarkup(createElement(JobTracker, { jobs: [tracked(over)] }));
  it("shows the status, notes and dates, and that a listing closed", () => {
    expect(html()).toMatch(/Applied 20 Dec 2026[\s\S]*Call Ravi/);
    expect(html()).not.toContain("Listing closed");
    expect(html({ closed: true, status: "saved" })).toMatch(/Listing closed[\s\S]*Added 19 Dec 2026/);
  });
});

describe("job site cards", () => {
  const profile = { targetRoles: ["Data Analyst"], preferredLocations: ["Pune"] };
  it.each([[JobSiteStrip, "Data Analyst jobs (from your profile) in Pune"], [JobSiteCard, "See the latest openings on job sites"], [NoJobs, "No matches here yet. Try these sites for Data Analyst jobs (from your profile) in Pune."]] as const)("%o links out in new tabs without tracking", (component, text) => {
    const html = renderToStaticMarkup(createElement(NuqsTestingAdapter, null, createElement(component, { profile })));
    expect(html).toContain(text);
    expect(links(html).map((l) => /Search on \w+/.exec(l)?.[0])).toEqual(["Search on LinkedIn", "Search on Naukri", "Search on Indeed"]);
    for (const l of links(html)) expect(l).toMatch(/^<a href="https:\/\/(?:www\.linkedin|www\.naukri|in\.indeed)\.com\/[^"]*" target="_blank" rel="noopener noreferrer"/);
    expect(html).not.toMatch(/<img|onclick|ping=/i);
  });
});
