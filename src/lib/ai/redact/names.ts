/**
 * The candidate's name. The account has one, but a resume may spell it differently
 * ("Priya K. Sharma"), have two columns so that its first line is "CONTACT", or belong to
 * someone who signed up with a nickname. So the name is also looked for in the text itself.
 */
import { usernames } from "./contacts";
import { AMBIGUOUS, NOT_NAMES, titleCaseLowerLines } from "./words";

export type CandidateNames = {
  /** What [CANDIDATE] is restored to. */
  display: string;
  /** Every word of every name found, and an unconfirmed name as one phrase. [CANDIDATE_1] is restored to the first, and so on. */
  parts: string[];
  /** How many of `parts`, from the start, belong to a name we are sure of. Only those together become [CANDIDATE]. */
  certain: number;
};

const CANDIDATE = "[CANDIDATE]";
const candidatePart = (index: number) => `[CANDIDATE_${index + 1}]`;

/** Real resumes stay far below both. Without them, 40,000 characters of "AAAA" or of new names become one huge pattern. */
const MAX_WORD = 40;
const MAX_PARTS = 40;

const NAME_WORD = new RegExp(String.raw`^\p{Lu}[\p{L}'’.-]{0,${MAX_WORD - 1}}$`, "u");
const HONORIFIC = /^(?:mr|mrs|ms|miss|dr|er|prof|shri|smt)\.?$/i;
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, "");
const isNameWord = (w: string) => NAME_WORD.test(w) && letters(w).length > 0 && !NOT_NAMES.has(letters(w));
const titleCase = (w: string) =>
  letters(w).length > 2 && w === w.toUpperCase() && !/\d/.test(w) ? w.toLowerCase().replace(/(?<!\p{L})\p{L}/gu, (c) => c.toUpperCase()) : w;

/** "Priya K. Sharma" gives Priya, K, Sharma. A student number in an account name counts as part of it; a bare number does not. */
function nameParts(name: string) {
  return name
    .replace(/@.*$/, "")
    .split(/[\s._,()]+/)
    .map((w) => w.replace(/^(\p{L}{3,})\d+$/u, "$1"))
    .filter((w) => w.length <= MAX_WORD && /\p{L}/u.test(w) && !HONORIFIC.test(w));
}
const displayName = (name: string) => (/\s/.test(name.trim()) ? name.trim().split(/\s+/) : nameParts(name)).map(titleCase).join(" ");

/** The name words at the start of a string: "Priya Sharma Backend Developer" gives Priya, Sharma. */
function leadingNameWords(words: string[]) {
  const taken: string[] = [];
  for (const w of words) {
    if (taken.length === 5 || !isNameWord(w)) break;
    taken.push(w);
    // "Rahul. Student.": a sentence ends the name, an initial does not.
    if (/\p{L}{2,}\.$/u.test(w)) break;
  }
  return taken;
}

/**
 * The resume without Markdown, HTML tags and decoration, which hide where a name starts and ends:
 * "# **Priya Sharma**", "<h1>Priya Sharma</h1>", "★ Priya Sharma ★". Only for finding names; the text itself keeps them.
 */
