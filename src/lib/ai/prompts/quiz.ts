import { QUIZ_QUESTIONS } from "../schemas";
import { ask, type Prompt } from "./types";

export const quizPrompt: Prompt<{ skill: string; level: string }> = {
  id: "quiz",
  version: 3,
  build: ({ skill, level }) =>
    ask(`Write ${QUIZ_QUESTIONS} multiple-choice questions assessing ${level}-level knowledge of ${skill}, as asked in Indian campus placement tests and technical screens.
Each has exactly 4 options and one unambiguous correct answer. Vary the position of the correct answer. Explanations: one sentence.`),
};
