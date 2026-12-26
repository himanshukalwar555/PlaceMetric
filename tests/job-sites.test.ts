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

const HOME = ["https://www.linkedin.com/jobs/search/?keywords=Data+Scientist&location=Bengaluru%2C+India", "https://www.naukri.com/data-scientist-jobs-in-bangalore", "https://in.indeed.com/jobs?q=Data+Scientist&l=Bengaluru"];
const REMOTE = ["https://www.linkedin.com/jobs/search/?keywords=Data+Scientist+remote&location=India", "https://www.naukri.com/remote-data-scientist-jobs", "https://in.indeed.com/jobs?q=Data+Scientist&l=Remote"];

describe.each([["strip", JobSiteStrip], ["card", JobSiteCard], ["empty state", NoJobs]] as const)("the job site %s", (_, card) => {
  it.each(["city", "mode"])("follows Remote being chosen as %s and taken back", async (filter) => {
    await show(card);
    expect(text()).toContain("Data Scientist jobs in Bengaluru");
    expect(hrefs()).toEqual(HOME);

    await choose(filter, filter === "city" ? "Remote" : "remote");
    expect(text()).toContain("remote Data Scientist jobs");
    expect(hrefs()).toEqual(REMOTE);

    await choose(filter, "");
    expect(text()).toContain("Data Scientist jobs in Bengaluru");
    expect(text()).not.toContain("remote");
    expect(hrefs()).toEqual(HOME);
  });

  it("follows the role and the city, starting from the filters in the URL", async () => {
    await show(card, "?city=Remote&role=Data+Analyst");
    expect(text()).toContain("remote Data Analyst jobs");
    await choose("city", "Pune");
    await choose("role", "Product Manager");
    expect(text()).toContain("Product Manager jobs in Pune");
    expect(hrefs()).toEqual(["https://www.linkedin.com/jobs/search/?keywords=Product+Manager&location=Pune%2C+India", "https://www.naukri.com/product-manager-jobs-in-pune", "https://in.indeed.com/jobs?q=Product+Manager&l=Pune"]);
  });
});
