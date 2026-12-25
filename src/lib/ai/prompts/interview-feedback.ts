import type { ChatMessage } from "../../db/schema";
import type { InterviewMode } from "../schemas";
import { clip } from "../text";
import { ask, type Prompt } from "./types";

export const interviewFeedbackPrompt: Prompt<{ role: string; mode: InterviewMode; history: ChatMessage[] }> = {
  id: "interview-feedback",
  version: 2,
  build: ({ role, mode, history }) =>
    ask(`Review this ${mode} practice interview for a ${role} role. Rate each answered question 1-5 and score the overall performance 0-100.

<transcript>
${clip(history.map((m) => `${m.role === "assistant" ? "Interviewer" : "Candidate"}: ${m.content}`).join("\n\n"), 16_000)}
</transcript>`),
};
