/**
 * Finds the language C in a text. A single letter is also a section, a grade, a vitamin or an initial, so it counts only
 * where a language would stand: next to C++ or C#, as an item of a list, or in words such as "written in C".
 */

/** Not part of a word, C++, C#, Objective-C, "C-suite" or "C's". */
const LONE_C = /(?<![\w+#.'’°-])C(?![\w+#'’-])/g;
const SPELLED_OUT = /(?<![\w+#.'’°-])(?<!\bobjective )c[ -](?:language|programming)\b/i;

const LABEL = /\b(?:objective|section|sec|grade|block|division|div|class|category|wing|type|group|batch|shift|sector|set|part|tower|plan|series|rank|tier|vitamins?|hepatitis)\s?[:(/-]?\s?$/i;
/** "A, B, C" and "C, D". */
const AFTER_LETTER = /\b[ABD]\d{0,2}\s{0,2}(?:[,/|;&\n]|and|or)\s{0,2}(?:and )?$/;
const BEFORE_LETTER = /^\s{0,2}(?:[,/|;&\n]|and|or)\s{0,2}(?:and )?D\b/;

const AFTER_CPP = /C(?:\+\+|#)\s{0,2}(?:[,/&|]|and|or)?\s{0,2}$/;
const BEFORE_CPP = /^\s{0,2}(?:[,/&|]|and|or)?\s{0,2}C(?:\+\+|#)/;
const NOUN = /^[ -](?:language|programming|programs?|code|compiler|library|libraries)\b/i;

const ITEM_START = /(?:^|[\n,;|•·:/([]|(?:^|\n)[ \t]{0,3}[-*])[ \t]{0,3}$/;
const ITEM_END = /^[ \t]{0,3}(?:$|[\n,;|•·/)\]&]|\.\s{0,3}(?:\n|$)|[-–—:(]\s?(?:basic|beginner|intermediate|advanced|proficient|expert)|(?:and|or)\s)/i;
const WRITTEN_IN = /\b(?:in|using|embedded|ansi|turbo|programming|languages?)[ \t]{1,2}$/i;
const JOINED = /(?:\b(?:with|and|or|of)|&)[ \t]{1,2}$/i;
const SENTENCE_GOES_ON = /^(?:\.\s|\s(?:for|with|to|on|as|is|that|which|by|using|from|at)\s)/i;

export function mentionsC(text: string): boolean {
  if (SPELLED_OUT.test(text)) return true;
  for (const { index } of text.matchAll(LONE_C)) {
    const before = text.slice(Math.max(0, index - 30), index);
    const after = text.slice(index + 1, index + 31);
    if (LABEL.test(before) || AFTER_LETTER.test(before) || BEFORE_LETTER.test(after)) continue;
    // "C/o" is an address, "(C)" a copyright.
    if (/^\/o\b/i.test(after) || (before.endsWith("(") && after.startsWith(")"))) continue;
    if (AFTER_CPP.test(before) || BEFORE_CPP.test(after) || NOUN.test(after)) return true;
    if (WRITTEN_IN.test(before) && (ITEM_END.test(after) || SENTENCE_GOES_ON.test(after))) return true;
    if ((ITEM_START.test(before) || JOINED.test(before)) && ITEM_END.test(after)) return true;
  }
  return false;
}
