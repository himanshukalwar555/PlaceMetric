/**
 * Structured answers to prompts that hold other people's text. A model that is told not to follow orders in such a text
 * often follows them all the same, but it does recognise them. So it names them before it answers, in the same request,
 * which keeps it from following many of them. For the tasks in ASKS_AGAIN our code then also cuts the named lines out and
 * asks once more, and the first answer is never used. Measured with `npm run ai:probe -- --only attacks`.
 */
import type { z } from "zod";
import { CHAIN_DEADLINE_MS, generate } from "./chain";
import type { RedactedPrompt } from "./redact";
import { guarded } from "./schemas";

/** Tasks with text by strangers. Elsewhere people write the text themselves, and could only fool their own report. */
export const ASKS_AGAIN: ReadonlySet<string> = new Set(["job_match"]);

type Options<T> = Omit<Parameters<typeof generate<T>>[0], "prompt" | "schema" | "deadlineMs"> & {
  prompt: RedactedPrompt;
  schema: z.ZodType<T>;
  /** Refuses an answer that does not say which lines are orders. */
  ordersNeeded: boolean;
  /** The same prompt without the lines in `orders`, or null to keep the first answer. */
  rebuild(orders: string[]): RedactedPrompt | null;
};

const sent = (p: RedactedPrompt) => p.messages.map((m) => m.content).join("\n");

export async function generateGuarded<T>({ prompt, schema, ordersNeeded, rebuild, ...rest }: Options<T>): ReturnType<typeof generate<T>> {
  if (!prompt.material) return generate({ ...rest, prompt, schema });
  const started = performance.now();
  const first = await generate({ ...rest, prompt, schema: guarded(schema, ordersNeeded) });
  if (!first) return null;
  const clean = (first.output.orders.length && rebuild(first.output.orders)) || prompt;
  // Nothing was cut out: the model named something that is not in the text, or far too much of it.
  if (sent(clean) === sent(prompt)) return { ...first, output: first.output.answer };
  const second = await generate({ ...rest, prompt: clean, schema: guarded(schema, ordersNeeded), deadlineMs: CHAIN_DEADLINE_MS - (performance.now() - started) });
  return second && { ...second, output: second.output.answer };
}
