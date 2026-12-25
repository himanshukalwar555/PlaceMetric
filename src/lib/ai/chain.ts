/**
 * Asks the providers in order until one gives a usable answer. Returns null when none does, and the caller then uses
 * the offline engine. Providers accept only a RedactedPrompt, which only redact() can make.
 */
import { asSchema, generateText, Output, streamText } from "ai";
import type { z } from "zod";
import type { AIProviderName } from "../env-schema";
import { classify, type CallStatus } from "./failure";
import type { Provider } from "./providers";
import type { RedactedPrompt } from "./redact";

/** What is known about one attempt. No part of the prompt or the output. */
export type Attempt = {
  provider: AIProviderName;
  model: string;
  /** 2 is the repair of an output that did not fit the schema. */
  attempt: 1 | 2;
  status: CallStatus;
  errorCode: string | null;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
};

type Request = {
  providers: readonly Provider[];
  prompt: RedactedPrompt;
  onAttempt(attempt: Attempt): void;
  deadlineMs?: number;
};

/**
 * For all attempts together. Once it is reached, the attempt that is running is stopped and no other is made, so that
 * the offline engine answers. The routes may run for 60 seconds, and the engine and the database need some of that.
 */
export const CHAIN_DEADLINE_MS = 45_000;
/** With less time than this left, another attempt would only delay the offline engine. */
const SHORTEST_ATTEMPT_MS = 3_000;
/** How long a streamed reply may take to start, and then to continue. */
const FIRST_TOKEN_MS = 10_000;
const STALL_MS = 10_000;

/** In whole milliseconds, because AbortSignal.timeout() throws on a fraction. */
const timeLeft = (deadline: number) => Math.floor(deadline - performance.now());

export type Repair = { output: string; problems: string };
type Usage = { inputTokens?: number; outputTokens?: number };
type Answer<T> = { latencyMs: number; usage?: Usage } & (
  | { status: "ok"; output: T }
  | { status: Exclude<CallStatus, "ok">; code: string; /** Set when asking the same model once more can help. */ repair?: Repair }
);

/** Checks an output against the schema, and describes what is wrong in words the model can act on. */
function check<T>(schema: z.ZodType<T>, text: string): { output: T } | { code: string; problems: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { code: "invalid_json", problems: "- It is not valid JSON." };
  }
  const result = schema.safeParse(value);
  if (result.success) return { output: result.data };
  const problems = result.error.issues.slice(0, 20).map((i) => `- ${i.path.join(".") || "the whole object"}: ${i.message}`);
  return { code: "schema_mismatch", problems: problems.join("\n") };
}

const repairRequest = ({ problems }: Repair) => `That JSON does not fit the schema:
${problems}
Send the complete object again with these problems fixed and everything else unchanged. Reply with the JSON only.`;

/** One request to one model. Never throws. */
export async function ask<T>(provider: Provider, prompt: RedactedPrompt, schema: z.ZodType<T>, options: { timeoutMs?: number; repair?: Repair } = {}): Promise<Answer<T>> {
  const { timeoutMs = provider.timeoutMs, repair } = options;
  const started = performance.now();
  const latencyMs = () => Math.round(performance.now() - started);
  try {
    const note = provider.showSchema ? `\n\nReply with one JSON object that fits this JSON Schema:\n${JSON.stringify(await asSchema(schema).jsonSchema)}` : "";
    const { output, usage } = await generateText({
      model: provider.model,
      instructions: prompt.system + note,
      messages: repair
        ? [...prompt.messages, { role: "assistant", content: repair.output }, { role: "user", content: repairRequest(repair) }]
        : [...prompt.messages],
      output: Output.object({ schema }),
      maxOutputTokens: provider.maxOutputTokens,
      providerOptions: provider.options,
      // The next provider is a better use of the time than a second try at this one.
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(timeoutMs),
    });
    return { status: "ok", output, usage, latencyMs: latencyMs() };
  } catch (err) {
    const { text, ...failure } = classify(err);
    const usage = err instanceof Error && "usage" in err ? (err.usage as Usage | undefined) : undefined;
    const base = { usage, latencyMs: latencyMs() };
    if (!text) return { ...failure, ...base };
    const checked = check(schema, text);
    if ("output" in checked) return { status: "ok", output: checked.output, ...base };
    return { ...failure, ...base, code: checked.code, repair: { output: text, problems: checked.problems } };
  }
}

