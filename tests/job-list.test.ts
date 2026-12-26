import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { JobList, type JobCard } from "@/features/job-list";

const card = (over: Partial<JobCard> = {}): JobCard => ({
  id: "1", title: "Backend Engineer", company: "Acme", location: "Pune, India", type: "full_time", mode: null, salaryMinLpa: null, salaryMaxLpa: null, salaryIsEstimate: false,
  description: "Text", postedAt: "2026-12-26T00:00:00.000Z", fit: null, matched: [], missing: [], saved: false, redirectUrl: "https://jobs.example/1?a=1", publisher: "LinkedIn", ...over,
});
const links = (over?: Partial<JobCard>) => renderToStaticMarkup(createElement(JobList, { jobs: [card(over)], hasResume: false })).match(/<a [\s\S]*?<\/a>/g) ?? [];

describe("apply link on a job card", () => {
  it("opens the stored address in a new tab and names the publisher", () => {
    const [link, ...others] = links();
    expect(others).toEqual([]);
    expect(link).toContain('href="https://jobs.example/1?a=1"');
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain("Apply on LinkedIn<");
  });

  it("names the company when there is no publisher", () => {
    expect(links({ publisher: "" })[0]).toContain("Apply on Acme<");
  });

  it("is left out for a demo job, which has no address", () => {
    expect(links({ redirectUrl: null })).toEqual([]);
  });
});
