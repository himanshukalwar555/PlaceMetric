/**
 * What identifies a person on paper: date of birth, parents' names and ID numbers. Each is found by the label in front
 * of it, apart from a few ID numbers whose form looks like nothing else.
 */
import { readLine } from "./lines";
import { PLACEHOLDER } from "./placeholders";
import { DASH, NOT_NAMES } from "./words";

const START = String.raw`(?<![\p{L}\p{N}])`;

// ── Date of birth ───────────────────────────────────────
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY = String.raw`\d{1,2}(?:\s?(?:st|nd|rd|th))?`;
const GAP = String.raw`[\s.,/'’${DASH}]{1,3}`;
/** "12/03/2004", "12th of March, 2004", "March 12, 2004", "2004-03-12", "12032004", and a month or a year alone. */
export const DATE = [
  String.raw`${DAY}(?:${GAP})?(?:of\s)?${MONTH}(?!\p{L})(?:(?:${GAP})?(?:\d{4}|\d{2}))?`,
  String.raw`${MONTH}${GAP}(?:\d{4}|${DAY}(?!\d)(?:${GAP}(?:\d{4}|\d{2}(?!\d)))?)`,
  String.raw`\d{1,2}${GAP}\d{1,2}${GAP}(?:\d{4}|\d{2})`,
  String.raw`\d{4}${GAP}\d{1,2}${GAP}\d{1,2}`,
  String.raw`\d{8}`,
  String.raw`(?:19|20)\d{2}`,
].join("|");
const AGE = String.raw`(?:\s{0,2}[(,]?\s?(?:age[d\s:${DASH}]{0,4})?\d{2}\s?(?:years?|yrs?)(?:\sold)?\)?)?`;
/** The value may follow a few words ("Date of Birth & Place: Pune, 12/03/2004") or stand on a line of its own. */
const BIRTH_DATE = new RegExp(
  String.raw`${START}((?:date\s{0,2}of\s{0,2}birth|birth\s?(?:date|day)|year\sof\sbirth|d\s?\.?\s?o\s?\.?\s?b)(?!\p{L})[^\d\n]{0,25}(?:\n[^\p{L}\d\n]{0,4}){0,2})(?:${DATE})(?!\d)${AGE}`,
  "giu",
);
const BORN = new RegExp(String.raw`${START}(born\s{0,2}[:${DASH}]?\s{0,2}(?:(?:on|in)\s{1,2})?(?:the\s)?)(?:${DATE})(?!\d)`, "giu");

// ── ID numbers ──────────────────────────────────────────
const isYear = (s: string) => /^(?:19|20)\d\d$/.test(s);
/** A PAN or passport with spaces, masked or plain groups of four, or one word with two digits or more: "Student ID module" and "Certificate no. 3" stay. In plain letters, because \p{L} in these loops takes 35 ms to compile. */
const ID_VALUE = [
  String.raw`[A-Z]{5}\s?\d{4}\s?[A-Z]`,
  String.raw`[A-Z]\s\d{7}`,
  String.raw`[X*\d]{4}(?:[\s${DASH}][X*\d]{4}){1,3}`,
  String.raw`(?=[A-Z\d/_${DASH}]{0,30}?\d[A-Z/_${DASH}]{0,20}\d)[A-Z\d][A-Z\d/_${DASH}]{3,39}(?:\s\d{3,14}(?![\p{L}\d])){0,3}`,
].join("|");
const ID_END = String.raw`(?![\p{L}\d])`;
const LABELLED_ID = new RegExp(
  String.raw`${START}((?:aadhaa?r|adhaa?r|uid(?:ai)?|uan|abha|pan|passport|voter(?:['’]?s)?|driving|driver['’]?s|dl|licen[cs]e|ration|id|identity|identification|national|visa|student|university|college|candidate|applicant|application|roll|registration|regn?d?|enroll?ment|admission|hall\sticket|usn|prn|employee|emp|staff|member(?:ship)?|credential|certificate|certification|cert|pf|epf|esic?|gst(?:in)?)\.?` +
    String.raw`(?:\s?(?:card|licen[cs]e|identity|seat|ticket))?\.?\s?(?:no|number|num|nos|id|code)(?!\p{L})\.?(?:\s?(?:no|number)\.?(?!\p{L}))?\s{0,2}[:#=|${DASH}]{0,2}\s{0,3})(?:${ID_VALUE})${ID_END}`,
  "giu",
);
/** These need no "number" after them: "USN: 1RV21CS045", "Aadhaar - 2345 6789 0123", "PAN card: ABCPV1234K". */
const named = (label: string, value: string) => new RegExp(String.raw`${START}((?:${label})(?:\s?card)?\s{0,2}[:#=|${DASH}]{0,2}\s{0,3})(?:${value})${ID_END}`, "giu");
const NAMED_IDS = [
  named("aadhaa?r|adhaa?r|uid(?:ai)?|uan|abha|ssn", String.raw`[X*\d](?:[\s${DASH}]?[X*\d]){7,15}`),
  named("pan", String.raw`[A-Z]{5}\s?\d{4}\s?[A-Z]`),
  named(String.raw`usn|prn|passport|voter\sid|driving\slicen[cs]e`, ID_VALUE),
];
const ID_FORMATS: { pattern: RegExp; accept?: (match: string) => boolean }[] = [
  // PAN, on its own or inside a GST number: "ABCPV1234K".
  { pattern: new RegExp(String.raw`${START}(?:\d{2})?[A-Z]{5}\d{4}[A-Z](?:\d[A-Z][A-Z\d])?(?![\p{L}\p{N}])`, "gu") },
  // Passport "K1234567" and voter card "ABC1234567".
  { pattern: new RegExp(String.raw`${START}(?<!-)(?:[A-Z]|[A-Z]{3})\d{7}(?![\p{L}\p{N}])`, "gu") },
  { pattern: new RegExp(String.raw`${START}[A-Z]{2}[ ${DASH}]?\d{2}[ ${DASH}]?(?:19|20)\d{2}[ ${DASH}]?\d{7}(?![\p{L}\p{N}])`, "gu") },
  // Aadhaar, in fours. Three years or three round figures in a row are not one.
  {
    pattern: new RegExp(String.raw`${START}(?<![+.,${DASH}])[2-9]\d{3}[ ${DASH}]\d{4}[ ${DASH}]\d{4}(?![\p{L}\p{N}%+]|[.,]\d)`, "gu"),
    accept: (m) => {
      const groups = m.split(/\D/);
      return groups.filter(isYear).length < 2 && !groups.every((g) => g.endsWith("0"));
    },
  },
];

