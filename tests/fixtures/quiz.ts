/** A quiz as a model returns it: the right option apart from the wrong ones, and no positions. */
export const quizDraft = () => ({
  questions: Array.from({ length: 8 }, (_, i) => ({
    question: `Question ${i + 1}?`,
    correct: `Right ${i + 1}`,
    wrong: ["X", "Y", "Z"].map((letter) => `Wrong ${letter}${i + 1}`),
    explanation: `Secret reason ${i + 1}.`,
  })),
});
