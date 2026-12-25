/**
 * Contact details in free text: LinkedIn and GitHub links, emails and phone numbers.
 * Every quantifier is bounded and every pattern is anchored to the start of a token,
 * so a hostile 40,000-character resume cannot make one backtrack for seconds.
 */
import { SKILLS } from "../../analysis/taxonomy";

export const CONTACT_PLACEHOLDERS = { linkedin: "[LINKEDIN_URL]", github: "[GITHUB_URL]", email: "[EMAIL]", phone: "[PHONE]" } as const;

// ── LinkedIn and GitHub ─────────────────────────────────
const PATH = String.raw`[^\s|,;<>()\[\]{}"'•·]{0,200}`;
const LINKEDIN = new RegExp(String.raw`(?<![\w.@-])(?:https?:\/\/)?(?:[\w-]{1,20}\.){0,2}(?:linkedin\.com|lnkd\.in)\/(?:(?:in|pub)\/\s?)?${PATH}`, "giu");
const GITHUB = new RegExp(String.raw`(?<![\w.@-])(?:(?:https?:\/\/)?(?:[\w-]{1,20}\.){0,2}github(?:usercontent)?\.com\/\s?|git@github\.com:)${PATH}`, "giu");
const GITHUB_PAGES = new RegExp(String.raw`(?<![\w.@-])(?:https?:\/\/)?[\w-]{1,39}\.github\.io(?:\/${PATH})?`, "giu");
/** Narrow columns wrap links before the username or at a hyphen in it; join them so the tail isn't left behind. A slash after the username ends the link. */
const WRAPPED_LINK = /((?:[Ll]inked[Ii]n\.com\/(?:in\/)?|[Gg]it[Hh]ub\.com\/)(?:[^\s|,;]{0,200}[-_])?)\n(?=[a-z0-9])/gu;
const joinLinks = (text: string) => text.replace(WRAPPED_LINK, "$1");
/** A LinkedIn path on its own, as shown next to an icon: "in/priya-sharma-1234", or "in/priyasharma" with nothing around it. */
const BARE_LINKEDIN = /(?<![\p{L}\p{N}/._-])in\/(?=[\w%-]{0,60}[-\d])[\w%-]{5,100}|(?<=(?:^|[|•·\n])[^\p{L}\p{N}|•·\n]{0,3})in\/[\w%-]{4,100}(?=\s{0,2}(?:$|[|•·\n]))/gu;
/** "LinkedIn: priya-sharma", "GitHub/priyas". The handle, and what follows it, are checked by isHandle. */
const LABELLED_HANDLE = /(?<![\p{L}\p{N}./@-])(linkedin|github)((?:\s(?:id|handle|profile|username|url))?\s{0,2}[:/–-]\s{0,2}(?:in\/)?@?)([\w-]{3,60})(?![\w./-]|:\/\/)(?=(.{0,8}))/giu;

const SKILL_WORDS = new Set(SKILLS.flatMap((s) => [s.name, ...(s.aliases ?? [])]).map((s) => s.toLowerCase()));

/**
 * Handles carry a digit, hyphen or underscore, or are one lower-case word: not "GitHub: Actions", "GitHub/GitLab" or
 * "GitHub: built a CLI". A second site may follow: "GitHub: psdev and LinkedIn: ...".
 */
function isHandle(separator: string, handle: string, after: string) {
  if (SKILL_WORDS.has(handle.toLowerCase())) return false;
  if (/[\d_-]/.test(handle)) return true;
  return handle === handle.toLowerCase() && !/[–-]/.test(separator) && !/^ +(?!and \p{Lu})\p{Ll}/u.test(after);
}

