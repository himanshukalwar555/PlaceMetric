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
  version: 5,
  build: ({ resumeText, profile }) =>
    ask(`Produce career intelligence for this person.
Profile: ${JSON.stringify(toInsightsProfile(profile))}
Recommend 3 paths ranked by fit. action hrefs must be one of /resume /skills /learning /interview /jobs /assessments /ideas.
Judge fit only from the resume and what each path needs. Do not say how much demand there is for a role or skill, or how it is growing: we have no source for that either.

<resume>
${clip(resumeText, 10_000)}
</resume>`),
};
