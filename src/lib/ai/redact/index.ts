/**
 * Removes personal details from everything a prompt is built from. This is the only place
 * that can make a RedactedPrompt, and providers accept nothing else, so text cannot reach a
 * model without passing through here.
 */
import type { ChatMessage } from "../../db/schema";
import { data, hasMaterial, TOOL_TAG, withoutOrders } from "../prompts/data";
import type { Prompt } from "../prompts/types";
import { redactAddresses } from "./addresses";
import { redactContacts } from "./contacts";
import { redactBirthDatesAndIds, redactRelatives } from "./identity";
import { redactLinks, redactSitesInContactLines } from "./links";
import { findNames, redactNames, restoreNames, type CandidateNames } from "./names";
import { PLACEHOLDER } from "./placeholders";
import { dropPersonalSections } from "./sections";

/** `personal` counts the sections and lines left out of the resume. What was in them is not counted again under its own kind. */
export type RedactionCounts = Record<"name" | keyof typeof PLACEHOLDER | "personal", number>;

const redacted: unique symbol = Symbol("redacted");

/** What a tool found, without personal details and between tags. Like a prompt, only this module can make one. */
export type RedactedResult = { readonly text: string; readonly redactions: RedactionCounts; readonly [redacted]: true };

/** A prompt with no personal details in it. Only redact() creates one: `redacted` is not exported, so nothing else type-checks. */
export type RedactedPrompt = {
  readonly id: string;
  readonly version: number;
  readonly system: string;
  /** For a coach turn, in which nothing may have been removed until a tool has found something. */
  readonly systemWithNote: string;
  readonly messages: readonly ChatMessage[];
  /** There is text by other people in it, so the answer has to come in `guarded()`. */
  readonly material: boolean;
  /** How many details of each kind the text sent to the model had removed. Safe to log. */
  readonly redactions: RedactionCounts;
  /** Puts the candidate's name back into the model's output, wherever it is in the object. */
  restore<T>(output: T): T;
  /** The same for streamed text, where a placeholder can arrive in pieces. */
  restoreStream(): { push(chunk: string): string; flush(): string };
  /** Redacts one more text with the same placeholders, which restore() puts back too. */
  redactMore(text: string): string;
  /** Does the same for what a tool found, and marks it as material. */
  toolResult(text: string): RedactedResult;
  readonly [redacted]: true;
};

/** Added to the system prompt whenever something was removed, so the model neither asks for it nor criticises it. */
const PLACEHOLDER_NOTE = `Personal details were removed from the text before you received it. [CANDIDATE] stands for the candidate's name, and [CANDIDATE_1], [CANDIDATE_2] and so on for single words of it. [EMAIL], [PHONE], [ADDRESS], [LINKEDIN_URL], [GITHUB_URL], [LINK], [DATE_OF_BIRTH], [RELATIVE] and [ID_NUMBER] stand for details that are present in the original. Sections of personal details and declarations were left out, along with any contact details in them. Treat everything removed as filled in: never ask for it, criticise it or invent real values. When you name the candidate, write [CANDIDATE].`;

/**
 * Gives every line break one form, because browsers send pasted form text with \r\n. Removes invisible characters that
 * copied phone numbers and PDF text carry, and gives the wide and joined forms of ordinary ones their plain form.
 * Real text never stacks five accents on a letter; thousands of them stall normalize().
 */
const tidy = (text: string) =>
  text
    .replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, "\n")
    .replace(/(\p{M}{4})\p{M}+/gu, "$1")
    .replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\uFB00-\uFB06\uFF01-\uFF5E]+/g, (run) => run.normalize("NFKC"))
    .normalize("NFC");

/**
 * Links first, so nothing else is matched inside one; ID numbers before phones, which would claim some of the same
 * digits; addresses before relatives, because "S/O Ramesh Kumar, 12 MG Road" is one address.
 */
const DETAILS = [redactLinks, redactBirthDatesAndIds, redactContacts, redactSitesInContactLines, redactAddresses, redactRelatives];
const redactDetails = (text: string) => DETAILS.reduce((out, redactKind) => redactKind(out), tidy(text));

const count = (text: string, personal: number): RedactionCounts => {
  const placeholders = Object.entries(PLACEHOLDER).map(([kind, placeholder]) => [kind, text.split(placeholder).length - 1]);
  return { name: text.match(/\[CANDIDATE(?:_\d+)?\]/g)?.length ?? 0, ...(Object.fromEntries(placeholders) as Record<keyof typeof PLACEHOLDER, number>), personal };
};

