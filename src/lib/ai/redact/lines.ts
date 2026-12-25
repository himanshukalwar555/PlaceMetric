/**
 * What each line of a resume is, for sections.ts: a heading, a personal line, or a line about work. Reads text whose
 * names and details are already placeholders.
 */
import { SKILLS } from "../../analysis/taxonomy";
import { DASH, letters } from "./words";

export type Kind =
  /** Headings: a personal section, one that is personal only if personal lines follow, a declaration, any other. */
  | "personal" | "maybePersonal" | "declaration" | "heading"
  /** In capitals like a heading, but not one we know: in a list of values it is one of them. */
  | "capitals"
  /** Personal wherever it is: "Gender: Male". */
  | "private"
  /** Only values that personal sections have: "Male", "English, Hindi". */
  | "value"
  /** "Label: value", for any other label. */
  | "row"
  | "name" | "work" | "blank" | "other";

export type Line = {
  kind: Kind;
  /** A label on its own, with its value on a later line. */
  label: boolean;
  /** The line without bullets, numbering, Markdown and HTML. */
  text: string;
};

/** Longer lines are paragraphs, and stay. */
const MAX_LINE = 200;
const anyOf = (list: string) => `(?:${list.trim().split(/\s+/).join("|")})`;

// ── Headings ────────────────────────────────────────────
// Compared by their letters alone, because designed PDFs give "P E R S O N A L I N F O R M AT I O N".
const PERSONAL = /^(?:my|other|key)?(?:person(?:al|el|nel)(?:and)?(?:contact|family|basic|other|social|professional)?|(?:contact|family|basic)(?:and)?personal|family|passport|identity|kyc)(?:details?|info|information|data|particulars?|dossier|vitae|records?|facts|memorand(?:um|a)|minutiae|snippets|biodata)(?:and(?:hobbies|interests|languages|declaration))?$/;
/** These also head a summary, or the whole resume. */
const MAYBE_PERSONAL = /^(?:personal(?:profile|background|summary)?|familybackground|bio(?:data)?|(?:my|self|basic|general|other|additional|candidates?|applicants?)(?:details?|info|information|profile)|particulars|details|vital(?:statistics|information))$/;
const DECLARATION = /^(?:self|personal|candidates?)?(?:decl[ae]ration|declartion|undertaking|affirmation|disclaimer)s?(?:by(?:the)?candidate|ofcandidate|andsignature)?$/;
/** Any other section: a line made only of these words. */
const HEADING = new RegExp(
  `^${anyOf(`
    about academics? accolades accomplishments? achievements? activities activity additional affiliations and areas? aspirations? attended attributes awards? background career certificates? certifications? co coding communication
    competenc(?:y|ies) completed computer conferences? contact contributions? core courses? coursework credentials? curricular details domain education(?:al)? employment executive experiences? expertise exposure extra extracurriculars?
    fields? functional games goals? hackathons? held highlights history hobb(?:y|ies) honou?rs in industrial industry information interests? internships? interpersonal it key knowledge languages? leadership links major matrix me
    memberships? minor my objectives? of online operating organi[sz]ations? other overview papers? participations? patents? personal personality plant platforms? portfolio positions? presentations? professional proficienc(?:y|ies)
    profiles? program(?:me)?s? programming projects? publications? qualifications? qualit(?:y|ies) recognitions? references? relevant research responsibilit(?:y|ies) results? roles? scholarships? scholastic scores selected seminars?
    sets? skills? social soft software sports? statement strengths? subjects? summary symposiums? synopsis systems? technical technolog(?:y|ies) tech tests? the tools trainings? traits undertaken visits? volunteer(?:ing)?
    weakness(?:es)? web webinars? work workshops?`)}{1,8}$`,
);

