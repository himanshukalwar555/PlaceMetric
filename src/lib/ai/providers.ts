/** The AI providers and how each one has to be asked. `npm run ai:probe` uses the same settings, so it measures what the app sends. */
import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { generateText, LanguageModel } from "ai";
import type { AIProviderName, Env } from "../env-schema";

export type Provider = {
  name: AIProviderName;
  modelId: string;
  model: LanguageModel;
  /** The longest one attempt may take. */
  timeoutMs: number;
  /** The API holds the model to the output schema but never shows it, so the schema has to be written into the prompt. */
  showSchema: boolean;
  maxOutputTokens?: number;
  options: NonNullable<Parameters<typeof generateText>[0]["providerOptions"]>;
};

/** Low reasoning effort, because reasoning counts towards the free plan's 8,000 tokens a minute. */
export function groqProvider(apiKey: string, modelId: string): Provider {
  const reasoning = modelId.startsWith("openai/gpt-oss") ? { reasoningEffort: "low" } : {};
  return {
    name: "groq",
    modelId,
    model: createGroq({ apiKey })(modelId),
    timeoutMs: 20_000,
    showSchema: false,
    options: { groq: { strictJsonSchema: true, ...reasoning } },
  };
}

/** Thinking is off: in a first check it made answers 7 and 11 times slower, and NIM is asked when time has already been lost. */
export function nimProvider(apiKey: string, modelId: string, baseURL: string): Provider {
  return {
    name: "nim",
    modelId,
    model: createOpenAICompatible({ name: "nim", apiKey, baseURL, supportsStructuredOutputs: true, includeUsage: true })(modelId),
    timeoutMs: 30_000,
    showSchema: true,
    maxOutputTokens: 8_192,
    options: { nim: { chat_template_kwargs: { enable_thinking: false } } },
  };
}

type ProviderEnv = Pick<Env, "AI_PROVIDER" | "AI_DISABLED_PROVIDERS" | "GROQ_API_KEY" | "GROQ_MODEL" | "NVIDIA_API_KEY" | "NIM_MODEL" | "NIM_BASE_URL">;

/** The providers to try, in order. When it is empty, the offline engine answers everything. */
export function providerChain(e: ProviderEnv): Provider[] {
  if (e.AI_PROVIDER === "offline") return [];
  const chain: Provider[] = [];
  if (e.GROQ_API_KEY) chain.push(groqProvider(e.GROQ_API_KEY, e.GROQ_MODEL));
  if (e.NVIDIA_API_KEY && e.NIM_MODEL) chain.push(nimProvider(e.NVIDIA_API_KEY, e.NIM_MODEL, e.NIM_BASE_URL));
  return chain.filter((p) => !e.AI_DISABLED_PROVIDERS.includes(p.name));
}
