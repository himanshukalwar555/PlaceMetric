import { randomInt } from "node:crypto";
import type { QuizDraft, QuizQuestion } from "../ai/schemas";

/** A copy in random order. */
export function shuffle<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const POSITIONS = [0, 1, 2, 3];

/**
 * Puts the options of every question in a new random order and notes where the right one went. The positions of the
 * right options are dealt out evenly: with independent shuffles, always choosing the same position would still pass
 * about 1 test in 50.
 */
export function arrangeQuiz(drafts: readonly QuizDraft[]): QuizQuestion[] {
  const dealt = Array.from({ length: Math.ceil(drafts.length / POSITIONS.length) }, () => shuffle(POSITIONS)).flat();
  const positions = shuffle(dealt.slice(0, drafts.length));
  return drafts.map(({ question, correct, wrong, explanation }, i) => {
    const answer = positions[i]!;
    return { question, options: shuffle(wrong).toSpliced(answer, 0, correct), answer, explanation };
  });
}