// ── Personal lines ──────────────────────────────────────
const RELATION = "(?:father|mother|parents?|guardian|husband|wife|spouse|brother|sister|siblings?)";
const POSSESSIVE = "(?:['’]?s|s['’])?";
const PRIVATE_LABEL = new RegExp(
  `^(?:${[
    // "Father's Name", "Mother's Occupation", and "Father: [RELATIVE]": on its own, "Parent" is also a component.
    String.raw`${RELATION}${POSSESSIVE}(?:\s?[/&]\s?${RELATION}${POSSESSIVE})?(?:\s(?:full\s)?(?:name|occupation|profession|job|income|qualification|contact|mobile|phone)(?:\s(?:no|number)\.?)?|(?=\s?[:=${DASH}]{0,2}\s?\[RELATIVE\]))`,
    String.raw`name\sof\s(?:the\s|my\s)?${RELATION}`,
    String.raw`(?:date|place|year)\s?of\s?birth(?:\s[/&]\s?(?:place|age))?|birth\s?(?:date|day|place)|d\s?\.?\s?o\s?\.?\s?b\.?`,
    String.raw`(?:marital|civil)\s?status|nationality|citizenship|religion|(?:sub\s?)?caste|blood\s?group|mother\stongue|native\s(?:place|language)|gender|sex`,
    String.raw`languages?\s(?:i\s)?know(?:n|s)?|known\slanguages?`,
    String.raw`(?:aadhaa?r|pan|passport|voter(?:\sid)?|driving\slicen[cs]e)(?:\s(?:card|no|number|details|status|validity)\.?){0,3}`,
  ].join("|")})(?!\\p{L})`,
  "iu",
);
/** ": Male" or "- Male", but not the hyphen of "PAN-India". */
const SEPARATED = new RegExp(String.raw`^\s?(?:[:=]|[${DASH}]{1,2}(?![\p{L}\p{N}]))`, "u");
/** Not personal in themselves, but labels of the same table. They stand alone when a table is read column by column. */
const LABEL_ALONE =
  /^(?:father|mother|parents|guardian|husband|wife|spouse|brothers?|sisters?|siblings?|(?:full|first|middle|last|sur|candidate['’]?s)?\s?name|age|category|community|height|weight|(?:mobile|phone|contact|telephone|whatsapp)(?:\s(?:no|number)\.?)?|e-?mail(?:\s(?:id|address))?|(?:(?:permanent|present|current|local|home|residential|postal|correspondence)\s)?address|city|state|country|pin\s?code)$/iu;
const ROW = new RegExp(String.raw`^(\p{L}[\p{L}\s.'’/&()-]{1,40}?)\s{0,3}(?:[:=]|\s[${DASH}]\s)(.*)$`, "u");

export const HUMAN_LANGUAGE = anyOf(`
  english hindi marathi tamil telugu kannada malayalam bengali bangla gujarati punjabi urdu odia oriya assamese sanskrit konkani tulu kashmiri sindhi nepali bhojpuri maithili rajasthani marwari haryanvi manipuri mizo khasi bodo
  dogri santali kodava garhwali kumaoni chhattisgarhi magahi french german spanish japanese chinese mandarin korean arabic russian italian portuguese dutch persian`);
const VALUE_WORD = anyOf(`
  male female transgender others? single unmarried un-married married divorced widow(?:ed|er)? indian hindu(?:ism)? muslim islam christian(?:ity)? sikh(?:ism)? jain(?:ism)? buddhis[tm] parsi general open obc sc st ews
  positive negative ve yes no nil na none valid available years? yrs? old cms? kgs? ft feet inch(?:es)? and to by birth read reading write writing speak speaking spoken fluent(?:ly)? native good basic a b o ab m f ${HUMAN_LANGUAGE}`);
const VALUE = new RegExp(String.raw`^(?:[^\p{L}[]|\[(?:RELATIVE|DATE_OF_BIRTH|ID_NUMBER)\]|(?<!\p{L})${VALUE_WORD}(?!\p{L})){1,${MAX_LINE}}$`, "iu");
const ONLY_DETAILS = /^(?:\[(?:EMAIL|PHONE|ADDRESS|LINK|LINKEDIN_URL|GITHUB_URL)\]|[^\p{L}[])+$/u;
const ONLY_NAME = /^[^\p{L}\p{N}[]*\[CANDIDATE(?:_\d{1,2})?\][^\p{L}\p{N}]*$/u;

// ── Lines about work ────────────────────────────────────
const TECHNOLOGIES = SKILLS.filter((s) => s.category !== "Soft skills" && s.category !== "Product & Business").map((s) => s.name).filter((name) => name.length > 2 || /\W/.test(name));
export const TECHNICAL = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${TECHNOLOGIES.map((name) => name.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&")).join("|")}|[bm]\.?\s?(?:tech|sc|com|c\.?a)|[bm]\.\s?e|mba|ph\.?\s?d|diploma|c?gpa|ms\s(?:office|word|excel))(?![\p{L}\p{N}])` +
    String.raw`|\d\s?%|(?:19|20)\d\d\s?[${DASH}]\s?(?:(?:19|20)\d\d|present|current|now|till)`,
  "iu",
);
const WORK_LABEL = /skill|experience|educat|qualif|project|certif|objective|summary|training|intern|achieve|award|tool|technolog|software|programming|framework|database|responsib|company|college|universit|institut|degree|percentage|designation|employ/i;
const WORK = new RegExp(
  String.raw`(?<!\p{L})${anyOf(`
    engineer(?:s|ing)? developers? designers? analysts? architects? managers? consultants? interns? internship trainee associate executive officer administrator tester scientist programmer lecturer teacher student graduate fresher
    experienced? skills? skilled projects? teams? roles? career professional compan(?:y|ies) organi[sz]ations? universit(?:y|ies) college institute school pvt ltd limited degree bachelors? masters? built developed designed created led
    implemented managed improved reduced increased automated worked achieved won winner awards? hackathons? certified certificates? courses? rank prize secured scored participated presented published software web apps? applications? systems? data`)}(?!\p{L})`,
  "iu",
);
const BULLET = /^\s*(?:[•▪●◦‣➢➤✓✔*·]|[-–—]\s)/u;

const MARKUP = /<\/?[a-z][^<>]{0,200}>|[*`~#|\\]+|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/giu;
const NUMBERING = /^(?:[^\p{L}\p{N}:[(]+|\(?(?:\d{1,2}[.)]|[IVX]{1,4}[.)]|[A-Za-z]\))\s)+/u;
const PAGE_NUMBER = /^page\s?\d{1,2}(?:\s?(?:of|\/)\s?\d{1,2})?$/i;

export function readLine(raw: string): Line {
  const text = raw.slice(0, 2 * MAX_LINE).replace(MARKUP, " ").replace(/\s+/g, " ").replace(NUMBERING, "").trim();
  const line = (kind: Kind, label = false): Line => ({ kind, label, text });
  if (!/[\p{L}\p{N}]/u.test(text) || PAGE_NUMBER.test(text)) return line("blank");
  if (raw.length > MAX_LINE) return line("work");

  // "knowledge." is the end of a sentence, not a heading.
  const key = text.length > 90 || text.includes("[") || /\p{Ll}\.$/u.test(text) ? "" : letters(text).slice(0, 60);
  if (PERSONAL.test(key)) return line("personal");
  if (DECLARATION.test(key)) return line("declaration");
  if (MAYBE_PERSONAL.test(key)) return line("maybePersonal");
  if (HEADING.test(key)) return line("heading");
  // "Personal Details: Male, unmarried", "Declaration: I hereby declare ..."
  const before = letters(/^[^:\d[]{8,40}:/u.exec(text)?.[0] ?? "");
  if (PERSONAL.test(before)) return line("personal");
  if (DECLARATION.test(before)) return line("declaration");

  const label = PRIVATE_LABEL.exec(text)?.[0];
  if (label) {
    const value = text.slice(label.length);
    if (!/[\p{L}\p{N}[]/u.test(value)) return line("private", true);
    // A value has to follow: "Gender classification" and "Date of Birth validation" are projects.
    const fits = VALUE.test(value) || (SEPARATED.test(value) && !/^(?:gender|sex)$/i.test(label));
    if (fits && !TECHNICAL.test(value)) return line(isAllPrivate(raw) ? "private" : "row");
  }
  if (text.startsWith(":") || (VALUE.test(text) && !TECHNICAL.test(text))) return line("value");
  if (ONLY_NAME.test(text)) return line("name");
  if (ONLY_DETAILS.test(text)) return line("row");
  if (LABEL_ALONE.test(text.replace(/[\s:=-]+$/, ""))) return line("row", true);
  const row = ROW.exec(text);
  if (row) {
    const [, name, value] = row as unknown as [string, string, string];
    const isWork = WORK_LABEL.test(name) || TECHNICAL.test(value) || (WORK.test(value) && !LABEL_ALONE.test(name));
    return line(isWork ? "work" : "row", !value.trim());
  }
  if (text.length <= 45 && text === text.toUpperCase() && /\p{Lu}{3}/u.test(text) && !text.includes("[")) return line("capitals");
  return line(BULLET.test(raw) || TECHNICAL.test(text) || WORK.test(text) ? "work" : "other");
}

/** Whether nothing but personal fields shares the line: not in "DOB: [DATE_OF_BIRTH] | Pune | [PHONE]". */
function isAllPrivate(raw: string) {
  const fields = raw.split(/[|•·\t]/).filter((f) => /\p{L}/u.test(f));
  if (fields.length < 2) return true;
  // "| Father's Occupation | Farmer |" is a label and its value.
  if (fields.length === 2 && readLine(fields[0]!).label) return true;
  return fields.every((f) => ["private", "value"].includes(readLine(f).kind));
}
