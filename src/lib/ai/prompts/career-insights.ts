import { MARKET, TRENDING } from "../../analysis/market";
import { clip } from "../text";
import { ask, type Prompt } from "./types";

type ProfileLike = {
  status?: "student" | "professional" | null;
  yearsExperience?: number | null;
  graduationYear?: number | null;
  targetRoles?: string[] | null;
};

/**
 * Picks the allowed fields at runtime. Callers often pass a whole profile row,
 * and TypeScript accepts the extra fields, so a type annotation alone would let
 * the user id, college and locations reach the provider.
 */
function toInsightsProfile(p: ProfileLike | null) {
  return {
    status: p?.status ?? null,
    yearsExperience: p?.yearsExperience ?? null,
    graduationYear: p?.status === "student" ? (p.graduationYear ?? null) : null,
    targetRoles: [...(p?.targetRoles ?? [])],
  };
}

export const careerInsightsPrompt: Prompt<{ resumeText: string; profile: ProfileLike | null }> = {
  id: "career-insights",
  version: 4,
  build: ({ resumeText, profile }) =>
    ask(`Produce career intelligence for this person.
Profile: ${JSON.stringify(toInsightsProfile(profile))}
Indian market view to stay consistent with: ${JSON.stringify(MARKET)}
Trending skills: ${JSON.stringify(TRENDING)}
Recommend 3 paths ranked by fit. action hrefs must be one of /resume /skills /learning /interview /jobs /assessments /ideas.
Do not state any salary or pay figure: we have no source for them.

<resume>
${clip(resumeText, 10_000)}
</resume>`),
};
