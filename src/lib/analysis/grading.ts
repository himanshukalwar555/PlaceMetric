import type { QuizQuestion } from "../ai/schemas";

export const PASS_MARK = 70;

export function gradeAssessment(questions: QuizQuestion[], answers: number[]) {
  const review = questions.map((q, i) => ({
    question: q.question,
    options: q.options,
    chosen: answers[i] ?? -1,
    correct: q.answer,
    isCorrect: answers[i] === q.answer,
    explanation: q.explanation,
  }));
  const score = Math.round((review.filter((r) => r.isCorrect).length / questions.length) * 100);
  return { score, review };
}
