import type { RoleProfile } from "../../analysis/taxonomy";
import { data } from "./data";
import { offer, type Offered } from "./resources";
import { ask, type Prompt } from "./types";

export const skillGapPrompt: Prompt<{ resumeText: string; targetRole: string; role: RoleProfile; readiness: number; resources: Offered[] }> = {
  id: "skill-gap",
  version: 6,
  build: ({ resumeText, targetRole, role, readiness, resources }) =>
    ask(`Build a skill-gap report and learning roadmap for the candidate below and their target role:
${data("target_role", targetRole)}

Reference profile for this role: ${JSON.stringify({ critical: role.critical, important: role.important, niceToHave: role.niceToHave, areas: role.areas.map((a) => a.area) })}
Baseline readiness from keyword analysis: ${readiness}. Use the same radar areas.
Roadmap: 3-4 phases, realistic for someone studying ~10 hours/week, each with a portfolio project.
For each phase choose up to 4 of the resources below by their number, such as R1, only where one teaches a goal of that phase, and each at most once in the roadmap. Leave the list empty if none fits. Never name any other course, book or site.

${offer(resources)}

${data("resume", resumeText, 12_000)}`),
};
