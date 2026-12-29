/**
 * The filters of the jobs page, which live in the URL. Shared by the server, which queries by them, and the browser, which
 * edits them, so nothing here may import `server-only`. A value that is not on a list counts as not given.
 */
import { createLoader, createSerializer, parseAsInteger, parseAsNumberLiteral, parseAsString, parseAsStringLiteral, type inferParserType } from "nuqs/server";
import { LOCATION_OPTIONS, ROLE_OPTIONS, type CareerStatus } from "../profile/rules";

export const TYPE_LABELS = { full_time: "Full-time", internship: "Internship", contract: "Contract" } as const;
export const MODE_LABELS = { onsite: "On-site", hybrid: "Hybrid", remote: "Remote" } as const;
export const LEVEL_LABELS = { entry: "Entry (0–2 years)", mid: "Mid (3–5 years)", senior: "Senior (6+ years)" } as const;
export const POSTED_LABELS = { "1": "Last 24 hours", "7": "Last 7 days", "30": "Last 30 days", "90": "Last 90 days", any: "Any time" } as const;
export const SOURCE_LABELS = { company: "Company careers pages", sites: "Job sites" } as const;
export const SORT_LABELS = { newest: "Newest first", match: "Best match" } as const;
export const STATUS_LABELS = { saved: "Saved", applied: "Applied", interviewing: "Interviewing", offer: "Offer", rejected: "Rejected" } as const;
export const MAX_NOTES = 2000;
export const SALARY_OPTIONS = [3, 6, 10, 15, 25, 40] as const;

export type Level = keyof typeof LEVEL_LABELS;
export type ApplicationStatus = keyof typeof STATUS_LABELS;

const keysOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as T[];
export const STATUSES = keysOf(STATUS_LABELS);
/**
 * Null from the literal lists means "any". `role` and `exp` also have a written-out "any", because without a value the profile
 * decides: `exp` for the list, `role` only for the links to job sites.
 */
export const jobParams = {
  q: parseAsString.withDefault(""),
  role: parseAsStringLiteral([...ROLE_OPTIONS, "any"]),
  city: parseAsStringLiteral(LOCATION_OPTIONS),
  mode: parseAsStringLiteral(keysOf(MODE_LABELS)),
  type: parseAsStringLiteral(keysOf(TYPE_LABELS)),
  exp: parseAsStringLiteral([...keysOf(LEVEL_LABELS), "any"]),
  posted: parseAsStringLiteral(keysOf(POSTED_LABELS)).withDefault("90"),
  salary: parseAsNumberLiteral(SALARY_OPTIONS),
  source: parseAsStringLiteral(keysOf(SOURCE_LABELS)),
  /** Not a filter: clearing the filters keeps it. Without a resume, the page shows the newest first whatever it says. */
  sort: parseAsStringLiteral(keysOf(SORT_LABELS)).withDefault("newest"),
  /** Given: the tracker, with this status or all of them. Not given: the openings. */
  status: parseAsStringLiteral(["all", ...STATUSES]),
  page: parseAsInteger.withDefault(1),
};
export type JobParams = inferParserType<typeof jobParams>;

export const loadJobParams = createLoader(jobParams);
const serialize = createSerializer(jobParams);
export const jobsUrl = (params: Partial<JobParams>) => serialize("/jobs", params);

/** Students see entry-level jobs until they ask for others. */
export const defaultLevel = (status: CareerStatus | null | undefined): Level | "any" => (status === "student" ? "entry" : "any");

const formatter = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
/** The same text on the server and in the browser, wherever they are. */
export const dayLabel = (iso: string) => formatter.format(new Date(iso));
