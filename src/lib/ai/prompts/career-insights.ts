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
  version: 2,
  build: ({ resumeText, profile }) =>
    ask(`Produce career intelligence for this person.
Profile: ${JSON.stringify(toInsightsProfile(profile))}
Indicative Indian market data to stay consistent with (CTC, LPA): ${JSON.stringify(MARKET)}
Trending skills: ${JSON.stringify(TRENDING)}
Recommend 3 paths ranked by fit. action hrefs must be one of /resume /skills /learning /interview /jobs /assessments /ideas.

<resume>
${clip(resumeText, 10_000)}
</resume>`),
};