const withoutMarkup = (resume: string) =>
  resume.replace(/<\/?[a-z][^<>\n]{0,200}>|\p{So}+/giu, "\n").replace(/^ {0,3}#{1,6}|[*~`]+|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gmu, " ");

const DOCUMENT_TITLE = /^(?:curriculum vitae|r[eé]sum[eé]|cv|bio-?data|contact(?: me| details| info(?:rmation)?)?|personal (?:details|info(?:rmation)?|profile))\W*$/i;

/**
 * The first line of a resume that reads as a name: "Priya Sharma | Backend Developer", or PRIYA and
 * SHARMA on two lines. Unless the account or an email confirms it, the name must fill its part of
 * the line or be followed by a job title: a resume pasted without one starts "Processed 2 million ...".
 */
function headerName(resume: string, isConfirmed: (name: string) => boolean): string | null {
  const lines = resume.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 10);
  for (const [i, line] of lines.entries()) {
    const words = line.split(/[|•·,;([\t]|\s[-\u2010-\u2015]\s/u)[0]!.trim().split(/\s+/);
    const taken = leadingNameWords(words);
    const name = taken.join(" ");
    if (letters(name).length > 1) {
      if (taken.length === 1 && (line === name || (name.endsWith(".") && letters(name).length > 2))) {
        const next = lines[i + 1]?.split(/\s+/) ?? [];
        return next.length === 1 && isNameWord(next[0]!) ? `${name} ${next[0]}` : name;
      }
      const after = words[taken.length];
      const ends = !after || /\d/.test(after) || (/^\p{Lu}/u.test(after) && NOT_NAMES.has(letters(after)));
      if ((taken.length > 1 && ends) || isConfirmed(name)) return name;
    }
    // Only the document's own title, or a line of contact details, may come before the name.
    if (/\p{L}/u.test(line.replace(/\[[A-Z_]+\]/g, "")) && !DOCUMENT_TITLE.test(line)) return null;
  }
  return null;
}

const OTHER_NAMES =
  "father|mother|husband|wife|spouse|guardian|parent|brother|sister|company|employer|organi[sz]ation|project|product|brand|team|client|college|school|university|institute|course|degree|exam|event|file|user|domain|app|package|class|table|column|variable|function|host|repo|repository|dataset|model|book|paper|journal|manager|supervisor|guide|mentor|referee|reference|nick|pet|maiden|first|middle|last|given|family";
const FULL_NAME = new RegExp(String.raw`(?<!\p{L})(?<!(?:${OTHER_NAMES})(?:['’]?s|s['’])?\s{1,2})(?:full\s)?name\s{0,2}[:\u2013-]\s{0,2}([^\n|,:;[]{2,60})`, "giu");
const PART_NAME = /(?<!\p{L})(?:first|middle|last|given|family|sur)\s?name\s{0,2}[:\u2013-]\s{0,2}([^\n|,:;[]{2,40})/giu;

/** "Name: Priya Sharma" and "First Name: Priya", but not "Father's Name" or "Project Name". */
const labelledNames = (resume: string) =>
  [...resume.matchAll(FULL_NAME), ...resume.matchAll(PART_NAME)].map((m) => leadingNameWords(m[1]!.trim().split(/\s+/)).join(" ")).filter((n) => letters(n).length > 1);

/** Only the letters: "rohan.deshmukh98" gives "rohandeshmukh". */
const handles = (names: string[]) => names.map(letters).filter((h) => h.length >= 3);
const inHandle = (word: string, known: string[]) => letters(word).length >= 3 && known.some((h) => h.includes(letters(word)));

/** Lines, or parts of one, made only of name words: where the name is in a layout that does not start with it. */
const nameLines = (resume: string) =>
  resume
    .split(/[\n|•·,;()]/)
    .map((s) => s.trim().split(/\s+/))
    .filter((words) => words.length <= 5 && words.every(isNameWord))
    .map((words) => words.join(" "));

/** The name with the most confirmed words. The first one wins a tie: "Kiran Patel" at the top, not a project called "Cool Dashboard" by cooldude@example.com. */
function mostConfirmed(names: string[], confirmed: (name: string) => number): string | null {
  let best: { name: string | null; score: number } = { name: null, score: 0 };
  for (const name of names) {
    const score = confirmed(name);
    if (score > best.score) best = { name, score };
  }
  return best.name;
}

const INTRODUCTION = /(?:(?<!\p{L})my name(?: is|['’]s)|(?:^|[.!?\n]\s{0,3}|(?<!\p{L})(?:hi|hello|hey)[,!.]?\s{1,2}(?:everyone|sir|all)?[,.]?\s{0,2})myself)\s{1,3}([\p{L}'’.-]{2,20})(?:\s{1,3}(\p{Lu}[\p{L}'’.-]{1,20}))?/giu;

/** "My name is priya", "Myself Priya Sharma". */
const introducedNames = (text: string) =>
  [...text.matchAll(INTRODUCTION)]
    .map((m) => [m[1], m[2] && /^\p{Lu}/u.test(m[2]) ? m[2] : undefined].filter((w): w is string => !!w && !AMBIGUOUS.has(letters(w))))
    .map((words) => words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).replace(/[.'’-]+$/, "")).join(" "))
    .filter(Boolean);

/**
 * Collects the candidate's names from the account, the resume and anything else they wrote.
 * `raw` still has the emails and links that confirm a name; `resume` and `texts` do not.
 * A wrong guess does little harm, because every single word is restored exactly.
 */
export function findNames(accountName: string, { resume = "", raw = "", texts = [] }: { resume?: string; raw?: string; texts?: string[] }): CandidateNames {
  const used = usernames(raw).slice(0, MAX_PARTS);
  const known = handles(used);
  const account = nameParts(accountName).map(letters);
  /** How many words of a name the account, an email or a profile link confirms. */
  const confirmed = (name: string) => nameParts(name).filter((p) => inHandle(p, known) || (letters(p).length > 1 && account.includes(letters(p)))).length;
  const isConfirmed = (name: string) => confirmed(name) > 0;

  const plain = withoutMarkup(resume);
  const header = headerName(plain, isConfirmed);
  const labelled = labelledNames(plain);
  // The resume's own spelling is what [CANDIDATE] stands for, but only when something confirms it.
  const cased = titleCaseLowerLines(plain);
  const own = mostConfirmed([headerName(cased, isConfirmed) ?? "", ...nameLines(cased)], confirmed) ?? labelled.find((n) => n.includes(" ")) ?? null;

  const parts: string[] = [];
  const addPart = (part: string) => {
    if (parts.length < MAX_PARTS && !parts.some((p) => p.toLowerCase() === part.toLowerCase())) parts.push(part);
  };
  const add = (name: string | null) => (name ? nameParts(name) : []).forEach(addPart);
  // "PRIYA" in a header is written Priya; a guess keeps its spelling, in case it is not a name.
  add(own && displayName(own));
  add(displayName(accountName));
  const certain = parts.length;
  for (const name of [...labelled, ...texts.flatMap(introducedNames)]) add(name);
  // People reuse usernames, so "gshah98" from an email is also removed from "leetcode.com/gshah98".
  for (const u of used) if (u.length > 3 && !AMBIGUOUS.has(letters(u))) addPart(u);
  // An unconfirmed first line is replaced only as a whole: if it turns out to be "AUTOSAR Verification",
  // the word "verification" must survive everywhere else.
  if (header && header !== own) addPart(header);
  return { display: displayName(own ?? accountName), parts, certain };
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordPattern = (part: string) => escapeRegex(part).replace(/['’]/g, "['’]").replace(/-/g, "[-\\s]?").replace(/ /g, "\\s+");

/** Replaces the full name with [CANDIDATE] and single words of it with [CANDIDATE_1], [CANDIDATE_2] and so on. */
export function redactNames(text: string, { parts, certain }: CandidateNames): string {
  const usable = parts.map((part, index) => ({ part, index })).filter((p) => p.part.length > 1);
  if (!usable.length) return text;
  const anyOf = (list: typeof usable) => [...list].sort((a, b) => b.part.length - a.part.length).map((p) => wordPattern(p.part)).join("|");
  const sure = usable.filter((p) => p.index < certain);
  const placeholder = (index: number) => (parts.length === 1 ? CANDIDATE : candidatePart(index));
  const placeholderFor = (word: string) => placeholder(usable.find((p) => new RegExp(`^(?:${wordPattern(p.part)})$`, "iu").test(word))!.index);

  let out = text;
  // Two or more words of the name together, in any order, joined or with an initial between:
  // "SHARMA, Priya", "Priya K. Sharma", "priya_sharma", "priyasharma.dev".
  const between = String.raw`[\s.,_-]{0,3}(?:\p{L}\.?[\s.]{1,2})?`;
  if (sure.length > 1) out = out.replace(new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${anyOf(sure)})(?:${between}(?:${anyOf(sure)})){1,4}(?!\p{L})`, "giu"), CANDIDATE);
  // Straight after "I'm" or "my name is", a name that is also an everyday word ("Grace") is a name.
  out = out.replace(new RegExp(String.raw`(?<=(?<!\p{L})(?:i am|i['’]m|im|name is|name['’]s|myself|this is|call me)\s{1,2})(?:${anyOf(usable)})(?!\p{L})`, "giu"), placeholderFor);
  for (const { part, index } of usable) {
    if (AMBIGUOUS.has(letters(part))) continue;
    // Three letters or fewer match only as written: "Ram" is a name, "RAM" is memory.
    out = out.replace(new RegExp(String.raw`(?<![\p{L}\p{N}])(?:${wordPattern(part)})(?!\p{L})`, part.length <= 3 ? "gu" : "giu"), placeholder(index));
  }
  return out;
}

/** Puts the real name back into text the model wrote. */
export function restoreNames(text: string, { display, parts }: CandidateNames): string {
  return text.replace(/\[CANDIDATE(?:_(\d{1,2}))?\]/gi, (all, n?: string) => (n ? parts[Number(n) - 1] : display) || all);
}