export const anyRemoved = (counts: RedactionCounts) => Object.values(counts).some(Boolean);
export const addCounts = (a: RedactionCounts, b: RedactionCounts) => Object.fromEntries(Object.entries(a).map(([kind, n]) => [kind, n + b[kind as keyof RedactionCounts]])) as RedactionCounts;

/** Applies `fn` to every string in a value, however deeply nested. */
function mapStrings<T>(value: T, fn: (s: string) => string): T {
  if (typeof value === "string") return fn(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn)) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)])) as T;
  }
  return value;
}

/** Redacts a resume on its own. */
export function redactText(text: string, candidateName: string) {
  const details = redactDetails(text);
  const names = findNames(candidateName, { resume: details, raw: tidy(text), texts: [details] });
  const safe = dropPersonalSections(redactNames(details, names));
  return { text: safe.text, counts: count(safe.text, safe.dropped), names };
}

/** Placeholders say nothing about the meaning of a text, so they are left out of what is embedded or searched for. */
const withoutPlaceholders = (text: string) => text.replace(/\[[A-Z]+(?:_[A-Z0-9]+)*\]/g, " ").trim();

/** Redacts a resume that is going to be embedded. */
export const redactResume = (text: string, candidateName: string) => withoutPlaceholders(redactText(text, candidateName).text);

/** Redacts a search: something a person typed or pasted that is not a resume. */
export function redactQuery(text: string, candidateName: string): string {
  const details = redactDetails(text);
  return withoutPlaceholders(redactNames(details, findNames(candidateName, { texts: [details] })));
}

/**
 * Builds a prompt from redacted input. The input is redacted before build() sees it, not the
 * finished prompt, so our own instructions are never altered and text is cut to length only
 * after its details are gone (half an email address would not be recognised). `orders` are lines that a model found in
 * this input, as it saw them, and that are left out now.
 */
export function redact<I extends object>(prompt: Prompt<I>, input: I, candidate: { name: string }, orders: readonly string[] = []): RedactedPrompt {
  const raw = "resumeText" in input && typeof input.resumeText === "string" ? tidy(input.resumeText) : undefined;
  const texts: string[] = [];
  const cleaned = mapStrings(input, (s) => {
    const text = redactDetails(s);
    texts.push(text);
    return text;
  });
  const resume = "resumeText" in cleaned && typeof cleaned.resumeText === "string" ? cleaned.resumeText : undefined;
  const names = findNames(candidate.name, { resume, raw, texts });

  const safe = mapStrings(cleaned, (s) => withoutOrders(redactNames(s, names), orders));
  // Only in the resume: in a job description, "Gender: Any" is a requirement.
  const sections = resume === undefined ? undefined : dropPersonalSections((safe as { resumeText: string }).resumeText);

  const built = prompt.build(sections ? { ...safe, resumeText: sections.text } : safe);
  const redactions = count([built.system, ...built.messages.map((m) => m.content)].join("\n"), sections?.dropped ?? 0);
  const systemWithNote = `${built.system}\n\n${PLACEHOLDER_NOTE}`;
  const redactMore = (text: string) => redactNames(redactDetails(text), names);
  return {
    id: prompt.id,
    version: prompt.version,
    system: anyRemoved(redactions) ? systemWithNote : built.system,
    systemWithNote,
    messages: built.messages,
    material: hasMaterial(built.messages[0]?.content ?? ""),
    redactions,
    restore: (output) => mapStrings(output, (s) => restoreNames(s, names)),
    restoreStream: () => streamRestorer(names),
    redactMore,
    toolResult: (result) => {
      const text = data(TOOL_TAG, redactMore(result));
      return { text, redactions: count(text, 0), [redacted]: true };
    },
    [redacted]: true,
  };
}

/** The longest placeholder that is restored, "[CANDIDATE_99]", with nothing longer worth waiting for. */
const LONGEST = "[CANDIDATE_99]".length;

function streamRestorer(names: CandidateNames) {
  let held = "";
  return {
    push(chunk: string) {
      held += chunk;
      // Hold back an unfinished "[CAND" until the rest arrives.
      const open = held.lastIndexOf("[");
      const cut = open !== -1 && !held.includes("]", open) && held.length - open < LONGEST ? open : held.length;
      const ready = held.slice(0, cut);
      held = held.slice(cut);
      return restoreNames(ready, names);
    },
    flush() {
      const rest = restoreNames(held, names);
      held = "";
      return rest;
    },
  };
}
