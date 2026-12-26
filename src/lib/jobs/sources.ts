/**
 * The job sources: how to ask each one, and how its answer becomes listings. Only search terms and public board names
 * are sent, never anything about a user. An error here holds a short code and never a URL or a header, because the
 * sync stores it and prints it in a public log.
 */
import { z } from "zod";
import type { Board, BoardSource } from "./boards";
import { decodeEntities, htmlToText, toListing, type Listing, type Mode } from "./normalise";

export class SourceError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "SourceError";
  }
}

export type Fetched = {
  /** Listings the source returned. */
  total: number;
  /** Those we show. */
  listings: Listing[];
  /** Entries that did not have the fields we need. */
  unreadable: number;
};

type Fetch = typeof fetch;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function once(doFetch: Fetch, url: string, headers: Record<string, string>, timeoutMs: number): Promise<unknown> {
  let body: string;
  try {
    // A redirect could carry the key's header to another host.
    const res = await doFetch(url, { headers: { accept: "application/json", ...headers }, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      await res.body?.cancel();
      throw new SourceError(`http_${res.status}`);
    }
    body = await res.text();
  } catch (err) {
    if (err instanceof SourceError) throw err;
    throw new SourceError(err instanceof Error && /^(?:Timeout|Abort)Error$/.test(err.name) ? "timeout" : "network");
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new SourceError("not_json");
  }
}

const TEMPORARY = /^(?:network|timeout|http_429|http_5\d\d)$/;

async function getJson(doFetch: Fetch, url: string, { headers = {}, timeoutMs = 45_000, retryAfterMs = [] as number[] } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await once(doFetch, url, headers, timeoutMs);
    } catch (err) {
      const delay = retryAfterMs[attempt];
      if (delay === undefined || !(err instanceof SourceError) || !TEMPORARY.test(err.code)) throw err;
      await wait(delay);
    }
  }
}

/** Reads each entry by itself, so that one odd listing cannot hide the rest. The sync reports any that fail. */
function read<T>(entries: unknown[], schema: z.ZodType<T>, map: (entry: T) => Listing | null): Fetched {
  const parsed = entries.map((entry) => schema.safeParse(entry));
  const listings = parsed.flatMap((p) => (p.success ? (map(p.data) ?? []) : []));
  return { total: entries.length, listings, unreadable: parsed.filter((p) => !p.success).length };
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new SourceError("unexpected_shape");
  return value;
}
const field = (body: unknown, name: string) => (typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined);

// ── Company job boards ───────────────────────────────────────────────────────

const text = z.string().nullish();

const greenhouseJob = z.object({
  id: z.number(),
  title: z.string(),
  absolute_url: z.string(),
  content: z.string(),
  first_published: text,
  location: z.object({ name: text }).nullish(),
  offices: z.array(z.object({ name: text, location: text })).nullish(),
});

const leverJob = z.object({
  id: z.string(),
  text: z.string(),
  hostedUrl: z.string(),
  descriptionPlain: text,
  additionalPlain: text,
  lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
  categories: z.object({ location: text, allLocations: z.array(z.string()).nullish(), commitment: text }),
  country: text,
  workplaceType: text,
  createdAt: z.number().nullish(),
  salaryRange: z.object({ min: z.number().nullish(), max: z.number().nullish(), currency: text, interval: text }).nullish(),
});

const ashbyPay = z.object({ compensationType: text, interval: text, currencyCode: text, minValue: z.number().nullish(), maxValue: z.number().nullish() });
const ashbyAddress = z.object({ postalAddress: z.object({ addressLocality: text, addressCountry: text }).nullish() }).nullish();
const ashbyJob = z.object({
  id: z.string(),
  title: z.string(),
  jobUrl: z.string(),
  descriptionPlain: z.string(),
  employmentType: text,
  location: text,
  address: ashbyAddress,
  secondaryLocations: z.array(z.object({ location: text, address: ashbyAddress })).nullish(),
  isListed: z.boolean().nullish(),
  isRemote: z.boolean().nullish(),
  workplaceType: text,
  publishedAt: text,
  compensation: z.object({ summaryComponents: z.array(ashbyPay).nullish() }).nullish(),
});

type AshbyPlace = { location?: string | null; address?: z.infer<typeof ashbyAddress> };
/** The address fields name the city; `location` is free text, such as "HQ". A remote job has the address of an office, so there the text counts. */
function ashbyPlace({ location, address }: AshbyPlace, remote: boolean) {
  const { addressLocality: city, addressCountry: country } = address?.postalAddress ?? {};
  return city && country && !remote ? `${city}, ${country}` : location;
}

const MODES: Record<string, Mode> = { onsite: "onsite", "on-site": "onsite", hybrid: "hybrid", remote: "remote" };
const modeOf = (stated: string | null | undefined) => MODES[stated?.toLowerCase() ?? ""] ?? null;

