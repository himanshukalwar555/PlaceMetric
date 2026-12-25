import type { ChatMessage } from "../../db/schema";
import type { InterviewMode } from "../schemas";
import { clip } from "../text";
import { ask, type Prompt } from "./types";

const MAX_TRANSCRIPT = 16_000;
const transcript = (history: ChatMessage[]) => history.map((m) => `${m.role === "assistant" ? "Interviewer" : "Candidate"}: ${m.content}`).join("\n\n");

/**
 * How many answers the model has to review: all of them, unless the transcript is cut off and the last ones may be
 * missing. Placeholders can make what is sent a little longer than it is here, hence the margin.
 */
export function answersToReview(history: ChatMessage[]) {
  const max = history.filter((m) => m.role === "user").length;
  return { min: transcript(history).length > MAX_TRANSCRIPT * 0.9 ? 1 : max, max };
}

export const interviewFeedbackPrompt: Prompt<{ role: string; mode: InterviewMode; history: ChatMessage[] }> = {
  id: "interview-feedback",
  version: 3,
  build: ({ role, mode, history }) =>
    ask(`Review this ${mode} practice interview for a ${role} role. Rate each answered question 1-5 and score the overall performance 0-100.

<transcript>
${clip(transcript(history), MAX_TRANSCRIPT)}
</transcript>`),
};
