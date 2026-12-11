import { MARKET, TRENDING } from "../../analysis/market";
import { clip } from "../text";

/** The only profile fields the career-insights prompt may see. */
export type InsightsProfile = {
  status: "student" | "professional" | null;
  yearsExperience: number | null;
  graduationYear: number | null;
  targetRoles: string[];
};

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
export function toInsightsProfile(p: ProfileLike | null): InsightsProfile {
  return {
    status: p?.status ?? null,
    yearsExperience: p?.yearsExperience ?? null,
    graduationYear: p?.status === "student" ? (p.graduationYear ?? null) : null,
    targetRoles: [...(p?.targetRoles ?? [])],
  };
}

export function careerInsightsPrompt(resumeText: string, profile: ProfileLike | null) {
  return `Produce career intelligence for this person.
Profile: ${JSON.stringify(toInsightsProfile(profile))}
Indicative Indian market data to stay consistent with (CTC, LPA): ${JSON.stringify(MARKET)}
Trending skills: ${JSON.stringify(TRENDING)}
Recommend 3 paths ranked by fit. action hrefs must be one of /resume /skills /learning /interview /jobs /assessments /ideas.

<resume>
${clip(resumeText, 10_000)}
</resume>`;
}
