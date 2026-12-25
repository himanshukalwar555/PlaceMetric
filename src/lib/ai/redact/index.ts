/**
 * Removes personal details from everything a prompt is built from. This is the only place
 * that can make a RedactedPrompt, and providers accept nothing else, so text cannot reach a
 * model without passing through here.
 */
import type { ChatMessage } from "../../db/schema";
import type { Prompt } from "../prompts/types";
import { ADDRESS_PLACEHOLDER, redactAddresses } from "./addresses";
import { CONTACT_PLACEHOLDERS, redactContacts } from "./contacts";
import { findNames, redactNames, restoreNames, type CandidateNames } from "./names";

export type RedactionCounts = { name: number; email: number; phone: number; address: number; linkedin: number; github: number };

const redacted: unique symbol = Symbol("redacted");

/** A prompt with no personal details in it. Only redact() creates one: `redacted` is not exported, so nothing else type-checks. */
export type RedactedPrompt = {
  readonly id: string;
  readonly version: number;
  readonly system: string;
  readonly messages: readonly ChatMessage[];
  /** How many details of each kind the text sent to the model had removed. Safe to log. */
  readonly redactions: RedactionCounts;
  /** Puts the candidate's name back into the model's output, wherever it is in the object. */
  restore<T>(output: T): T;
  /** The same for streamed text, where a placeholder can arrive in pieces. */
  restoreStream(): { push(chunk: string): string; flush(): string };
  readonly [redacted]: true;
};

/** Added to the system prompt whenever something was removed, so the model neither asks for it nor criticises it. */
const PLACEHOLDER_NOTE = `Personal details were removed from the text before you received it. [CANDIDATE] stands for the candidate's name, and [CANDIDATE_1], [CANDIDATE_2] and so on for single words of it. [EMAIL], [PHONE], [ADDRESS], [LINKEDIN_URL] and [GITHUB_URL] stand for details that are present in the original. Treat them as filled in: never ask for them, criticise them or invent real values. When you name the candidate, write [CANDIDATE].`;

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
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000\uFB00-\uFB06\uFF01-\uFF5E]/g, (c) => c.normalize("NFKC"))
    .normalize("NFC");

/** Links and contact details first, so an address or a name is never matched inside one. */
const redactDetails = (text: string) => redactAddresses(redactContacts(tidy(text)));

const PLACEHOLDERS: Record<keyof RedactionCounts, RegExp> = {
  name: /\[CANDIDATE(?:_\d+)?\]/g,
  email: literal(CONTACT_PLACEHOLDERS.email),
  phone: literal(CONTACT_PLACEHOLDERS.phone),
  address: literal(ADDRESS_PLACEHOLDER),
  linkedin: literal(CONTACT_PLACEHOLDERS.linkedin),
  github: literal(CONTACT_PLACEHOLDERS.github),
};
function literal(placeholder: string) {
  return new RegExp(placeholder.replace(/[[\]]/g, "\\$&"), "g");
}
const countPlaceholders = (text: string) =>
  Object.fromEntries(Object.entries(PLACEHOLDERS).map(([kind, pattern]) => [kind, text.match(pattern)?.length ?? 0])) as RedactionCounts;

/** Applies `fn` to every string in a value, however deeply nested. */
function mapStrings<T>(value: T, fn: (s: string) => string): T {
  if (typeof value === "string") return fn(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn)) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)])) as T;
  }
  return value;
}

/** Redacts one piece of text the candidate wrote. */
export function redactText(text: string, candidateName: string) {
  const details = redactDetails(text);
  const names = findNames(candidateName, { resume: details, raw: tidy(text), texts: [details] });
  const safe = redactNames(details, names);
  return { text: safe, counts: countPlaceholders(safe), names };
}

/**
 * Builds a prompt from redacted input. The input is redacted before build() sees it, not the
 * finished prompt, so our own instructions are never altered and text is cut to length only
 * after its details are gone (half an email address would not be recognised).
 */
export function redact<I extends object>(prompt: Prompt<I>, input: I, candidate: { name: string }): RedactedPrompt {
  const raw = "resumeText" in input && typeof input.resumeText === "string" ? tidy(input.resumeText) : undefined;
  const texts: string[] = [];
  const cleaned = mapStrings(input, (s) => {
    const text = redactDetails(s);
    texts.push(text);
    return text;
  });
  const resume = "resumeText" in cleaned && typeof cleaned.resumeText === "string" ? cleaned.resumeText : undefined;
  const names = findNames(candidate.name, { resume, raw, texts });

  const built = prompt.build(mapStrings(cleaned, (s) => redactNames(s, names)));
  const redactions = countPlaceholders([built.system, ...built.messages.map((m) => m.content)].join("\n"));
  const anything = Object.values(redactions).some(Boolean);
  return {
    id: prompt.id,
    version: prompt.version,
    system: anything ? `${built.system}\n\n${PLACEHOLDER_NOTE}` : built.system,
    messages: built.messages,
    redactions,
    restore: (output) => mapStrings(output, (s) => restoreNames(s, names)),
    restoreStream: () => streamRestorer(names),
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
