import { MARKET, TRENDING } from "../../analysis/market";
import { clip } from "../text";

/** The only profile fields the career-insights prompt may see. */
export type InsightsProfile = { targetRole: string | null; experience: string; graduationYear: number | null };

/**
 * Picks the allowed fields at runtime. Callers often pass a whole user row, and
 * TypeScript accepts the extra fields, so a type annotation alone would let the
 * email, id and password hash reach the provider.
 */
export function toInsightsProfile(u: { targetRole?: string | null; experience: string; graduationYear?: number | null }): InsightsProfile {
  return { targetRole: u.targetRole ?? null, experience: u.experience, graduationYear: u.graduationYear ?? null };
}

export function careerInsightsPrompt(resumeText: string, user: Parameters<typeof toInsightsProfile>[0]) {
  return `Produce career intelligence for this person.
Profile: ${JSON.stringify(toInsightsProfile(user))}
Indicative Indian market data to stay consistent with (CTC, LPA): ${JSON.stringify(MARKET)}
Trending skills: ${JSON.stringify(TRENDING)}
Recommend 3 paths ranked by fit. action hrefs must be one of /resume /skills /learning /interview /jobs /assessments /ideas.

<resume>
${clip(resumeText, 10_000)}
</resume>`;
}
