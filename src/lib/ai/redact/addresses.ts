/**
 * Postal addresses in free text. No single word proves an address ("Phase 2", "Auto Layout",
 * "500000 users"), so fragments are scored and joined: a cluster is an address when its
 * fragments add up to THRESHOLD. A city on its own is never removed.
 */
import { NOT_NAMES, PLACES, titleCaseLowerLines } from "./words";

export const ADDRESS_PLACEHOLDER = "[ADDRESS]";

const THRESHOLD = 3;

type Fragment = { start: number; end: number; score: number; street: boolean };

/** Matches a word in Title Case or CAPITALS, never lower case. */
const cased = (list: string) => list.split("|").flatMap((w) => (w === w.toUpperCase() ? [w] : [w, w.toUpperCase()])).join("|");

const DASH = String.raw`\-\u2010-\u2015\u2212`;
const WORD_START = String.raw`(?<![\p{L}\p{N}])`;
const WORD_END = String.raw`(?![\p{L}\p{N}])`;
const CAP = String.raw`\p{Lu}[\p{L}\p{N}.'’-]{0,24}`;
const PLACE = `(?:${PLACES.flatMap((p) => [p, p.toUpperCase()]).map((p) => p.replace(/ /g, String.raw`\s`)).join("|")})`;
const STATE_CODE = "(?:AP|AR|AS|BR|CG|CH|DL|GA|GJ|HP|HR|JH|JK|KA|KL|MH|MP|NCR|OD|PB|PY|RJ|TG|TN|TS|UK|UP|WB)";

// Indian PIN codes start 11–85 and never end in 000, which rules out round figures.
const PIN = String.raw`(?:1[1-9]|[2-7]\d|8[0-5])\d ?(?!000)\d{3}`;
const NOT_AMOUNT = String.raw`(?![\d%+])(?!\.\d)`;
/** A lower-case word after six digits makes them a count ("560001 users"), unless it starts a link or a label ("leetcode.com", "email:"). */
const PIN_END = String.raw`${NOT_AMOUNT}(?!\s{0,2}\p{Ll}{3}[\p{L}\p{N}-]{0,40}(?![\p{L}\p{N}:@-]|\.\p{L}))`;

const TYPES = cased(
  "Road|Street|Lane|Marg|Gali|Nagar|Layout|Colony|Enclave|Residency|Residences|Apartments|Apartment|Towers|Heights|Vihar|Chowk|Extension|Avenue|Boulevard|Parkway|Bazaar|Bazar|Puram|Gardens|Garden|Villas|Complex|Township|Hostel|Chawl|Bhavan|Bhawan|Sadan|Nivas|Niwas|Mansion|Quarters|Park|Circle|Junction",
);
const SHORT_TYPES = cased("Rd|St|Ave|Extn|Apts|Apt|Ln|Blvd");
const NUMBERED = cased("Cross|Main|Stage|Block|Street|Avenue|Lane|Road|Sector");

/** "Grid Layout", "Chrome Extension", "Ant Colony": the type word is a technical term here. */
const TECHNICAL = new Set(
  "auto grid page css constraint responsive flexbox flex fluid data memory ui web relative linear frame keyboard pcb vlsi chip circuit plant print magazine chrome browser firefox code file vs ant bee sports amusement theme car real silk office admin web".split(" "),
);
/** What may follow a street name; "Road Lane Detection" fails here. */
const AFTER_TYPE = new RegExp(String.raw`^\s{0,2}(?:$|[,.;:)|•\n\d\[${DASH}]|(?:${cased("West|East|North|South|Main|Cross|Road|Extension|Phase|Stage|Block|Near|Opp|Post")})${WORD_END}|${PLACE}${WORD_END})`, "u");

type Rule = {
  pattern: RegExp;
  score: number;
  street?: boolean;
  accept?: (match: RegExpExecArray, text: string) => boolean;
  /** Characters at the start of the match that are not part of the address. */
  skip?: (match: RegExpExecArray) => number;
};
const u = (source: string, flags = "gu") => new RegExp(source, flags);
const endsWell = (m: RegExpExecArray, text: string) => AFTER_TYPE.test(text.slice(m.index + m[0].length, m.index + m[0].length + 40));

