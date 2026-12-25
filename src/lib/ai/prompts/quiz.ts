import { QUIZ_QUESTIONS } from "../schemas";
import { ask, type Prompt } from "./types";

export const quizPrompt: Prompt<{ skill: string; level: string }> = {
  id: "quiz",
  version: 4,
  build: ({ skill, level }) =>
    ask(`Write ${QUIZ_QUESTIONS} multiple-choice questions assessing ${level}-level knowledge of ${skill}, as asked in Indian campus placement tests and technical screens.
Each has one unambiguous correct option and 3 wrong ones. The options are shown in random order, so none may refer to the others (no "All of the above"). Explanations: one sentence.`),
};
