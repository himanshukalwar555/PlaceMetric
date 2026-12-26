import { IDEA_LIMITS, type ProjectIdea } from "../schemas";
import { clip } from "../text";
import { ask, type Prompt } from "./types";

export const ideasPrompt: Prompt<{ resumeText: string; interest: string; difficulty: ProjectIdea["difficulty"] }> = {
  id: "ideas",
  version: 4,
  build: ({ resumeText, interest, difficulty }) =>
    ask(`Suggest exactly 3 original portfolio project ideas at ${difficulty} level that would make this candidate stand out to recruiters.
${interest ? `They're interested in: ${interest}.` : ""} Ideas should solve a real problem (ideally relevant to Indian students or local businesses), avoid clichés like to-do apps or weather apps, and use skills they have plus one stretch skill.
For each idea, list the most important first: at most ${IDEA_LIMITS.stack} technologies in stack, 3 to ${IDEA_LIMITS.features} features and at most ${IDEA_LIMITS.skillsProven} skills in skillsProven.
The project is not built yet, so nobody knows its results: in resumeBullet, write every metric as a placeholder with a letter, [X%] or [N], never as a number. An example of the form: "Built a hostel laundry booking app that cut waiting time by [X%] for [N] students."

<resume>
${clip(resumeText, 6_000)}
</resume>`),
};
