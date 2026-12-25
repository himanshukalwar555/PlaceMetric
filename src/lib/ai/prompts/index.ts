import { careerInsightsPrompt } from "./career-insights";
import { ideasPrompt } from "./ideas";
import { interviewFeedbackPrompt } from "./interview-feedback";
import { interviewTurnPrompt } from "./interview-turn";
import { jobMatchPrompt } from "./job-match";
import { quizPrompt } from "./quiz";
import { resumeAnalysisPrompt } from "./resume-analysis";
import { skillGapPrompt } from "./skill-gap";

/** Every prompt the app sends. tests/prompts.test.ts requires a personal-details test and a recorded version for each. */
export const PROMPTS = {
  resumeAnalysis: resumeAnalysisPrompt,
  skillGap: skillGapPrompt,
  jobMatch: jobMatchPrompt,
  careerInsights: careerInsightsPrompt,
  quiz: quizPrompt,
  ideas: ideasPrompt,
  interviewTurn: interviewTurnPrompt,
  interviewFeedback: interviewFeedbackPrompt,
};
