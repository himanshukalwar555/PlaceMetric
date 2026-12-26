/**
 * Links that open a search on LinkedIn, Naukri or Indeed in the person's own browser. We never request these pages
 * ourselves, and opening one is not recorded.
 */
import type { LOCATION_OPTIONS } from "../profile/rules";

type City = (typeof LOCATION_OPTIONS)[number];
export type SearchTarget = { role: string; city: City | null };
export type SiteLink = { site: "LinkedIn" | "Naukri" | "Indeed"; url: string };

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const NAUKRI_CITY: Partial<Record<City, string>> = { Bengaluru: "bangalore" };
const LINKEDIN_CITY: Partial<Record<City, string>> = { "Delhi NCR": "Delhi, India" };

export function siteLinks({ role, city }: SearchTarget): SiteLink[] {
  const remote = city === "Remote";
  const place = remote ? null : city;

  const linkedin = new URL("https://www.linkedin.com/jobs/search/");
  linkedin.searchParams.set("keywords", role);
  linkedin.searchParams.set("location", place ? (LINKEDIN_CITY[place] ?? `${place}, India`) : "India");
  if (remote) linkedin.searchParams.set("f_WT", "2");

  const at = place ? (NAUKRI_CITY[place] ?? slug(place)) : null;
  const naukri = new URL(`https://www.naukri.com/${remote ? "remote-" : ""}${slug(role)}-jobs${at ? `-in-${at}` : ""}`);

  const indeed = new URL("https://in.indeed.com/jobs");
  indeed.searchParams.set("q", role);
  indeed.searchParams.set("l", remote ? "Remote" : (place ?? "India"));

  return [{ site: "LinkedIn", url: linkedin.href }, { site: "Naukri", url: naukri.href }, { site: "Indeed", url: indeed.href }];
}

/** What to search for: the filters first, then the profile's first target role and place. */
export function searchTarget(filters: { role: string | null; city: City | null }, profile: { targetRoles: string[]; preferredLocations: string[] } | null): SearchTarget {
  return { role: filters.role ?? profile?.targetRoles[0] ?? "Software Engineer", city: filters.city ?? (profile?.preferredLocations[0] as City | undefined) ?? null };
}

/** "Data Analyst jobs in Pune", "remote Data Analyst jobs". */
export const targetText = ({ role, city }: SearchTarget) => (city === "Remote" ? `remote ${role} jobs` : `${role} jobs in ${city ?? "India"}`);
