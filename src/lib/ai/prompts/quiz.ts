import { QUIZ_QUESTIONS } from "../schemas";
import { ask, type Prompt } from "./types";

export const quizPrompt: Prompt<{ skill: string; level: string }> = {
  id: "quiz",
  version: 7,
  build: ({ skill, level }) =>
    ask(`Write ${QUIZ_QUESTIONS} multiple-choice questions assessing ${level}-level knowledge of ${skill}, as asked in Indian campus placement tests and technical screens.
Each has one unambiguous correct option and 3 wrong ones. The options are shown in random order, so none may refer to the others (no "All of the above"). In at least half of the questions, make one of the wrong options longer than the correct one, so that length gives nothing away. Explanations: one sentence.`),
};
