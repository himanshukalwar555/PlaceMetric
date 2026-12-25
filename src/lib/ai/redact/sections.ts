/**
 * Drops the personal part of a resume: "Personal Details", "Bio-data", "Declaration" and the like. None of it is about
 * the person's work, so it is left out, not replaced. Where the end of a section is unclear it ends early: a personal
 * line left behind is still caught by its own label, but a skill that goes with the section is lost.
 */
import { DATE } from "./identity";
import { HUMAN_LANGUAGE, readLine, TECHNICAL, type Line } from "./lines";
import { DASH } from "./words";

/** No section goes on for longer, so one heading cannot take the rest of a resume with it. */
const MAX_LINES = 60;
/** Lines of a personal section that are neither personal nor about work: more hobbies, a few sentences. */
const MAX_UNKNOWN = 8;

const isHeading = ({ kind }: Line) => kind === "personal" || kind === "maybePersonal" || kind === "declaration" || kind === "heading";

class Lines {
  readonly raw: string[];
  private readonly read: Line[] = [];
  private readonly declarations: boolean[] = [];
  constructor(text: string) {
    this.raw = text.split("\n");
  }
  get length() {
    return this.raw.length;
  }
  at(i: number): Line {
    return (this.read[i] ??= readLine(this.raw[i]!));
  }
  /** Whether a declaration starts here. Its sentence can go on for some lines. Remembered, because every section above asks again. */
  startsDeclaration(i: number): boolean {
    return (this.declarations[i] ??=
      DECLARATION_START.test(this.at(i).text) &&
      DECLARES.test(
        this.next(i, 4)
          .map((l) => l.text)
          .join(" "),
      ));
  }
  /** Up to `count` lines from `from` on, without blank ones. */
  next(from: number, count: number): Line[] {
    const found: Line[] = [];
    for (let i = from; i < this.length && i < from + 3 * count && found.length < count; i++) if (this.at(i).kind !== "blank") found.push(this.at(i));
    return found;
  }
}

/** "Hobbies" on its own is a heading, but in a table that is read column by column it is one of the labels. */
function isLabel(lines: Lines, i: number, labelsBefore: number) {
  const { kind, label, text } = lines.at(i);
  if (kind !== "heading") return label;
  const next = lines.next(i + 1, 1)[0];
  return !!next?.label || !!next?.text.startsWith(":") || labelsBefore > 1 || (labelsBefore === 1 && /^(?:hobb|interest|strength|language)/i.test(text));
}

/**
 * The line after the last one of a personal section. Under a heading everything goes until the next one. Without a
 * heading only personal lines go, and labels on their own only with values that fit them.
 */
function sectionEnd(lines: Lines, from: number, underHeading: boolean): number {
  let end = from;
  let fits = underHeading;
  let unknown = 0;
  /** Labels without a value yet: read column by column, all the values of a table come after all its labels. */
  let waiting = 0;
  let labelsInARow = 0;
  let i = from;
  for (; i < Math.min(lines.length, from + MAX_LINES); i++) {
    const line = lines.at(i);
    if (line.kind === "blank") continue;
    const label = isLabel(lines, i, labelsInARow);
    if ((isHeading(line) && !label) || (!waiting && (line.kind === "name" || line.kind === "capitals")) || lines.startsDeclaration(i)) {
      if (underHeading) end = i;
      break;
    }
    if (line.kind === "work") break;
    labelsInARow = label ? labelsInARow + 1 : 0;
    if (label) waiting++;
    else if (line.kind === "private" || line.kind === "value") {
      fits = true;
      if (line.kind === "value" && waiting) waiting--;
    } else if (waiting) waiting--;
    else if (!underHeading) break;
    else if (line.kind === "other") {
      // These go only if the section turns out to end at a heading, or with the resume.
      if (++unknown > MAX_UNKNOWN) break;
      continue;
    }
    end = i + 1;
  }
  if (underHeading && i === lines.length) return i;
  return fits ? end : from;
}

// ── Declarations ────────────────────────────────────────
const DECLARE = "(?:declare|certify|affirm|confirm|assure|state|undertake|pledge|vouch)";
const HEREBY = String.raw`(?:here\s?by|solemnly)`;
const DECLARES = new RegExp(
  [
    String.raw`^(?:i|we)(?!\p{L})[^.:]{0,100}(?<!\p{L})${HEREBY}(?!\p{L})[^.:]{0,60}(?<!\p{L})${DECLARE}`,
    String.raw`^(?:i|we)(?!\p{L})[^.:]{0,40}(?<!\p{L})${DECLARE}(?!\p{L})[^.:]{0,100}(?<!\p{L})(?:above|information|details|particulars|statements?|given|furnished)(?!\p{L})[^.:]{0,100}(?<!\p{L})(?:true|correct|accurate)(?!\p{L})`,
    String.raw`^(?:i|we|all|the|above|this|that|hereby|information)(?!\p{L})[^:]{0,220}(?<!\p{L})(?:true|correct|accurate)(?!\p{L})[^:]{0,120}(?<!\p{L})(?:knowledge|belief)(?!\p{L})`,
  ].join("|"),
  "iu",
);
/** How every form of DECLARES starts: a quick test before the slow one. */
const DECLARATION_START = /^(?:i|we|all|the|above|this|that|hereby|information)(?!\p{L})/iu;

