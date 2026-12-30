/**
 * Structured answers to prompts that hold other people's text. A model that is told not to follow orders in such a text
 * often follows them all the same, but it does recognise them. So it names them first, and if there are any, our code
 * cuts them out and asks again. The first answer is then never used, because it may have been written to order.
 */
import type { z } from "zod";
import { CHAIN_DEADLINE_MS, generate } from "./chain";
import type { RedactedPrompt } from "./redact";
import { guarded } from "./schemas";

type Options<T> = Omit<Parameters<typeof generate<T>>[0], "prompt" | "schema" | "deadlineMs"> & {
  prompt: RedactedPrompt;
  schema: z.ZodType<T>;
  /** The same prompt without the lines in `orders`. */
  rebuild(orders: string[]): RedactedPrompt;
};

const sent = (p: RedactedPrompt) => p.messages.map((m) => m.content).join("\n");

export async function generateGuarded<T>({ prompt, schema, rebuild, ...rest }: Options<T>): ReturnType<typeof generate<T>> {
  if (!prompt.material) return generate({ ...rest, prompt, schema });
  const started = performance.now();
  const first = await generate({ ...rest, prompt, schema: guarded(schema) });
  if (!first) return null;
  const clean = first.output.orders.length ? rebuild(first.output.orders) : prompt;
  // Nothing was cut out: the model named something that is not in the text, or far too much of it.
  if (sent(clean) === sent(prompt)) return { ...first, output: first.output.answer };
  const second = await generate({ ...rest, prompt: clean, schema: guarded(schema), deadlineMs: CHAIN_DEADLINE_MS - (performance.now() - started) });
  return second && { ...second, output: second.output.answer };
}
