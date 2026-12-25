import { ask, type Prompt } from "./types";

export const quizPrompt: Prompt<{ skill: string; level: string }> = {
  id: "quiz",
  version: 1,
  build: ({ skill, level }) =>
    ask(`Write 8 multiple-choice questions assessing ${level}-level knowledge of ${skill}, as asked in Indian campus placement tests and technical screens.
Each has exactly 4 options and one unambiguous correct answer. Vary the position of the correct answer. Explanations: one sentence.`),
};
