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

/**
 * gpt-oss thinks at low effort, because reasoning counts towards the free plan's 8,000 tokens a minute; Qwen can do
 * without. Groq shows the output schema only to gpt-oss, so any other model gets it in the prompt.
 */
export function groqProvider(name: "groq-primary" | "groq-secondary", apiKey: string, modelId: string): Provider {
  const gptOss = modelId.startsWith("openai/gpt-oss");
  const reasoning = gptOss ? { reasoningEffort: "low" } : modelId.startsWith("qwen/") ? { reasoningEffort: "none" } : {};
  return {
    name,
    modelId,
    model: createGroq({ apiKey })(modelId),
    timeoutMs: 20_000,
    showSchema: !gptOss,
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

type ProviderEnv = Pick<
  Env,
  "NODE_ENV" | "AI_PROVIDER" | "AI_DISABLED_PROVIDERS" | "GROQ_API_KEY" | "GROQ_MODEL" | "GROQ_FALLBACK_MODEL" | "NVIDIA_API_KEY" | "NIM_MODEL" | "NIM_BASE_URL" | "NIM_IN_PRODUCTION"
>;

/** The providers to try, in order. When it is empty, the offline engine answers everything. */
export function providerChain(e: ProviderEnv): Provider[] {
  if (e.AI_PROVIDER === "offline") return [];
  const chain: Provider[] = [];
  if (e.GROQ_API_KEY) {
    chain.push(groqProvider("groq-primary", e.GROQ_API_KEY, e.GROQ_MODEL));
    // The same model twice would only meet the same rate limit again.
    if (e.GROQ_FALLBACK_MODEL !== e.GROQ_MODEL) chain.push(groqProvider("groq-secondary", e.GROQ_API_KEY, e.GROQ_FALLBACK_MODEL));
  }
  // NVIDIA's trial terms allow neither production use nor personal data, so a key alone does not switch NIM on there.
  const nimAllowed = e.NODE_ENV !== "production" || e.NIM_IN_PRODUCTION === "true";
  if (e.NVIDIA_API_KEY && nimAllowed) chain.push(nimProvider(e.NVIDIA_API_KEY, e.NIM_MODEL, e.NIM_BASE_URL));
  return chain.filter((p) => !e.AI_DISABLED_PROVIDERS.includes(p.name));
}
