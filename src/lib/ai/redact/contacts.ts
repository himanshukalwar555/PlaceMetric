/**
 * Email addresses and phone numbers in free text. Every quantifier is bounded and every pattern is anchored to the
 * start of a token, so a hostile 40,000-character resume cannot make one backtrack for seconds.
 */
import { PLACEHOLDER } from "./placeholders";
import { DASH } from "./words";

// ── Emails ──────────────────────────────────────────────
const LOCAL_CHAR = String.raw`[\p{L}\p{N}._%+'’-]`;
const LOCAL = `(?<!${LOCAL_CHAR})${LOCAL_CHAR}{1,100}`;
const MAIL_PROVIDER = "(?:gmail|googlemail|outlook|hotmail|live|yahoo|ymail|rediffmail|icloud|protonmail|proton)";
export const EMAILS = [
  new RegExp(String.raw`${LOCAL}@(?:[\p{L}\p{N}-]{1,63}\.){1,5}\p{L}{2,24}`, "giu"),
  // PDFs split addresses around the @ or the dot. Only for mail providers, so "Intern @ Booking.com" survives.
  new RegExp(String.raw`${LOCAL}\s?@\s?${MAIL_PROVIDER}\s?\.\s?(?:com|co\s?\.\s?in|in|me|net)(?!\p{L})`, "giu"),
  // A college address split the same way, if it carries a roll number: "21bcs045 @ college.ac.in", not "Intern @ college.ac.in".
  // In plain letters, because three loops over \p{L} take 20 ms to compile.
  new RegExp(String.raw`(?<!${LOCAL_CHAR})(?=[\w.%+'’-]{0,60}\d)(?=[\w.%+'’-]{0,60}[a-z])[\w.%+'’-]{3,64}\s?@\s?(?:[\p{L}\p{N}-]{1,63}\.){1,3}(?:(?:ac|edu)\.\p{L}{2}|edu)(?!\p{L})`, "giu"),
  // priya [at] example [dot] com
  new RegExp(String.raw`${LOCAL}\s{0,2}[\[({]\s?at\s?[\])}]\s{0,2}[\p{L}\p{N}-]{1,63}(?:\s{0,2}(?:\.|[\[({]\s?dot\s?[\])}])\s{0,2}[\p{L}\p{N}-]{2,63}){1,4}`, "giu"),
];

// ── Phone numbers ───────────────────────────────────────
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
  for (const { pattern, accept } of PHONES) out = out.replace(pattern, (m) => (!accept || accept(m) ? PLACEHOLDER.phone : m));
  return out.replace(LABELLED_PHONE, (all, label: string, number: string) => (plausible(number) ? `${label}${PLACEHOLDER.phone}` : all));
}

export function redactContacts(text: string) {
  let out = text;
  for (const pattern of EMAILS) out = out.replace(pattern, PLACEHOLDER.email);
  return redactPhones(out);
}
