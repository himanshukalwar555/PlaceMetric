import type { RoleProfile } from "../../analysis/taxonomy";
import { clip } from "../text";
import { ask, type Prompt } from "./types";

export const skillGapPrompt: Prompt<{ resumeText: string; targetRole: string; role: RoleProfile; readiness: number }> = {
  id: "skill-gap",
  version: 4,
  build: ({ resumeText, targetRole, role, readiness }) =>
    ask(`Build a skill-gap report and learning roadmap for a candidate targeting: "${targetRole}".

Reference profile for this role: ${JSON.stringify({ critical: role.critical, important: role.important, niceToHave: role.niceToHave, areas: role.areas.map((a) => a.area) })}
Baseline readiness from keyword analysis: ${readiness}. Use the same radar areas.
Roadmap: 3-4 phases, realistic for someone studying ~10 hours/week, each with a portfolio project. Prefer free, well-known resources (official docs, freeCodeCamp, NPTEL, Coursera audit).

<resume>
${clip(resumeText, 12_000)}
</resume>`),
};