const RULES: Rule[] = [
  { pattern: u(`${WORD_START}${PLACE}${WORD_END}`), score: 1 },
  { pattern: u(String.raw`${WORD_START}${STATE_CODE}(?=[\s,${DASH}]{1,3}${PIN})`), score: 1 },
  // PIN codes: labelled, after a known place, after "Town -", or (weakly) after any capitalised word.
  { pattern: u(String.raw`${WORD_START}(?:pin\s?code|pin|postal\s?code|zip\s?code|zip)\s{0,2}[:.${DASH}]{0,2}\s{0,2}\d{3} ?\d{3}(?!\d)`, "giu"), score: 3 },
  { pattern: u(String.raw`(?=${PIN})(?<=${WORD_START}(?:${PLACE}|${STATE_CODE})[\s,:.(${DASH}]{0,4})${PIN}${PIN_END}`), score: 2 },
  {
    pattern: u(String.raw`(?=${PIN})(?<=${WORD_START}(\p{Lu}\p{L}{3,20})\s{0,2}[,${DASH}]\s{0,2})${PIN}${PIN_END}`),
    score: 3,
    accept: (m) => !NOT_NAMES.has(m[1]!.toLowerCase()) && !/^(?:rank|score|roll|code|reg|registration|employee|licen[cs]e|number|ref|downloads|views)$/i.test(m[1]!),
  },
  { pattern: u(String.raw`(?=${PIN})(?<=${WORD_START}\p{Lu}\p{L}{3,20}\s)${PIN}${PIN_END}`), score: 1 },
  // "Flat No. 302", "H.No. 4-5-123/A", "Plot 7"
  { pattern: u(String.raw`${WORD_START}(?:flat|house|door|plot|shop|room|unit|apartment|apt|quarter|qtr|villa|survey|khasra|[hdfsr])\.?\s?(?:no|number|nos)\.?\s?[:#${DASH}]?\s?[\p{L}\d/${DASH}]{0,6}\d[\p{L}\d/${DASH}]{0,12}`, "giu"), score: 2, street: true },
  { pattern: u(String.raw`${WORD_START}(?:${cased("Flat|Plot|Apartment|Apt|Villa|Shop|House")})\s?[#${DASH}]?\s?\p{Lu}?-?\d{1,5}(?:[/${DASH}]\w{1,4})?(?![%\d])`), score: 2, street: true },
  // "MG Road", "Shanti Colony", "HSR Layout", "T. Nagar", "Indiranagar"
  {
    pattern: u(String.raw`${WORD_START}(?:(\p{Lu}[\p{L}'’-]{1,24}|\p{Lu}\.)\s)?(${CAP})\s(?:(?:${TYPES})(?:\s(?:${cased("East|West|North|South")}))?|(?:${SHORT_TYPES})(?=\.?\s{0,2}(?:[,\n\d${DASH}]|$)))${WORD_END}`),
    score: 2,
    street: true,
    accept: (m, text) => endsWell(m, text) && !TECHNICAL.has(m[2]!.toLowerCase()),
    // "Intern MG Road": the job title in front stays.
    skip: (m) => (m[1] && NOT_NAMES.has(m[1].toLowerCase()) ? m[1].length + 1 : 0),
  },
  { pattern: u(String.raw`${WORD_START}\p{Lu}[\p{Ll}]{3,20}nagar${WORD_END}`), score: 2, street: true, accept: (m) => !PLACES.includes(m[0]) },
  // "5th Cross", "4th Block", "Sector 62", "Phase II"
  { pattern: u(String.raw`${WORD_START}\d{1,3}\s?(?:st|nd|rd|th|ST|ND|RD|TH)\s(?:\p{Lu}\s)?(?:${NUMBERED})(?:\s(?:${cased("Road|Street|Main")}))?${WORD_END}`), score: 2, street: true },
  { pattern: u(String.raw`${WORD_START}(?:${cased("Sector")})\s?[${DASH}]?\s?\d{1,3}\p{Lu}?${WORD_END}`), score: 2, street: true },
  { pattern: u(String.raw`${WORD_START}(?:${cased("Phase|Block|Stage|Wing|Tower|Building|Ward")})\s?[${DASH}]?\s?(?:\d{1,3}\p{Lu}?|[IVX]{1,4}|\p{Lu})${WORD_END}`), score: 1 },
  { pattern: u(String.raw`${WORD_START}\d{1,2}\s?(?:st|nd|rd|th|ST|ND|RD|TH)\s(?:${cased("Floor|Phase")})${WORD_END}`), score: 1 },
  // "Near City Mall", "S/O Ramesh Kumar", "Village Rampur", "Dist. Begusarai"
  { pattern: u(String.raw`${WORD_START}(?:${cased("Near|Opp|Opposite|Behind|Beside")})\.?\s${CAP}(?:\s${CAP}){0,3}`), score: 1 },
  { pattern: u(String.raw`${WORD_START}[SDWC]\s?\/\s?[Oo]\.?\s?:?\s?${CAP}(?:\s${CAP}){0,3}`), score: 1 },
  {
    pattern: u(String.raw`${WORD_START}(?:${cased(String.raw`Village|Vill|Post Office|Post|P\.O\.|Taluk|Taluka|Tehsil|Mandal|District|Dist`)})\.?\s?[:${DASH}]?\s?(${CAP})`),
    score: 2,
    street: true,
    accept: (m) => !/^(?:graduate|graduation|grad|doctoral|production|level|topper|rank|winner|court|deployment|processing|launch)/i.test(m[1]!),
  },
  // "221B Baker Street", "12 Rose Drive"; US ZIP and UK postcodes only support an address.
  { pattern: u(String.raw`${WORD_START}\d{1,5}\p{Lu}?\s(?:${CAP}\s){1,3}(?:${cased("Drive|Court|Place|Terrace|Square|Way")})${WORD_END}`), score: 2, street: true, accept: endsWell },
  { pattern: u(String.raw`${WORD_START}\p{Lu}{2}\s\d{5}(?:-\d{4})?${WORD_END}`), score: 1 },
  { pattern: u(String.raw`${WORD_START}\p{Lu}{1,2}\d[\p{Lu}\d]?\s\d\p{Lu}{2}${WORD_END}`), score: 1 },
];

