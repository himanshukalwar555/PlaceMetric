import type { ChatMessage } from "../../db/schema";
import type { InterviewMode } from "../schemas";
import { data } from "./data";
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

export const interviewFeedbackPrompt: Prompt<{ role: string; mode: InterviewMode; history: ChatMessage[]; notes?: { question: string; strong: string[] }[] }> = {
  id: "interview-feedback",
  version: 6,
  build: ({ role, mode, history, notes = [] }) =>
    ask(`Review this ${mode} practice interview for this role:
${data("target_role", role)}
Rate each answered question 1-5 and score the overall performance 0-100.
${
      notes.length
        ? `Judge the answers to these questions by what a strong answer covers:\n${data("notes", notes.map((n) => `${n.question}\n${n.strong.map((s) => `- ${s}`).join("\n")}`).join("\n"))}\n`
        : ""
    }
${data("transcript", transcript(history), MAX_TRANSCRIPT)}`),
};