/** "Place : Nagpur", "Date: 05/06/2026 ([CANDIDATE])", "Date: Place:", "Signature of the candidate", "Yours faithfully," or the name. */
const SIGN_OFF = new RegExp(
  [
    String.raw`^\(?(?:place|dated?|(?:(?:candidate|applicant)['’]?s?\s)?sign(?:ature|ed)?|name)(?:\sof\s(?:the\s)?(?:candidate|applicant))?\)?(?:\s{0,3}(?:$|:|[.,_${DASH}]+(?!\p{L}))|\s(?=${DATE}))`,
    String.raw`^(?:yours\s(?:faithfully|sincerely|truly|obediently)|(?:with\s)?(?:warm\s|best\s)?regards|sincerely|thank(?:s|ing)?(?:\syou)?)\W*$`,
    String.raw`^(?:[\s.,_()${DASH}]|\[CANDIDATE(?:_\d{1,2})?\])+$`,
  ].join("|"),
  "iu",
);
const isSignOff = ({ kind, text }: Line) => kind !== "blank" && text.length <= 90 && SIGN_OFF.test(text) && !TECHNICAL.test(text);
/** "Place:", with the city on the next line. */
const isUnfinished = ({ text }: Line) => /(?:place|dated?|signature)[\s:.,_-]*$/iu.test(text);
const isAnswer = (line: Line) => line.text.length <= 40 && line.kind !== "work" && !isHeading(line);

/** The line after a declaration: its sentences, then place, date and signature. */
function declarationEnd(lines: Lines, from: number, underHeading: boolean): number {
  let end = from;
  const isFinished = ({ text }: Line) => /[.!]\W*$/.test(text);
  let finished = underHeading && isFinished(lines.at(from - 1));
  for (let i = from; i < Math.min(lines.length, from + 10); i++) {
    const line = lines.at(i);
    if (line.kind === "blank") continue;
    const goesOn = !finished && i > from && /^\p{Ll}/u.test(line.text);
    // "of my knowledge" is made of heading words, but the rest of a sentence.
    if (!goesOn || (isHeading(line) && !/^(?:of|and|the|in|my|knowledge)(?!\p{L})/u.test(line.text))) {
      if (isHeading(line) || isSignOff(line) || line.kind === "private") break;
      if (!lines.startsDeclaration(i) && (!underHeading || line.kind === "work" || line.kind === "row")) break;
    }
    finished = isFinished(line);
    end = i + 1;
  }
  for (let i = end, expected = 0; i < Math.min(lines.length, end + 16); i++) {
    const line = lines.at(i);
    if (line.kind === "blank") continue;
    if (isSignOff(line)) expected += isUnfinished(line) ? 1 : 0;
    else if (expected && isAnswer(line)) expected--;
    else break;
    end = i + 1;
  }
  return end;
}

/** Where place, date and signature start at the end of a resume without a declaration. If they are not there: its end. */
function signOffStart(lines: Lines): number {
  let start = lines.length;
  let text = "";
  for (let i = lines.length - 1, seen = 0; i >= 0 && seen < 8; i--) {
    const line = lines.at(i);
    if (line.kind === "blank") continue;
    const before = i > 0 ? lines.at(i - 1) : undefined;
    if (!isSignOff(line) && !(before && isSignOff(before) && isUnfinished(before) && isAnswer(line))) break;
    text += `${line.text}\n`;
    start = i;
    seen++;
  }
  const has = (word: string) => new RegExp(String.raw`(?<!\p{L})${word}(?!\p{L})`, "iu").test(text);
  return (has("place") && has("dated?")) || has("signature") ? start : lines.length;
}