const SMALL_WORDS = new Set(["and", "of", "the", "no", "near", "opp", "post", "in", "at", "dist", "east", "west", "north", "south", "new"]);

/** Whether the text between two fragments reads as part of one address: "Koramangala, " but not "\nEducation\n". */
function joins(gap: string) {
  if (gap.length > 45 || /[|•·;[\]@]/.test(gap) || gap.split("\n").length > 2) return false;
  const parts = gap.match(/[\p{L}\p{N}'’.&/-]+/gu) ?? [];
  if (parts.length > 5) return false;
  return parts.every((w) => {
    if (/^\d/.test(w)) return /^\d{1,4}\p{Lu}?$/u.test(w) && !/^(?:19|20)\d\d$/.test(w);
    if (!/\p{L}/u.test(w)) return true;
    const lower = w.toLowerCase().replace(/[^\p{L}]/gu, "");
    return SMALL_WORDS.has(lower) || (/^\p{Lu}/u.test(w) && !NOT_NAMES.has(lower));
  });
}

/** A house number before a street, with at most two words between: "B-204, ", "4-5-123/A, ", "#17, Koramangala ". */
const HOUSE_NUMBER = /(?<![\p{L}\p{N}/.-])((?:#\s?)?(?:\p{Lu}{1,2}\s?[-/]?\s?)?\d{1,5}(?:[-/][\p{L}\d]{1,5}){0,4}\p{Lu}?)\s?,?\s{1,2}((?:\p{Lu}[\p{L}.'’-]{1,24}\s){0,2})$/u;

function fragments(text: string): Fragment[] {
  const found: Fragment[] = [];
  for (const { pattern, score, street = false, accept, skip } of RULES) {
    for (const m of text.matchAll(pattern)) {
      if (!accept || accept(m, text)) found.push({ start: m.index + (skip?.(m) ?? 0), end: m.index + m[0].length, score, street });
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Fragment[] = [];
  for (const f of found) {
    const last = merged.at(-1);
    if (last && f.start < last.end) {
      last.end = Math.max(last.end, f.end);
      last.score = Math.max(last.score, f.score);
      last.street ||= f.street;
    } else merged.push({ ...f });
  }
  return merged;
}

const NEXT_PIN = new RegExp(String.raw`[\s,:.(${DASH}]{0,4}${PIN}${NOT_AMOUNT}`, "uy");

/** The end of an address with the PIN code straight after it, which goes whatever follows: "MG Road, Pune 411001 and I like Java". */
function endWithPin(text: string, end: number) {
  NEXT_PIN.lastIndex = end;
  return NEXT_PIN.test(text) ? NEXT_PIN.lastIndex : end;
}

function addressSpans(text: string): { start: number; end: number }[] {
  const clusters: Fragment[] = [];
  for (const f of fragments(text)) {
    const last = clusters.at(-1);
    if (last && joins(text.slice(last.end, f.start))) {
      last.end = f.end;
      last.score += f.score;
    } else {
      const house = f.street ? HOUSE_NUMBER.exec(text.slice(Math.max(0, f.start - 60), f.start)) : null;
      const isHouse = house && !/^(?:19|20)\d\d$/.test(house[1]!) && joins(house[2]!);
      clusters.push(isHouse ? { ...f, start: f.start - house[0].length, score: f.score + 1 } : { ...f });
    }
  }
  return clusters.filter((c) => c.score >= THRESHOLD).map((c) => ({ start: c.start, end: endWithPin(text, c.end) }));
}

/** "Address: ...", taking in the lines the address continues on. */
const LABEL = /(?<![\p{L}\p{N}])(?<!(?:e-?mail|ip|mac|web|url|memory)\s)((?:(?:Residential|Permanent|Present|Current|Correspondence|Mailing|Postal|Home|Local)\s)?(?:Address|ADDRESS|Residence|RESIDENCE)\s{0,2}[:\u2013-]\s{0,2})/giu;
const NEXT_LABEL = /^\s*[\p{L}][\p{L} .'’/]{1,28}\s?:/u;
const MAX_LABELLED = 160;

function labelledSpans(text: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  for (const m of text.matchAll(LABEL)) {
    // "to address: ..." is a verb; a label is capitalised or starts its line.
    const word = m[1]!.trimStart();
    if (!/^\p{Lu}/u.test(word) && !/(?:^|\n)\s*$/.test(text.slice(Math.max(0, m.index - 3), m.index))) continue;
    const start = m.index + m[0].length;
    // A longer address is cut below, so there is no need to look further for its end.
    const area = text.slice(0, start + MAX_LABELLED + 80);
    let end = start;
    for (let line = 0; line < 5; line++) {
      const newline = area.indexOf("\n", end);
      const lineEnd = newline === -1 ? area.length : newline;
      const stop = text.slice(end, lineEnd).search(/[|•[]|\s\p{Lu}\p{L}+(?:\s\p{L}+)?\s?:/u);
      if (stop !== -1) {
        end += stop;
        break;
      }
      const continues = /[,\u2013-]\s*$/.test(text.slice(end, lineEnd));
      end = lineEnd;
      const next = text.slice(lineEnd + 1, lineEnd + 80);
      if (!continues || newline === -1 || !next.trim() || NEXT_LABEL.test(next)) break;
      end = lineEnd + 1;
    }
    // A paste without line breaks: stop at the last address fragment, or after a sensible length.
    if (end - start > MAX_LABELLED) {
      const inside = fragments(text.slice(start, start + MAX_LABELLED));
      end = endWithPin(text, start + (inside.at(-1)?.end ?? text.slice(start, start + MAX_LABELLED).lastIndexOf(" ")));
    }
    while (end > start && /[\s,]/.test(text[end - 1]!)) end--;
    if (end > start) spans.push({ start, end });
  }
  return spans;
}

function replaceSpans(text: string, spans: { start: number; end: number }[]) {
  let out = "";
  let at = 0;
  for (const s of spans.sort((a, b) => a.start - b.start)) {
    if (s.start >= at) out += text.slice(at, s.start) + ADDRESS_PLACEHOLDER;
    at = Math.max(at, s.end);
  }
  return out + text.slice(at);
}

export function redactAddresses(text: string) {
  const labelled = replaceSpans(text, labelledSpans(text));
  return replaceSpans(labelled, addressSpans(titleCaseLowerLines(labelled)));
}
