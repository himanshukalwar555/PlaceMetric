import type { ResumeSignals, scoreSignals } from "../../analysis/engine";
import { RESUME_SECTIONS } from "../schemas";
import { clip } from "../text";
import { ask, type Prompt } from "./types";

export const resumeAnalysisPrompt: Prompt<{ resumeText: string; signals: ResumeSignals; scores: ReturnType<typeof scoreSignals> }> = {
  id: "resume-analysis",
  version: 3,
  build: ({ resumeText, signals, scores }) =>
    ask(`Analyse this resume.

Measured signals (treat as ground truth; keep your scores within ±10 of these unless the text clearly justifies otherwise):
${JSON.stringify({
  impact: scores.impact,
  clarity: scores.clarity,
  structure: scores.structure,
  keywords: scores.keywords,
  contact: scores.contact,
  ats: scores.ats,
  overall: scores.overall,
  wordCount: signals.wordCount,
  quantifiedBulletRatio: signals.quantifiedRatio.toFixed(2),
  weakPhrases: signals.weakPhrases,
  sectionsFound: signals.sections,
  detectedSkills: signals.skills.map((s) => s.name),
})}

Score sections named exactly: ${RESUME_SECTIONS.join(", ")}.
For bulletRewrites, quote the original bullet verbatim and use [X%]/[N] placeholders where a metric is unknown — never fabricate numbers.

<resume>
${clip(resumeText, 14_000)}
</resume>`),
};