function redactLinks(text: string) {
  return joinLinks(text)
    .replace(LINKEDIN, CONTACT_PLACEHOLDERS.linkedin)
    .replace(GITHUB, CONTACT_PLACEHOLDERS.github)
    .replace(GITHUB_PAGES, CONTACT_PLACEHOLDERS.github)
    .replace(BARE_LINKEDIN, CONTACT_PLACEHOLDERS.linkedin)
    .replace(LABELLED_HANDLE, (all, site: string, separator: string, handle: string, after: string) =>
      isHandle(separator, handle, after) ? `${site}${separator}${site.toLowerCase() === "github" ? CONTACT_PLACEHOLDERS.github : CONTACT_PLACEHOLDERS.linkedin}` : all,
    );
}

// ── Emails ──────────────────────────────────────────────
const LOCAL_CHAR = String.raw`[\p{L}\p{N}._%+'’-]`;
const LOCAL = `(?<!${LOCAL_CHAR})${LOCAL_CHAR}{1,100}`;
const MAIL_PROVIDER = "(?:gmail|googlemail|outlook|hotmail|live|yahoo|ymail|rediffmail|icloud|protonmail|proton)";
const EMAILS = [
  new RegExp(String.raw`${LOCAL}@(?:[\p{L}\p{N}-]{1,63}\.){1,5}\p{L}{2,24}`, "giu"),
  // PDFs split addresses around the @ or the dot. Only for mail providers, so "Intern @ Booking.com" survives.
  new RegExp(String.raw`${LOCAL}\s?@\s?${MAIL_PROVIDER}\s?\.\s?(?:com|co\s?\.\s?in|in|me|net)(?!\p{L})`, "giu"),
  // A college address split the same way, if it carries a roll number: "21bcs045 @ college.ac.in", not "Intern @ college.ac.in".
  new RegExp(String.raw`(?<!${LOCAL_CHAR})(?=${LOCAL_CHAR}{0,60}\d)(?=${LOCAL_CHAR}{0,60}\p{L})${LOCAL_CHAR}{3,64}\s?@\s?(?:[\p{L}\p{N}-]{1,63}\.){1,3}(?:(?:ac|edu)\.\p{L}{2}|edu)(?!\p{L})`, "giu"),
  // priya [at] example [dot] com
  new RegExp(String.raw`${LOCAL}\s{0,2}[\[({]\s?at\s?[\])}]\s{0,2}[\p{L}\p{N}-]{1,63}(?:\s{0,2}(?:\.|[\[({]\s?dot\s?[\])}])\s{0,2}[\p{L}\p{N}-]{2,63}){1,4}`, "giu"),
];

/**
 * The usernames in the person's email addresses and LinkedIn and GitHub links. They come from the patterns that
 * remove those details, so the word in "GitHub: built a CLI", "Recall@10" or "Speaker @ PyCon" is not one.
 */
