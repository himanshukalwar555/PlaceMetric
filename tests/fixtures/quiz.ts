/** A quiz with the right options at these positions, such as "01230123". */
export const quizWithAnswersAt = (positions: string) => ({
  questions: [...positions].map((position, i) => ({
    question: `Question ${i + 1}?`,
    options: ["A", "B", "C", "D"].map((letter) => `${letter}${i + 1}`),
    answer: Number(position),
    explanation: "Because it is.",
  })),
});
