/**
 * A turn in which the model may look things up before it answers. We run the steps ourselves instead of leaving them to
 * the SDK, so that every result is redacted before it goes back, and another model can go on from the step at which one
 * fails. Nothing here knows what the tools do: it only counts them.
 */
import type { ModelMessage, ToolSet } from "ai";
import type { AIProviderName } from "../env-schema";
import { CHAIN_DEADLINE_MS, report, SHORTEST_ATTEMPT_MS, streamOnce, timeLeft, type Attempt } from "./chain";
import type { Provider } from "./providers";
import { addCounts, anyRemoved, type RedactedPrompt, type RedactedResult, type RedactionCounts } from "./redact";

/** Each step is one answer of a model. The last one is always for the reply, so there are at most 4 lookups. */
export const MAX_STEPS = 5;
const MAX_LOOKUPS = MAX_STEPS - 1;

type Turn = {
  providers: readonly Provider[];
  prompt: RedactedPrompt;
  /** Without `execute`: the SDK must not run them. */
  tools: ToolSet;
  /** Checks the input and runs a tool. The result is what the model reads, also when something went wrong. */
  run(name: string, input: unknown, leftMs: number): Promise<RedactedResult>;
  onAttempt(attempt: Attempt & { step: number }, redactions: RedactionCounts): void;
  /** Where the text goes. Both say whether the person has been shown any of it. `drop` forgets what was not shown yet. */
  answer: { push(text: string): boolean; flush(): boolean; drop(): void };
  deadlineMs?: number;
};

/** Null when no model answered. `complete` is false when a reply broke off after the person had seen a part of it. */
export async function runTurn({ providers, prompt, tools, run, onAttempt, answer, deadlineMs = CHAIN_DEADLINE_MS }: Turn): Promise<{ provider: AIProviderName; complete: boolean } | null> {
  const deadline = performance.now() + deadlineMs;
  const messages: ModelMessage[] = [...prompt.messages];
  const done = new Set<string>();
  let { redactions } = prompt;
  let lookups = 0;
  /** A model that failed once is not asked again in this turn. */
  let left = [...providers];
  let shownBy: AIProviderName | null = null;
  const brokenOff = () => shownBy && { provider: shownBy, complete: false };

  for (let step = 1; step <= MAX_STEPS; step++) {
    const last = step === MAX_STEPS || lookups >= MAX_LOOKUPS;
    let reply: { text: string; calls: Awaited<ReturnType<typeof streamOnce>>["calls"] } | null = null;
    while (!reply) {
      const provider = left[0];
      const leftMs = timeLeft(deadline);
      if (!provider || leftMs < SHORTEST_ATTEMPT_MS) return brokenOff();
      const restored = prompt.restoreStream();
      let text = "";
      let shown = false;
      const { calls, failure, usage, latencyMs } = await streamOnce(provider, {
        system: anyRemoved(redactions) ? prompt.systemWithNote : prompt.system,
        messages,
        tools,
        toolChoice: last ? "none" : "auto",
        leftMs,
        startsWith: "anything",
        onText: (delta) => {
          text += delta;
          shown = answer.push(restored.push(delta)) || shown;
        },
      });
      const ended = failure ?? (!text.trim() && !calls.length ? { status: "invalid_output" as const, code: "empty" } : null);
      onAttempt({ ...report(provider, 1, ended?.status ?? "ok", ended?.code ?? null, latencyMs, usage), step }, redactions);
      if (!ended) {
        shown = answer.push(restored.flush()) || shown;
        shown = answer.flush() || shown;
        reply = { text, calls };
      } else {
        answer.drop();
        left = left.slice(1);
      }
      if (shown) shownBy = provider.name;
      // Another model would start the same paragraph again.
      if (ended && shown) return brokenOff();
      if (reply && !calls.length) return { provider: provider.name, complete: true };
    }

    const calls = reply.calls.slice(0, MAX_LOOKUPS - lookups);
    lookups += calls.length;
    const results: { id: string; name: string; result: RedactedResult }[] = [];
    // One after the other: they share a database connection, and the numbers of the sources follow their order.
    for (const { id, name, input } of calls) {
      const same = JSON.stringify([name, input]);
      const result = !Object.hasOwn(tools, name)
        ? prompt.toolResult(`Error: there is no such tool. The tools are ${Object.keys(tools).join(", ")}.`)
        : done.has(same)
          ? prompt.toolResult("Error: you have already looked this up. Use the result that you have.")
          : await run(name, input, timeLeft(deadline));
      done.add(same);
      redactions = addCounts(redactions, result.redactions);
      results.push({ id, name, result });
    }
    messages.push(
      {
        role: "assistant",
        content: [
          ...(reply.text.trim() ? [{ type: "text" as const, text: reply.text }] : []),
          ...calls.map(({ id, name, input }) => ({ type: "tool-call" as const, toolCallId: id, toolName: name.slice(0, 64), input: input && typeof input === "object" ? input : {} })),
        ],
      },
      { role: "tool", content: results.map(({ id, name, result }) => ({ type: "tool-result" as const, toolCallId: id, toolName: name.slice(0, 64), output: { type: "text" as const, value: result.text } })) },
    );
  }
  return brokenOff();
}