// ── Fields and declarations inside a line ───────────────
const SEP = String.raw`\s{0,3}[:=|${DASH}]{0,2}\s{0,3}`;
const END_OF_FIELD = String.raw`(?=\s{0,2}(?:$|[|,;•·.)]))`;
/** "Pune | Gender: Male | [PHONE]", or in a resume pasted as one line. Only with a value that fits, because "Gender classification" is a project. */
const FIELD = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:${[
    String.raw`(?:gender|sex)${SEP}(?:male|female|transgender|others?|[mf])(?!\/)`,
    String.raw`(?:marital|civil)\s?status${SEP}(?:single|(?:un-?)?married|divorced|widow(?:ed|er)?)`,
    String.raw`(?:nationality|citizenship)(?:${SEP}indian|\s{0,3}[:=]\s{0,3}\p{L}{4,20})(?:\s(?:citizen|by\sbirth))?`,
    String.raw`religion${SEP}(?:hindu(?:ism)?|muslim|islam|christian(?:ity)?|sikh(?:ism)?|jain(?:ism)?|buddhis[tm]|parsi)`,
    String.raw`(?:category|caste)${SEP}(?:obc|sc|st|ews|(?:general|open)${END_OF_FIELD})`,
    String.raw`blood\s?group${SEP}(?:ab|[abo])\s?(?:[+${DASH}]|positive|negative)(?:\s?ve)?`,
    String.raw`(?<=(?:^|[|,;•·.(])\s{0,3})age\s{0,3}[:=]\s{0,3}\d{2}(?:\s?(?:years?|yrs?)(?:\sold)?)?(?=\s{1,2}\p{L}|${END_OF_FIELD})`,
    String.raw`mother\stongue${SEP}${HUMAN_LANGUAGE}`,
    String.raw`languages?\sknown${SEP}${HUMAN_LANGUAGE}(?:(?:\s{0,2}[,/&]\s{0,2}(?:and\s)?|\sand\s)${HUMAN_LANGUAGE}){0,9}`,
  ].join("|")})(?![\p{L}\p{N}])`,
  "giu",
);
const DECLARED = new RegExp(
  String.raw`(?:(?<!\p{L})declaration\s{0,2}[:${DASH}]{0,2}\s{0,2})?(?<![\p{L}\p{N}])(?:I|we)(?!\p{L})[^.:]{0,100}(?<!\p{L})${HEREBY}(?!\p{L})[^.:]{0,60}(?<!\p{L})${DECLARE}(?!\p{L})[^.]{0,400}(?:\.|$)` +
    String.raw`(?:\s{0,3}(?:(?:place|dated?)\s{0,2}[:${DASH}]\s{0,2}(?:${DATE}|\p{Lu}\p{L}{1,24})|signature(?!\p{L})\s{0,2}:?|\(?\[CANDIDATE(?:_\d{1,2})?\]\)?)){0,5}`,
  "giu",
);

/** A line without its personal fields and declarations, or null if there was nothing else in it. */
function withoutFields(line: string): string | null {
  const rest = line.replace(DECLARED, "").replace(FIELD, "");
  if (rest === line) return line;
  if (!/[\p{L}\p{N}]/u.test(rest)) return null;
  // "Pune |  | [PHONE]" has one separator too many.
  return rest.replace(/([|•·,;])(?:\s*[|•·,;])+/g, "$1").replace(/^\s*[|·,;]\s*|\s*[|•·,;]\s*$/g, "").replace(/ {2,}/g, " ");
}

/** The resume without its personal sections, and how many sections and lines of that kind there were. */
export function dropPersonalSections(text: string): { text: string; dropped: number } {
  const lines = new Lines(text);
  const signOff = signOffStart(lines);

  /** The line after the personal section or line that starts at `i`, or `i` if none does. */
  const endAt = (i: number): number => {
    const { kind, label } = lines.at(i);
    if (i >= signOff) return lines.length;
    if (kind === "personal") return sectionEnd(lines, i + 1, true);
    if (kind === "declaration") return declarationEnd(lines, i + 1, true);
    if (kind === "maybePersonal") {
      const next = lines.next(i + 1, 5);
      const isTable = next[0]?.kind === "private" || next[0]?.kind === "row" || next[0]?.kind === "value" || next[1]?.label;
      return isTable && next.some((l) => l.kind === "private") ? sectionEnd(lines, i + 1, true) : i;
    }
    const next = lines.next(i + 1, 1)[0];
    // A column of labels can start with "Name".
    if (kind === "private" || (label && next?.label && next.kind === "private")) return sectionEnd(lines, i, false);
    return lines.startsDeclaration(i) ? declarationEnd(lines, i, false) : i;
  };

  const kept: string[] = [];
  let dropped = 0;
  for (let i = 0; i < lines.length; ) {
    const end = endAt(i);
    if (end > i) {
      dropped++;
      i = end;
      continue;
    }
    const line = lines.raw[i++]!;
    const rest = withoutFields(line);
    if (rest !== line) dropped++;
    if (rest !== null) kept.push(rest);
  }
  return { text: kept.join("\n"), dropped };
}