const BOARDS: Record<BoardSource, { url: (token: string) => string; read: (body: unknown, company: string) => Fetched }> = {
  greenhouse: {
    url: (token) => `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`,
    read: (body, company) =>
      read(list(field(body, "jobs")), greenhouseJob, (j) =>
        toListing({
          source: "greenhouse", sourceId: String(j.id), title: j.title, company, publisher: company, redirectUrl: j.absolute_url,
          // The HTML itself arrives escaped.
          description: htmlToText(decodeEntities(j.content)),
          place: { places: [j.location?.name], others: j.offices?.flatMap((o) => [o.name, o.location]) },
          postedAt: j.first_published,
        }),
      ),
  },
  lever: {
    url: (token) => `https://api.lever.co/v0/postings/${token}?mode=json`,
    read: (body, company) =>
      read(list(body), leverJob, (j) =>
        toListing({
          source: "lever", sourceId: j.id, title: j.text, company, publisher: company, redirectUrl: j.hostedUrl,
          description: [j.descriptionPlain, ...(j.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`), j.additionalPlain].filter(Boolean).join("\n\n"),
          place: { places: [j.categories.location, ...(j.categories.allLocations ?? [])], country: j.country },
          employment: j.categories.commitment, mode: modeOf(j.workplaceType), postedAt: j.createdAt,
          pay: j.salaryRange ? { min: j.salaryRange.min, max: j.salaryRange.max, currency: j.salaryRange.currency, period: j.salaryRange.interval === "per-year-salary" ? "year" : j.salaryRange.interval === "per-month-salary" ? "month" : "other" } : undefined,
        }),
      ),
  },
  ashby: {
    url: (token) => `https://api.ashbyhq.com/posting-api/job-board/${token}?includeCompensation=true`,
    read: (body, company) =>
      read(list(field(body, "jobs")), ashbyJob, (j) => {
        if (j.isListed === false) return null;
        const mode = modeOf(j.workplaceType) ?? (j.isRemote ? "remote" : null);
        const pay = j.compensation?.summaryComponents?.find((c) => c.compensationType === "Salary");
        return toListing({
          source: "ashby", sourceId: j.id, title: j.title, company, publisher: company, redirectUrl: j.jobUrl, description: j.descriptionPlain,
          place: { places: [j, ...(j.secondaryLocations ?? [])].map((p) => ashbyPlace(p, mode === "remote")), country: j.address?.postalAddress?.addressCountry },
          employment: j.employmentType?.replace(/([a-z])([A-Z])/g, "$1 $2"), mode, postedAt: j.publishedAt,
          pay: pay ? { min: pay.minValue, max: pay.maxValue, currency: pay.currencyCode, period: pay.interval === "1 YEAR" ? "year" : pay.interval === "1 MONTH" ? "month" : "other" } : undefined,
        });
      }),
  },
};

/** All open listings of one company. A board has no quota, so a passing failure is worth two more tries. */
export async function fetchBoard(board: Board, doFetch: Fetch = fetch, retryAfterMs = [1_000, 4_000]): Promise<Fetched> {
  const { url, read } = BOARDS[board.source];
  return read(await getJson(doFetch, url(board.token), { retryAfterMs }), board.company);
}

// ── JSearch ──────────────────────────────────────────────────────────────────

const JSEARCH_HOST = "jsearch.p.rapidapi.com";

const jsearchJob = z.object({
  job_id: z.string().min(1),
  job_title: z.string(),
  employer_name: z.string(),
  job_publisher: text,
  job_apply_link: z.string(),
  job_description: z.string(),
  job_employment_types: z.array(z.string()).nullish(),
  job_is_remote: z.boolean().nullish(),
  job_location: text,
  job_city: text,
  job_state: text,
  job_country: text,
  job_posted_at_datetime_utc: text,
  job_min_salary: z.number().nullish(),
  job_max_salary: z.number().nullish(),
  job_salary_period: text,
  job_salary_string: text,
});

/**
 * `job_id` is base64 of "<listing>:<token>", and the token is new in every search. Only the first part names the
 * listing; with the whole id, every sync would add the same job again.
 */
export function jsearchId(jobId: string) {
  const [listing, token] = Buffer.from(jobId, "base64").toString("latin1").split(":");
  return token && /^[\w+/-]{8,}={0,2}$/.test(listing!) ? listing! : jobId;
}

export type Search = { role: string; city: string };

export const searchText = ({ role, city }: Search) => (city === "Remote" ? `${role} remote jobs in India` : `${role} jobs in ${city}`);

export function readJsearch(body: unknown): Fetched {
  return read(list(field(field(body, "data"), "jobs")), jsearchJob, (j) => {
    const period = j.job_salary_period?.toUpperCase();
    return toListing({
      source: "jsearch", sourceId: jsearchId(j.job_id), title: j.job_title, company: j.employer_name, publisher: j.job_publisher ?? "", redirectUrl: j.job_apply_link, description: j.job_description,
      place: { places: [j.job_city ? [j.job_city, j.job_state].filter(Boolean).join(", ") : j.job_location], country: j.job_country, remote: j.job_is_remote ?? false },
      employment: j.job_employment_types?.[0], mode: j.job_is_remote ? "remote" : null, postedAt: j.job_posted_at_datetime_utc,
      // The currency is only in the text. Someone upstream converts foreign rates to rupees a year, which `toListing` checks for.
      pay: { min: j.job_min_salary, max: j.job_max_salary, currency: /₹|\bINR\b|\bRs\b/i.test(j.job_salary_string ?? "") ? "INR" : null, period: period === "YEAR" ? "year" : period === "MONTH" ? "month" : "other" },
    });
  });
}

/** One request of the monthly quota, so it is never repeated by itself. */
export async function searchJsearch(search: Search, key: string, doFetch: Fetch = fetch): Promise<Fetched> {
  const params = new URLSearchParams({ query: searchText(search), page: "1", num_pages: "1", country: "in", date_posted: "week" });
  return readJsearch(await getJson(doFetch, `https://${JSEARCH_HOST}/search-v2?${params}`, { headers: { "x-rapidapi-key": key, "x-rapidapi-host": JSEARCH_HOST } }));
}
