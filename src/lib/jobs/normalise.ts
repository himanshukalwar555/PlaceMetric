/**
 * Turns what a job source says into our own terms: a role we cover, a city we cover, rupees a year. Whatever a source
 * does not say stays unknown; nothing here guesses. No `server-only`: the sync script imports this through tsx.
 */
import { extractSkills } from "../analysis/taxonomy";
import type { jobs, jobType, workMode } from "../db/schema";
import type { LOCATION_OPTIONS } from "../profile/rules";
import { dedupeKey } from "./dedupe";

export type City = (typeof LOCATION_OPTIONS)[number];
export type JobType = (typeof jobType.enumValues)[number];
export type Mode = (typeof workMode.enumValues)[number];

/** A row for `jobs`, without what the database sets. `postedAt` is null when the source does not say. */
export type Listing = Omit<typeof jobs.$inferInsert, "id" | "postedAt" | "firstSeenAt" | "lastSeenAt" | "isActive"> & { postedAt: Date | null };

// ── Role ─────────────────────────────────────────────────────────────────────

/** Work that shares words with our roles. This one looks at the title up to the first comma, dash or bracket: after it comes the team. */
const OTHER_HEAD =
  /\b(?:account|accounts|accountant|marketing|recruit\w*|talent|customer|success|management|vp|vice president|head|chief|quality|automation|hardware|firmware|embedded|mechanical|electrical|civil|network|networking|legal|finance|financial|audit\w*|partner|consultant|trainer|instructor|annotat\w*|writer|salesforce|sap|support|solutions?|security engineer)\b/i;
