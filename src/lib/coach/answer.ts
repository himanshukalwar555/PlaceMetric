/**
 * What of the coach's text a person gets to see. Its answer is streamed, so it cannot be checked as a whole and sent
 * back like a structured one: every sentence is held until it is complete, and then shown, changed or left out.
 */
import { statesPay } from "../ai/schemas";

const PAY = /\b(?:salar(?:y|ies)|pay|paid|ctc|compensation|packages?|earn(?:s|ings?)?|stipends?|lpa)\b/i;
const AMOUNT = /(?:₹|\b(?:rs|inr)\b\.?) ?\d|\d ?(?:l|lakhs?|crores?|cr|lpa)\b|[$€£] ?\d|\d ?(?:per|a|\/) ?(?:month|year|annum|hour)\b/i;
/** A sentence about pay can put the figure in the next one, or in the lines of a list under it. */
export function payFilter() {
  let before = "";
  let dropped = false;
  return (sentence: string) => {
    dropped = statesPay(sentence) || (AMOUNT.test(sentence) && (dropped || PAY.test(before) || PAY.test(sentence)));
    before = sentence;
    return dropped;
  };
}

/** After the end of a line, or of a sentence with the space behind it. "Node.js", "3.5", "Rs. 6" and "e.g. this" do not end one. */
const END = /\n|(?<!\b(?:rs|inr|approx|e\.g|i\.e|vs))[.!?]["'”’)\]】*_]{0,4}\s/i;
export const sentences = (text: string) => {
  const out: string[] = [];
  for (let rest = text; rest; ) {
    const end = END.exec(rest);
    const at = end ? end.index + end[0].length : rest.length;
    out.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  return out;
};

/** The titles and links that a person can click come from our database, never from the model. */
const withoutLinks = (text: string) =>
  text
    .replace(/!\[[^\]\n]{0,300}\]\([^)\n]{0,2000}\)?/g, "")
    .replace(/\[([^\]\n]{0,300})\]\([^)\n]{0,2000}\)?/g, "$1")
    .replace(/<?\b(?:[a-z][a-z0-9+.-]{1,20}:\/\/|www\.|mailto:|javascript:|data:[a-z]+\/)[^\s<>]{0,2000}>?/gi, "")
    // The rest of a link whose text had two sentences.
    .replace(/\]\(/g, "] (");

/** "[K1]", "【K1】", "(K1, J2)" and "[K1†source]", as the models write them. */
const CITATION = / ?[[【(] ?((?:[KJ]\d{1,3}(?:[,;&\s]{1,3}|(?=[KJ†\]】)])))+)(?:†[^\]】\n]{0,80})?[\]】)]/g;

export type Answer = ReturnType<typeof answerFilter>;

/** `known` says whether a search of this turn returned the source with this number. */
export function answerFilter(known: (ref: string) => boolean, send: (text: string) => void) {
  const cited = new Set<string>();
  const statesAPay = payFilter();
  let held = "";
  let full = "";
  let leftOut = false;
  /** Set between two steps of a turn, whose texts would otherwise run into each other. */
  let paragraph = false;

  const cite = (all: string, refs: string, at: number, sentence: string) => {
    const right = (refs.match(/[KJ]\d+/g) ?? []).filter(known);
    for (const ref of right) cited.add(ref);
    // The models often leave out the space before their own kind of brackets.
    const space = all.startsWith(" ") || /[^\s\])】]/.test(sentence[at - 1] ?? "") ? " " : "";
    return right.length ? space + right.map((r) => `[${r}]`).join("") : "";
  };
  const release = (sentence: string) => {
    if (statesAPay(sentence)) {
      leftOut = true;
      return false;
    }
    let out = withoutLinks(sentence).replace(CITATION, cite);
    if (!full) out = out.trimStart();
    if (!out.trim() && !full) return false;
    if (paragraph) out = `\n\n${out.trimStart()}`;
    paragraph = false;
    full += out;
    send(out);
    return Boolean(out.trim());
  };

  return {
    push(text: string) {
      held += text;
      const parts = sentences(held);
      const last = parts.at(-1) ?? "";
      held = END.test(last) ? "" : (parts.pop() ?? "");
      return parts.map(release).some(Boolean);
    },
    flush() {
      const rest = held.trimEnd();
      held = "";
      const shown = rest ? release(rest) : false;
      paragraph = Boolean(full);
      return shown;
    },
    drop() {
      held = "";
    },
    /** Our own words, which need no check. */
    add(text: string) {
      const out = full ? `\n\n${text}` : text;
      full += out;
      send(out);
    },
    text: () => full.trimEnd(),
    /** The numbers in the text that was shown. */
    cited: () => [...cited],
    leftOutPay: () => leftOut,
  };
}

/** One line without links, for a goal that the model has written. */
export const plainText = (text: string) => withoutLinks(text).replace(/\s+/g, " ").trim();
