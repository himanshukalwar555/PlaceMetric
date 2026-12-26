/**
 * Links that open a search on LinkedIn, Naukri or Indeed in the person's own browser. We never request these pages
 * ourselves, and opening one is not recorded. The browser builds them from the filters, so no `server-only` here.
 *
 * What the filters become:
 * - Role and city: the search words and the place on every site.
 * - Remote, chosen as city or as work mode: the word "remote" in the search. A city chosen as well is kept. LinkedIn has a
 *   parameter for it (`f_WT=2`), but it is undocumented: if it ever stops working, the search silently shows office jobs,
 *   while a word stays visible in the search box. Indeed also takes "Remote" as the place, used when there is no city.
 * - On-site and hybrid: nothing. Listings rarely use those words, so searching for them would hide most jobs. The card
 *   does not mention them either.
 */
import type { LOCATION_OPTIONS } from "../profile/rules";
import type { JobParams } from "./filters";

type City = Exclude<(typeof LOCATION_OPTIONS)[number], "Remote">;
export type SearchTarget = { role: string; city: City | null; remote: boolean };
export type SearchProfile = { targetRoles: string[]; preferredLocations: string[] };
export type SiteLink = { site: "LinkedIn" | "Naukri" | "Indeed"; url: string };

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const NAUKRI_CITY: Partial<Record<City, string>> = { Bengaluru: "bangalore" };
const LINKEDIN_CITY: Partial<Record<City, string>> = { "Delhi NCR": "Delhi, India" };

export function siteLinks({ role, city, remote }: SearchTarget): SiteLink[] {
  const linkedin = new URL("https://www.linkedin.com/jobs/search/");
  linkedin.searchParams.set("keywords", remote ? `${role} remote` : role);
  linkedin.searchParams.set("location", city ? (LINKEDIN_CITY[city] ?? `${city}, India`) : "India");

  const at = city ? `-in-${NAUKRI_CITY[city] ?? slug(city)}` : "";
  const naukri = new URL(`https://www.naukri.com/${remote ? "remote-" : ""}${slug(role)}-jobs${at}`);

  const indeed = new URL("https://in.indeed.com/jobs");
  indeed.searchParams.set("q", remote && city ? `${role} remote` : role);
  indeed.searchParams.set("l", city ?? (remote ? "Remote" : "India"));

  return [{ site: "LinkedIn", url: linkedin.href }, { site: "Naukri", url: naukri.href }, { site: "Indeed", url: indeed.href }];
}

/**
 * What to search for: the filters first, then the profile's first target role and city. The profile's city is left out of a
 * remote search, and its "Remote" counts only when no city is on it and no other work mode is chosen.
 */
export function searchTarget({ role, city, mode }: Pick<JobParams, "role" | "city" | "mode">, profile: SearchProfile | null): SearchTarget {
  const places = profile?.preferredLocations ?? [];
  const home = (places.find((p) => p !== "Remote") as City | undefined) ?? null;
  const chosen = city === "Remote" ? null : city;
  const remote = city === "Remote" || mode === "remote" || (!city && !mode && !home && places.includes("Remote"));
  return { role: role ?? profile?.targetRoles[0] ?? "Software Engineer", city: chosen ?? (remote ? null : home), remote };
}

/** "Data Analyst jobs in Pune", "remote Data Analyst jobs", "remote Data Analyst jobs in Pune". */
export const targetText = ({ role, city, remote }: SearchTarget) => `${remote ? "remote " : ""}${role} jobs${city ? ` in ${city}` : remote ? "" : " in India"}`;