/** Before phone numbers, which would claim some of the same digits. */
export function redactBirthDatesAndIds(text: string) {
  let out = text.replace(BIRTH_DATE, `$1${PLACEHOLDER.birthDate}`).replace(BORN, `$1${PLACEHOLDER.birthDate}`);
  for (const pattern of [LABELLED_ID, ...NAMED_IDS]) out = out.replace(pattern, `$1${PLACEHOLDER.idNumber}`);
  for (const { pattern, accept } of ID_FORMATS) out = out.replace(pattern, (m) => (!accept || accept(m) ? PLACEHOLDER.idNumber : m));
  return out;
}

// ── Parents, guardians and other relatives ──────────────
const RELATION = "(?:(?:grand)?(?:father|mother)|parent|guardian|husband|wife|spouse)";
const SEPARATOR = String.raw`[:=|${DASH}]`;
const POSSESSIVE = "(?:['’]?s|s['’])?";
const RELATIVE_LABELS = [
  // "Father's Name : ", "Father's/Husband's Name", "my father name is ", "Name of Father: ". The name may be on the next line.
  // Without a colon or "is" it must have capitals: a tester's "father name must not be blank" is not one.
  { pattern: new RegExp(String.raw`(?<!\p{L})(?:${RELATION}${POSSESSIVE}(?:\s?(?:[/&]|or|and)\s?${RELATION}${POSSESSIVE})?\s{0,2}(?:full\s)?name|name\sof\s(?:the\s|my\s)?${RELATION})(?:\s(?:is|was)(?!\p{L})|\s{0,2}${SEPARATOR}{1,3})\s{0,3}`, "giu"), anyCase: true },
  { pattern: new RegExp(String.raw`(?<!\p{L})(?:${RELATION}${POSSESSIVE}(?:\s?(?:[/&]|or|and)\s?${RELATION}${POSSESSIVE})?\s{0,2}(?:full\s)?name|name\sof\s(?:the\s|my\s)?${RELATION})\s{1,3}(?:${SEPARATOR}\s{0,2})?`, "giu"), anyCase: false },
  // "Father: Mr. Ramesh Kumar". A "Guardian: Women Safety App" is a project, unless it is Mr.
  { pattern: new RegExp(String.raw`(?<!\p{L})(?:father|mother|parents|husband|wife|spouse|brother|sister|guardian(?=[\s:${DASH}]{1,5}(?:mr|mrs|ms|smt|shri|sri|dr)(?!\p{L})))\s{0,2}${SEPARATOR}{1,2}\s{0,3}`, "giu"), anyCase: false },
  // "S/O Ramesh Kumar", "D/o: Shri Ramesh"
  { pattern: /(?<![\p{L}\p{N}/])[SD]\s?\/\s?O(?!\p{L})[.:]{0,2}\s{0,2}/giu, anyCase: true },
  // "W/O Amit Rao", but not "w/o Internet access"; "son of Ramesh Kumar", but not "son of a farmer".
  { pattern: /(?<![\p{L}\p{N}/])(?:(?:W|[CcHh])\s?\/\s?[Oo](?!\p{L})[.:]{0,2}|(?:[Ss]on|[Dd]aughter|[Ww]ife)\sof)\s{0,2}/gu, anyCase: false },
  // "my father Ramesh Kumar", "My mother is Mrs. Sunita"
  { pattern: /(?<!\p{L})my\s(?:late\s)?(?:(?:grand)?(?:father|mother)|dad|mom|mum|papa|mummy|guardian|husband|wife|brother|sister|uncle|aunt)\s?,?\s{1,2}(?:is\s)?/giu, anyCase: false },
];
const HONORIFIC = /^(?:mr|mrs|ms|miss|smt|shri|sri|shree|dr|prof|er|adv|lt|col|capt|late)$/;
/** Words that end a name, typed with or without capitals. */
const NOT_A_RELATIVE = /^(?:a|an|the|and|or|is|was|are|has|have|had|he|she|who|which|it|its|we|they|as|by|to|into|works?|working|worked|runs?|owns?|retired|farmer|tongue|name|occupation|(?:fathers?|mothers?|guardians?|husbands?|wifes?|parents?|spouses?|brothers?|sisters?)|not|no|nil|na|none|required|mandatory|optional|missing|blank|empty|same|field|column|sex|marital|status|details?|pan|dob)$/;
const WORD = /[^\S\n]{0,2}\(?(\p{L}[\p{L}.'’-]{0,39})\)?(\s{0,2}:)?/uy;

/** Where the name that starts at `from` ends, or `from` if there is none. "Late Mr. Ramesh Kumar Date of Birth" ends after Kumar. */
function nameEnd(text: string, from: number, anyCase: boolean) {
  let end = from;
  let titled = false;
  for (let count = 0; count < 5; ) {
    WORD.lastIndex = end;
    const m = WORD.exec(text);
    if (!m || m[2]) break;
    const word = m[1]!.toLowerCase().replace(/[^\p{L}]/gu, "");
    if (HONORIFIC.test(word) && count === 0) {
      titled = true;
      end = WORD.lastIndex;
      continue;
    }
    // "A. P. J. Ramesh", but not "A farmer".
    const initial = /^\p{Lu}(?:\.\p{Lu})*\.?$/u.test(m[1]!) && (m[1]!.endsWith(".") || /^\s\p{Lu}/u.test(text.slice(WORD.lastIndex, WORD.lastIndex + 2)));
    if (!initial && (NOT_NAMES.has(word) || NOT_A_RELATIVE.test(word) || !(anyCase || titled || /^\p{Lu}/u.test(m[1]!)))) break;
    count++;
    end = WORD.lastIndex;
    // "My father is Ramesh. He ...": a sentence ends the name, an initial and "Mohd." do not.
    if ((/\p{L}{3,}\.$/u.test(m[1]!) && word !== "mohd") || text[end] === ",") break;
  }
  // An honorific alone is not a name.
  return /\p{L}/u.test(text.slice(from, end).replace(/\b(?:mr|mrs|ms|miss|smt|shri|sri|shree|dr|prof|er|adv|lt|col|capt|late)\b\.?/giu, "")) ? end : from;
}

/** In a table read column by column, the line after "Name of Father" is the next label ("D.O.B"), not the name. */
const isNextLabel = (text: string, label: RegExpExecArray, from: number) => label[0].includes("\n") && readLine(text.slice(from, from + 80).split("\n", 1)[0]!).label;

export function redactRelatives(text: string) {
  let out = text;
  for (const { pattern, anyCase } of RELATIVE_LABELS) {
    let done = 0;
    let next = "";
    for (const m of out.matchAll(pattern)) {
      const from = m.index + m[0].length;
      if (from < done || isNextLabel(out, m, from)) continue;
      let end = nameEnd(out, from, anyCase);
      if (end === from) continue;
      // "Parents: Ramesh Kumar and Sunita Devi"
      const and = /^\s?(?:&|\/|and(?=\s))\s?(?!I\s)/u.exec(out.slice(end, end + 8));
      if (and) end = Math.max(end, nameEnd(out, end + and[0].length, false));
      next += out.slice(done, from) + PLACEHOLDER.relative;
      done = end;
    }
    out = next + out.slice(done);
  }
  return out;
}
