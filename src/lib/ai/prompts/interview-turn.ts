import type { ChatMessage } from "../../db/schema";
import type { InterviewMode } from "../schemas";
import { SYSTEM, type Prompt } from "./types";

const MODE_BRIEF: Record<InterviewMode, string> = {
  behavioral: "a behavioural interview using STAR-style follow-ups",
  technical: "a technical interview on fundamentals, debugging and trade-offs for this role",
  system_design: "a system design interview, probing requirements, APIs, data models, scaling and trade-offs",
};

export const interviewTurnPrompt: Prompt<{ role: string; mode: InterviewMode; history: ChatMessage[] }> = {
  id: "interview-turn",
  version: 2,
  build: ({ role, mode, history }) => ({
    system: `${SYSTEM}
You are conducting ${MODE_BRIEF[mode]} for a ${role} candidate.
Rules: ask exactly one question at a time. After each answer, give 1-2 sentences of candid coaching, then ask the next question on its own line starting with "Next question:". Keep turns under 120 words. Never answer the question for the candidate.`,
    messages: history.map((m) => ({ role: m.role, content: m.content })),
  }),
};
