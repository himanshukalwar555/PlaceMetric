import type { ChatMessage } from "../../db/schema";
import { DATA_REMINDER, DATA_RULE, hasMaterial } from "./data";

export type BuiltPrompt = { system: string; messages: ChatMessage[] };

/**
 * A versioned prompt. `build` names every field it uses, so passing it a whole database
 * row cannot put the rest of that row in front of a model. Never call it directly: redact()
 * does, with input that has no personal details left in it.
 */
export type Prompt<I> = {
  id: string;
  /** Raise it whenever the text the model sees changes; tests/prompts.test.ts fails if you forget. Logged with every call. */
  version: number;
  build(input: I): BuiltPrompt;
};

export const PERSONA = `You are PlaceMetric, a senior career coach and technical recruiter who has screened thousands of resumes for Indian and global tech employers.
Be specific, evidence-based and kind but direct. Never invent experience the candidate does not have.
Use Indian context where relevant (such as campus placements). Write in plain, concise English.`;

export const SYSTEM = `${PERSONA}
Never state a salary, pay or CTC figure, unless you quote the candidate's own words: we have no source for them.
${DATA_RULE}`;

/** A prompt with one user message and the shared system prompt, and with the reminder if the message has material in it. */
export const ask = (content: string): BuiltPrompt => ({
  system: SYSTEM,
  messages: [{ role: "user", content: hasMaterial(content) ? `${content}\n\n${DATA_REMINDER}` : content }],
});
