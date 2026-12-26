// @vitest-environment happy-dom
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { act, createElement, Fragment, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JobFilters } from "@/features/job-filters";
import { JobSiteCard, JobSiteStrip, NoJobs } from "@/features/job-sites";
import { LOCATION_OPTIONS, ROLE_OPTIONS } from "@/lib/profile/rules";

const profile = { targetRoles: ["Data Scientist"], preferredLocations: ["Bengaluru", "Remote"] };
let root: Root, box: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

/** The filters next to a card. Nothing here plays the server, so only the browser can bring the card up to date. */
const show = (card: ComponentType<{ profile: typeof profile }>, searchParams = "") =>
  act(async () =>
    root.render(
      createElement(withNuqsTestingAdapter({ searchParams, hasMemory: true }), null, createElement(Fragment, null, createElement(JobFilters, { roles: ROLE_OPTIONS, cities: LOCATION_OPTIONS, defaultExp: "any" }), createElement("section", null, createElement(card, { profile })))),
    ),
  );
const choose = (filter: string, value: string) =>
  act(async () => {
    const select = box.querySelector<HTMLSelectElement>(`#job-${filter}`)!;
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
const text = () => box.querySelector("section p")!.textContent;
const hrefs = () => [...box.querySelectorAll("section a")].map((a) => a.getAttribute("href"));

const HOME = ["https://www.linkedin.com/jobs/search-results/?keywords=Data+Scientist&geoId=105214831", "https://www.naukri.com/data-scientist-jobs-in-bangalore", "https://in.indeed.com/jobs?q=Data+Scientist&l=Bengaluru"];
const REMOTE = ["https://www.linkedin.com/jobs/search/?keywords=Data+Scientist+remote&location=India", "https://www.naukri.com/remote-data-scientist-jobs", "https://in.indeed.com/jobs?q=Data+Scientist&l=Remote"];

describe.each([["strip", JobSiteStrip], ["card", JobSiteCard], ["empty state", NoJobs]] as const)("the job site %s", (_, card) => {
  it.each(["city", "mode"])("follows Remote being chosen as %s and taken back", async (filter) => {
    await show(card);
    expect(text()).toContain("Data Scientist jobs (from your profile) in Bengaluru");
    expect(hrefs()).toEqual(HOME);

    await choose(filter, filter === "city" ? "Remote" : "remote");
    expect(text()).toContain("remote Data Scientist jobs (from your profile)");
    expect(hrefs()).toEqual(REMOTE);

    await choose(filter, "");
    expect(text()).toContain("Data Scientist jobs (from your profile) in Bengaluru");
    expect(text()).not.toContain("remote");
    expect(hrefs()).toEqual(HOME);
  });

  it("follows the role and the city, starting from the filters in the URL", async () => {
    await show(card, "?city=Remote&role=Data+Analyst");
    expect(text()).toContain("remote Data Analyst jobs");
    expect(text()).not.toContain("profile");
    await choose("city", "Pune");
    await choose("role", "Product Manager");
    expect(text()).toContain("Product Manager jobs in Pune");
    expect(hrefs()).toEqual(["https://www.linkedin.com/jobs/search-results/?keywords=Product+Manager&geoId=114806696", "https://www.naukri.com/product-manager-jobs-in-pune", "https://in.indeed.com/jobs?q=Product+Manager&l=Pune"]);
  });

  it("names the profile's role only until the role filter is touched, and searches for no role with All roles", async () => {
    await show(card, "?city=Pune");
    expect(box.querySelector<HTMLSelectElement>("#job-role")!.selectedOptions[0]!.textContent).toBe("All roles");
    expect(text()).toContain("Data Scientist jobs (from your profile) in Pune");

    await choose("role", "Data Analyst");
    await choose("role", "any");
    expect(box.querySelector<HTMLSelectElement>("#job-role")!.selectedOptions[0]!.textContent).toBe("All roles");
    expect(text()).toMatch(/(?:for|Search) jobs in Pune/);
    expect(hrefs()).toEqual(["https://www.linkedin.com/jobs/search-results/?geoId=114806696", "https://www.naukri.com/jobs-in-pune", "https://in.indeed.com/jobs?l=Pune"]);

    await choose("city", "Remote");
    expect(text()).toMatch(/(?:for|Search) remote jobs/);
    expect(text()).not.toMatch(/Data|profile/);
    expect(hrefs()).toEqual(["https://www.linkedin.com/jobs/search/?keywords=remote&location=India", "https://www.naukri.com/remote-jobs", "https://in.indeed.com/jobs?l=Remote"]);
  });
});
