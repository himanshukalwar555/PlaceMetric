import type { ProjectIdea } from "../schemas";
import { clip } from "../text";
import { ask, type Prompt } from "./types";

export const ideasPrompt: Prompt<{ resumeText: string; interest: string; difficulty: ProjectIdea["difficulty"] }> = {
  id: "ideas",
  version: 2,
  build: ({ resumeText, interest, difficulty }) =>
    ask(`Suggest 3 original portfolio project ideas at ${difficulty} level that would make this candidate stand out to recruiters.
${interest ? `They're interested in: ${interest}.` : ""} Ideas should solve a real problem (ideally relevant to Indian students or local businesses), avoid clichés like to-do apps or weather apps, and use skills they have plus one stretch skill.
The resumeBullet should use [X%]/[N] placeholders for metrics.

<resume>
${clip(resumeText, 6_000)}
</resume>`),
};