const OTHER_ANYWHERE = /\b(?:sales|pre-?sales|manager|director|qa|sdet|tests?|testing|tester|quality engineer|quality assurance|firmware|technical support)\b/i;
const headOf = (title: string) => title.split(/[,(|:–—]|-\s/)[0]!;

const ENGINEER = String.raw`(?:engineer(?:ing)?|developer|development|sde|swe|programmer|architect|intern)`;
const PRODUCT_MANAGER = /\bproduct (?:manager|owner)\b|\bassociate product manager\b|\bapm\b|^(?:senior |principal |lead )?product management\b/i;

/** In order: the first match wins, so the special comes before the general. Roles are the titles in `ROLES`. */
const ROLE_RULES: [RegExp, string][] = [
  [/\b(?:product|ui|ux|ui ?[/&-] ?ux|ux ?[/&-] ?ui|interaction|user experience) design(?:er)?\b/i, "Product Designer"],
  [/\bdata scien(?:ce|tist)|\b(?:applied|research|machine learning|ml|ai) scientist\b/i, "Data Scientist"],
  [new RegExp(String.raw`\b(?:machine learning|deep learning|computer vision|gen(?:erative)? ?ai|nlp|llms?|mlops|ml|mle|ai|ai/ml)\b.{0,60}\b${ENGINEER}\b|\b${ENGINEER}\b.{0,60}\b(?:machine learning|deep learning|computer vision|gen(?:erative)? ?ai|nlp|llms?|ml|ai)\b`, "i"), "Machine Learning Engineer"],
  [/\b(?:data|business|bi|business intelligence|product|analytics) analyst\b/i, "Data Analyst"],
  [/\b(?:devops|devsecops|sre|site reliability)\b|\b(?:platform|cloud|infrastructure) (?:operations )?engineer\b/i, "DevOps Engineer"],
  [new RegExp(String.raw`\b(?:android|ios|flutter|react native|mobile)\b.{0,40}\b${ENGINEER}\b|\b${ENGINEER}\b.{0,40}\b(?:android|ios|flutter|react native|mobile)\b`, "i"), "Mobile Developer"],
  [/\bfull[ -]?stack\b|\b(?:mern|mean)\b|\bweb developer\b/i, "Full-Stack Engineer"],
  [/\bfront[ -]?end\b|\bui (?:engineer|developer)\b|\b(?:react(?:\.?js)?|angular|vue(?:\.?js)?) (?:engineer|developer)\b/i, "Frontend Engineer"],
  [/\bback[ -]?end\b|\bsoftware (?:development )?(?:engineer(?:ing)?|developer|architect)\b|\bsde\b|\bmember of technical staff\b|(?:\b(?:java|python|golang|go|node(?:\.?js)?|php|ruby|api)|\.net) (?:engineer|developer)\b/i, "Backend Engineer"],
];

/** The role a title names, or null for work outside the 10 we cover: a listing is never put under a role it does not fit. */
export function roleForTitle(title: string): string | null {
  if (PRODUCT_MANAGER.test(title)) return /\b(?:director|head of|vice president|vp)\b/i.test(title) ? null : "Product Manager";
  if (OTHER_ANYWHERE.test(title) || OTHER_HEAD.test(headOf(title))) return null;
  return ROLE_RULES.find(([rule]) => rule.test(title))?.[1] ?? null;
}

// ── Place ────────────────────────────────────────────────────────────────────

const CITY_NAMES: [RegExp, City][] = [
  [/\b(?:bengaluru|bangalore|banglore)\b/i, "Bengaluru"],
  [/\b(?:hyderabad|secunderabad)\b/i, "Hyderabad"],
  [/\bpune\b/i, "Pune"],
  [/\bchennai\b/i, "Chennai"],
  [/\b(?:delhi|gurgaon|gurugram|noida|ghaziabad|faridabad|ncr)\b/i, "Delhi NCR"],
  [/\b(?:mumbai|thane)\b/i, "Mumbai"],
];

const cityIn = (place: string) => CITY_NAMES.find(([name]) => name.test(place))?.[1];
/** "India", "Bangalore, IND", "IN-Pune" or a city we cover. Not Hyderabad in Pakistan, nor Indiana. */
const isIndia = (place: string) => (/\bindia\b/i.test(place) || /\bIND\b|^IN(?:$|[ -])/.test(place) || !!cityIn(place)) && !/\bpakistan\b/i.test(place);
const isWorldwide = (place: string) => /\b(?:anywhere|worldwide|globally|global)\b/i.test(place) && !namesPlace(place);
/** True unless nothing is left once the words for working remotely are taken away. */
const namesPlace = (place: string) => /\p{L}/u.test(place.replace(/\b(?:remote|anywhere|worldwide|globally|global|hybrid|fully|in|the|world|work|from|home)\b/gi, ""));

/**
 * Where a listing can be done, or null when that is neither in India nor remote from India. A plain "Remote" on the
 * board of a company abroad mostly means its own country, so it counts only if no other place contradicts it.
 */
export function placeOf(input: { places: (string | null | undefined)[]; country?: string | null; others?: (string | null | undefined)[]; remote?: boolean }): { city: City | null; location: string } | null {
  const clean = (list: (string | null | undefined)[]) => list.flatMap((p) => (p ?? "").split(/[;|]/)).map((p) => p.trim()).filter(Boolean);
  const places = [...new Set(clean(input.places))];
  const others = clean([...(input.others ?? []), input.country]);
  const home = /^(?:in|ind|india)$/i.test(input.country?.trim() ?? "");

  // The country belongs to the first place.
  const indian = places.filter((p, i) => isIndia(p) || (home && i === 0 && namesPlace(p)));
  if (indian.length) {
    const city = indian.map(cityIn).find(Boolean) ?? (input.remote || indian.some((p) => /\bremote\b/i.test(p)) ? "Remote" : null);
    return { city, location: indian.join("; ") };
  }
  const open = places.find((p) => !namesPlace(p) && /\b(?:remote|anywhere|worldwide|global)/i.test(p)) ?? (places.length || !input.remote ? undefined : "Remote");
  if (!open) return null;
  const elsewhere = [...places, ...others].filter(namesPlace);
  return isWorldwide(open) || !elsewhere.length || elsewhere.some(isIndia) ? { city: "Remote", location: open } : null;
}

// ── Work mode, type, experience, salary ──────────────────────────────────────

/** From the title and place first, then from wording in the description that can only be about this job. */
export function modeFromText(heading: string, description: string): Mode | null {
  if (/\bhybrid\b/i.test(heading)) return "hybrid";
  if (/\b(?:remote|work from home|wfh)\b/i.test(heading)) return "remote";
  if (/\bhybrid (?:work|role|position|model|mode|setup|schedule|working)\b|\b(?:work ?(?:mode|model|type|place)|location)\b[^\n]{0,30}\bhybrid\b/i.test(description)) return "hybrid";
  if (/\b(?:fully|100%) remote\b|\bremote (?:role|position|job)\b|\b(?:work ?(?:mode|model|type|place)|location) ?[:–-] ?remote\b/i.test(description)) return "remote";
  if (/\bwork from office\b|\bon-?site (?:role|position|job)\b|\b(?:work ?(?:mode|model|type|place)) ?[:–-] ?(?:on-?site|in[ -]office)\b/i.test(description)) return "onsite";
  return null;
}

/** Null for part-time work, which we do not list. */
export function typeOf(title: string, stated: string | null | undefined): JobType | null {
  const text = (stated ?? "").toLowerCase();
  if (/\b(?:intern|internship)\b/i.test(title) || /intern(?:ship)?\b/.test(text)) return "internship";
  if (/part[ -]?time/.test(text) || /\bpart[ -]time\b/i.test(title)) return null;
  if (/contract|consultant|temporary|freelance/.test(text) || /\b(?:contract|contractor|freelance)\b/i.test(title)) return "contract";
  return "full_time";
}

const YEARS = String.raw`(\d{1,2}) ?(?:\+|(?:-|–|to) ?\d{1,2} ?\+?)? ?(?:years?|yrs?)\b`;
const EXPERIENCE = [new RegExp(String.raw`\b${YEARS}['’]?(?: of)?(?: [\w/,&-]{1,20}){0,6} (?:experience|exp)\b`, "i"), new RegExp(String.raw`\b(?:experience|exp) ?(?:required|needed|level)? ?(?::|-|–|of)? ?(?:minimum |at least )?${YEARS}`, "i")];

/** The least years asked for. Null when the text gives none, or a number that is more likely about the company. */
export function experienceFrom(listing: string): number | null {
  const text = listing.replace(/\s+/g, " ");
  const found = EXPERIENCE.map((r) => r.exec(text)).filter((m) => m !== null).sort((a, b) => a.index - b.index)[0];
  const years = Number(found?.[1] ?? NaN);
  return years <= 20 ? years : null;
}

type Pay = { min?: number | null; max?: number | null; currency?: string | null; period: "year" | "month" | "other" };

/** Rupees a year or a month, in lakhs a year. Other currencies, hourly pay and impossible amounts are left out, not converted. */
export function salaryLpa({ min, max, currency, period }: Pay): { salaryMinLpa: number | null; salaryMaxLpa: number | null } {
  const none = { salaryMinLpa: null, salaryMaxLpa: null };
  if (currency !== "INR" || period === "other") return none;
  const lakhs = (n: number | null | undefined) => (n ? Math.round(((n * (period === "month" ? 12 : 1)) / 100_000) * 10) / 10 : null);
  const [low, high] = [lakhs(min), lakhs(max)];
  if ([low, high].some((n) => n !== null && (n < 0.5 || n > 500)) || (low !== null && high !== null && low > high)) return none;
  return { salaryMinLpa: low, salaryMaxLpa: high };
}

// ── Text ─────────────────────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", bull: "•", hellip: "…", middot: "·", trade: "™", reg: "®", copy: "©", eacute: "é" };

export function decodeEntities(text: string) {
  return text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/** Readable plain text. Postgres refuses a NUL character in any text. */
export const cleanText = (text: string) =>
  text.replaceAll("\0", "").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** A tag ends before the next "<", and an unclosed script runs to the end: otherwise unclosed tags take quadratic time. */
export function htmlToText(html: string) {
  const text = html
    .replace(/<(script|style)\b[^<>]*>[^]*?(?:<\/\1>|$)/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<li\b[^<>]*>/gi, "\n- ")
    .replace(/<br\b[^<>]*>|<\/(?:p|div|ul|ol|h[1-6]|tr)>/gi, "\n")
    .replace(/<\/?[a-z][^<>]*>/gi, "");
  return cleanText(decodeEntities(text));
}

// ── Listing ──────────────────────────────────────────────────────────────────

export type RawListing = {
  source: Listing["source"];
  sourceId: string;
  title: string;
  company: string;
  publisher: string;
  redirectUrl: string;
  description: string;
  place: Parameters<typeof placeOf>[0];
  /** What the source calls the kind of employment. */
  employment?: string | null;
  mode?: Mode | null;
  pay?: Pay;
  postedAt?: string | number | null;
};

const oneLine = (text: string, max: number) => cleanText(text).replace(/\s+/g, " ").slice(0, max).trim();

/** Null for a listing we do not show: another kind of work, a place outside India that is not remote, or no https link. */
export function toListing(raw: RawListing, now = new Date()): Listing | null {
  const title = oneLine(raw.title, 200);
  const company = oneLine(raw.company, 200);
  const role = roleForTitle(title);
  const type = typeOf(title, raw.employment);
  const place = placeOf({ ...raw.place, remote: raw.place.remote ?? raw.mode === "remote" });
  const description = cleanText(raw.description);
  if (!role || !type || !place || !company || !description || !/^https:\/\/[^\s/]+/.test(raw.redirectUrl)) return null;
  const location = oneLine(place.location, 120);
  const posted = raw.postedAt ? new Date(raw.postedAt) : null;
  return {
    source: raw.source,
    sourceId: raw.sourceId,
    dedupeKey: dedupeKey({ company, title, city: place.city, location }),
    title,
    company,
    role,
    city: place.city,
    location,
    type,
    mode: raw.mode ?? modeFromText(`${title}\n${location}`, description),
    ...(raw.pay ? salaryLpa(raw.pay) : { salaryMinLpa: null, salaryMaxLpa: null }),
    // No source marks a salary as its own prediction today. One that does must set this.
    salaryIsEstimate: false,
    experienceMin: experienceFrom(`${title}\n${description}`),
    skills: extractSkills(`${title}\n${description}`).map((s) => s.name),
    description,
    publisher: oneLine(raw.publisher, 200) || company,
    redirectUrl: raw.redirectUrl,
    postedAt: posted && !Number.isNaN(+posted) ? (posted > now ? now : posted) : null,
  };
}