/** A structured answer that fits the schema, from the first provider that manages one. Each provider may repair its output once. */
export async function generate<T>({ providers, prompt, schema, onAttempt, deadlineMs = CHAIN_DEADLINE_MS }: Request & { schema: z.ZodType<T> }): Promise<{ output: T; provider: AIProviderName } | null> {
  const deadline = performance.now() + deadlineMs;
  for (const provider of providers) {
    let repair: Repair | undefined;
    for (const attempt of [1, 2] as const) {
      const left = timeLeft(deadline);
      if (left < SHORTEST_ATTEMPT_MS) return null;
      const answer = await ask(provider, prompt, schema, { timeoutMs: Math.min(provider.timeoutMs, left), repair });
      onAttempt(report(provider, attempt, answer.status, answer.status === "ok" ? null : answer.code, answer.latencyMs, answer.usage));
      if (answer.status === "ok") return { output: answer.output, provider: provider.name };
      repair = answer.repair;
      if (!repair) break;
    }
  }
  return null;
}

/**
 * Streams plain text to `send`, with the candidate's name put back. The next provider is tried only while nothing has
 * been sent: after that a reply that breaks off stays as it is, because starting again would repeat it.
 */
export async function stream({ providers, prompt, onAttempt, send, deadlineMs = CHAIN_DEADLINE_MS }: Request & { send(text: string): void }): Promise<AIProviderName | null> {
  const deadline = performance.now() + deadlineMs;
  for (const provider of providers) {
    const left = timeLeft(deadline);
    if (left < SHORTEST_ATTEMPT_MS) return null;
    const started = performance.now();
    const restored = prompt.restoreStream();
    let sent = false;
    const pass = (text: string) => {
      // Some models open with a line break, which is not yet a reply.
      const out = sent ? text : text.trimStart();
      if (!out) return;
      sent = true;
      clearTimeout(waiting);
      send(out);
    };
    // The SDK's own first-chunk timeout does not cover a provider that never answers the request.
    const tooSlow = new AbortController();
    const waiting = setTimeout(() => tooSlow.abort(new DOMException("No text yet", "TimeoutError")), Math.min(FIRST_TOKEN_MS, left));
    let usage: Usage | undefined;
    let failure: { status: CallStatus; code: string } | null = null;
    try {
      const result = streamText({
        model: provider.model,
        instructions: prompt.system,
        messages: [...prompt.messages],
        maxOutputTokens: provider.maxOutputTokens,
        providerOptions: provider.options,
        maxRetries: 0,
        abortSignal: AbortSignal.any([tooSlow.signal, AbortSignal.timeout(left)]),
        timeout: { chunkMs: STALL_MS },
        // Without this the SDK prints the error to the console, and with it the whole prompt.
        onError: () => {},
      });
      for await (const part of result.stream) {
        if (part.type === "text-delta") pass(restored.push(part.text));
        else if (part.type === "finish") usage = part.totalUsage;
        else if (part.type === "error") throw part.error;
        else if (part.type === "abort") throw new DOMException("Aborted", "TimeoutError");
      }
      pass(restored.flush());
      if (!sent) failure = { status: "invalid_output", code: "empty" };
    } catch (err) {
      failure = classify(err);
      // What was held back in case it was a placeholder is still part of the reply.
      if (sent) pass(restored.flush());
    } finally {
      clearTimeout(waiting);
    }
    onAttempt(report(provider, 1, failure?.status ?? "ok", failure?.code ?? null, Math.round(performance.now() - started), usage));
    if (sent) return provider.name;
  }
  return null;
}

const report = (provider: Provider, attempt: 1 | 2, status: CallStatus, errorCode: string | null, latencyMs: number, usage?: Usage): Attempt => ({
  provider: provider.name,
  model: provider.modelId,
  attempt,
  status,
  errorCode,
  latencyMs,
  inputTokens: usage?.inputTokens ?? null,
  outputTokens: usage?.outputTokens ?? null,
});