export function usernames(original: string): string[] {
  const text = joinLinks(original);
  const emails = EMAILS.flatMap((pattern) => [...text.matchAll(pattern)]).map((m) => m[0].split(/[\s@[({]/)[0]!);
  const links = [...text.matchAll(/(?:linkedin\.com\/in|github\.com)\/([\w-]{3,64})/gi)].map((m) => m[1]!);
  const paths = [...text.matchAll(BARE_LINKEDIN)].map((m) => m[0].slice("in/".length));
  const labelled = [...text.matchAll(LABELLED_HANDLE)].filter((m) => isHandle(m[2]!, m[3]!, m[4]!)).map((m) => m[3]!);
  return [...new Set([...emails, ...links, ...paths, ...labelled])].filter((u) => u.length >= 3);
}

// ── Phone numbers ───────────────────────────────────────
const DASH = String.raw`\-\u2010-\u2015\u2212`;
const SEP = String.raw`[ .${DASH}]`;
const LOOSE = String.raw`[\s().\/${DASH}]{0,3}`;
const START = String.raw`(?<!\d)(?<!\d\.)`;
const END = String.raw`(?!\d)(?!\.\d)`;

/** A ten-digit Indian mobile number written in groups of these sizes. */
const mobile = (...sizes: number[]) => sizes.map((n, i) => (i ? String.raw`${SEP}\d{${n}}` : String.raw`[6-9]\d{${n - 1}}`)).join("");
const INDIAN_MOBILE = [
  mobile(10), mobile(5, 5), mobile(3, 3, 4), mobile(4, 3, 3), mobile(3, 4, 3), mobile(4, 6), mobile(6, 4),
  mobile(3, 7), mobile(2, 8), mobile(2, 4, 4), mobile(5, 3, 2), mobile(5, 2, 3),
].join("|");

const isYear = (s: string) => /^(?:19[5-9]\d|20[0-4]\d)$/.test(s);

/** Rules out what else looks like a phone number: "85 2019 2021", "60000-80000", "7000000000". */
function plausible(match: string) {
  const groups = match.match(/\d+/g) ?? [];
  if (groups.filter(isYear).length >= 2) return false;
  return groups.length === 1 ? !/0{5}$/.test(groups[0]!) : !groups.every((g) => /000$/.test(g));
}
const digitCount = (s: string) => s.replace(/\D/g, "").length;

const PHONES: { pattern: RegExp; accept?: (match: string) => boolean }[] = [
  // +91 and +1 take exactly ten more digits, so a year after the number isn't swallowed.
  { pattern: new RegExp(String.raw`\(?(?<![\p{L}\p{N}+])\+\s?\(?91\)?${LOOSE}(?:\(?0\)?${LOOSE})?\d(?:${LOOSE}\d){9}(?!\d)`, "gu") },
  { pattern: new RegExp(String.raw`\(?(?<![\p{L}\p{N}+])\+\s?\(?1\)?${LOOSE}[2-9](?:${LOOSE}\d){9}(?!\d)`, "gu") },
  // Any other country: + or 00, then 8 to 15 digits.
  { pattern: new RegExp(String.raw`\(?(?:(?<![\p{L}\p{N}+])\+\s?|(?<![\d:,.])00)\(?[1-9]\d{0,2}\)?(?:${LOOSE}\d){6,12}(?!\d)`, "gu") },
  { pattern: new RegExp(String.raw`${START}(?:\(?(?:0{1,2}91|91|0)\)?${SEP}{0,2})?(?:${INDIAN_MOBILE})${END}`, "gu"), accept: plausible },
  // Landline with its STD code: 022-23456789, (0120) 456 7890.
  { pattern: new RegExp(String.raw`${START}\(?0[1-9]\d{1,3}\)?${SEP}{0,3}\d{3,4}${SEP}?\d{3,4}${END}`, "gu"), accept: (m) => plausible(m) && digitCount(m) >= 10 && digitCount(m) <= 11 },
  // (415) 555-2671 and other 3-3-4 numbers.
  { pattern: new RegExp(String.raw`${START}\(?[2-9]\d{2}\)?${SEP}{1,2}\d{3}${SEP}\d{4}${END}`, "gu"), accept: plausible },
];
/** Whatever the grouping, a number after "Phone:" or "Mob no." is a phone number. */
const LABELLED_PHONE = new RegExp(
  String.raw`(?<!\p{L})((?:phone|ph|mobile|mob|cell|telephone|tel|contact|whats\s?app|landline|fax)(?!\p{L})\.?\s{0,2}(?:(?:no|number|num|nos)(?!\p{L})\.?)?\s{0,2}[:#.${DASH}]{0,2}\s{0,2})(\+?\(?\d(?:${LOOSE}\d){6,14})(?!\d)`,
  "giu",
);

function redactPhones(text: string) {
  let out = text;
  for (const { pattern, accept } of PHONES) out = out.replace(pattern, (m) => (!accept || accept(m) ? CONTACT_PLACEHOLDERS.phone : m));
  return out.replace(LABELLED_PHONE, (all, label: string, number: string) => (plausible(number) ? `${label}${CONTACT_PLACEHOLDERS.phone}` : all));
}

export function redactContacts(text: string) {
  let out = redactLinks(text);
  for (const pattern of EMAILS) out = out.replace(pattern, CONTACT_PLACEHOLDERS.email);
  return redactPhones(out);
}
