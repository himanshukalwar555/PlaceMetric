import { APICallError } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ask, CHAIN_DEADLINE_MS, generate, stream, type Attempt } from "@/lib/ai/chain";
import { PROMPTS } from "@/lib/ai/prompts";
import { providerChain, type Provider } from "@/lib/ai/providers";
import { redact } from "@/lib/ai/redact";
import { DEFAULT_GROQ_FALLBACK_MODEL, DEFAULT_GROQ_MODEL, DEFAULT_NIM_MODEL, parseEnv } from "@/lib/env-schema";

// The order of the chain, repairs, timeouts and what is reported, with mock models. tests/ai-service.test.ts runs the
// real provider packages, and `npm run ai:probe` the real services.

const schema = z.object({ score: z.number().int().min(0).max(100), note: z.string() });
const GOOD = '{"score":70,"note":"Clear, [CANDIDATE_1]"}';
const BAD = '{"score":700,"note":"Clear"}';
const PARSED = { score: 70, note: "Clear, [CANDIDATE_1]" };

const prompt = redact(PROMPTS.quiz, { skill: "SQL for Priya", level: "beginner" }, { name: "Priya Sharma" });

const usage = { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 20, text: 20, reasoning: 0 } };
const finished = (reason: "stop" | "length") => ({ unified: reason, raw: undefined });

const httpError = (statusCode: number | undefined, body?: unknown, cause?: unknown) =>
  new APICallError({ message: "Priya's resume", url: "https://example.com", requestBodyValues: {}, statusCode, responseBody: typeof body === "string" ? body : JSON.stringify(body), cause });
const rejectedByGroq = (output: unknown) => httpError(400, { error: { message: "Priya", code: "json_validate_failed", failed_generation: output } });

/** What a mock model does with one request: answers with this text (at once or after some seconds), fails, or never answers. */
type Reply = string | Error | { cutOff: string } | { text: string; after: number } | "never";
const never = (signal?: AbortSignal) =>
  new Promise<never>((_, reject) => {
    const stop = () => reject(signal!.reason);
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop);
  });
const seconds = (n: number) => new Promise<void>((resolve) => setTimeout(resolve, n * 1_000));

type Mock = Provider & { model: MockLanguageModelV4 };
const provider = (name: Provider["name"], model: MockLanguageModelV4, over: Partial<Provider> = {}): Mock =>
  ({ name, modelId: `${name}-model`, timeoutMs: 5_000, showSchema: false, options: {}, ...over, model }) as Mock;

function answering(name: Provider["name"], replies: Reply[], over?: Partial<Provider>) {
  const model: MockLanguageModelV4 = new MockLanguageModelV4({
    doGenerate: async ({ abortSignal }) => {
      const reply = replies[model.doGenerateCalls.length - 1];
      if (reply === undefined) throw new Error("Asked more often than expected");
      if (reply === "never") return never(abortSignal);
      if (reply instanceof Error) throw reply;
      const answer = { text: "", cutOff: "", after: 0, ...(typeof reply === "string" ? { text: reply } : reply) };
      if (answer.after) await Promise.race([seconds(answer.after), never(abortSignal)]);
      const text = answer.cutOff || answer.text;
      return { content: text ? [{ type: "text", text }] : [], finishReason: finished(answer.cutOff ? "length" : "stop"), usage, warnings: [] };
    },
  });
  return provider(name, model, over);
}

let attempts: Attempt[];
const onAttempt = (a: Attempt) => void attempts.push(a);
/** "groq-primary 1 ok", "nim 2 invalid_output schema_mismatch"… */
const seen = () => attempts.map((a) => [a.provider, a.attempt, a.status, a.errorCode].filter((v) => v !== null).join(" "));
const run = (providers: Provider[], deadlineMs?: number) => generate({ providers, prompt, schema, onAttempt, deadlineMs });

/** A clock that only the test moves. AbortSignal.timeout() would keep real time, so it gets a timer on this clock. */
function stopClock() {
  vi.useFakeTimers();
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("Too late", "TimeoutError")), ms);
    return controller.signal;
  });
}
/** Whether the answer is there after so many seconds more. */
async function doneAfter(answer: Promise<unknown>, n: number) {
  let done = false;
  void answer.then(() => (done = true));
  await vi.advanceTimersByTimeAsync(n * 1_000);
  return done;
}
/** The two providers as the app sets them up, with their own time limits. */
const [GROQ, , NIM] = providerChain({ ...parsedEnv(), GROQ_API_KEY: "gsk_x", NVIDIA_API_KEY: "nvapi-x" });
function parsedEnv(vars: Record<string, string> = {}) {
  const parsed = parseEnv({ NODE_ENV: "development", ...vars });
  if (!parsed.ok) throw new Error(parsed.issues.join());
  return parsed.env;
}

beforeEach(() => {
  attempts = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("which providers are tried", () => {
  const names = (vars: Record<string, string>) => providerChain(parsedEnv(vars)).map((p) => `${p.name}:${p.modelId}`);
  const keys = { GROQ_API_KEY: "gsk_x", NVIDIA_API_KEY: "nvapi-x", GROQ_MODEL: "a/one", GROQ_FALLBACK_MODEL: "a/two", NIM_MODEL: "a/nim" };
  const [ONE, TWO, LAST] = ["groq-primary:a/one", "groq-secondary:a/two", "nim:a/nim"];
  /** Everything a production server needs, so that only the AI variables make a difference. */
  const production = {
    NODE_ENV: "production", DATABASE_URL: "postgres://u:p@host/db", AUTH_SECRET: "x".repeat(32), BETTER_AUTH_URL: "https://example.com",
    GOOGLE_CLIENT_ID: "x.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "x", RESEND_API_KEY: "re_x", EMAIL_FROM: "a@example.com",
  };

  it("two Groq models, then NIM", () => expect(names(keys)).toEqual([ONE, TWO, LAST]));
  it("only those with a key", () => {
    expect(names({ ...keys, NVIDIA_API_KEY: "" })).toEqual([ONE, TWO]);
    expect(names({ ...keys, GROQ_API_KEY: "" })).toEqual([LAST]);
    expect(names({})).toEqual([]);
  });
  it("the models the probe chose, unless others are set", () =>
    expect(names({ GROQ_API_KEY: "gsk_x", NVIDIA_API_KEY: "nvapi-x" })).toEqual([`groq-primary:${DEFAULT_GROQ_MODEL}`, `groq-secondary:${DEFAULT_GROQ_FALLBACK_MODEL}`, `nim:${DEFAULT_NIM_MODEL}`]));
  it("not the ones switched off", () => {
    expect(names({ ...keys, AI_DISABLED_PROVIDERS: "groq-primary" })).toEqual([TWO, LAST]);
    expect(names({ ...keys, AI_DISABLED_PROVIDERS: "groq-secondary" })).toEqual([ONE, LAST]);
    expect(names({ ...keys, AI_DISABLED_PROVIDERS: "groq-primary,groq-secondary,nim" })).toEqual([]);
    expect(names({ ...keys, AI_PROVIDER: "offline" })).toEqual([]);
  });
  it("no model twice", () => expect(names({ ...keys, GROQ_FALLBACK_MODEL: "a/one", NVIDIA_API_KEY: "" })).toEqual([ONE]));
  it("never NIM in production, even with a key, unless it is switched on there", () => {
    expect(names({ ...keys, ...production })).toEqual([ONE, TWO]);
    expect(names({ ...keys, ...production, NIM_IN_PRODUCTION: "false" })).toEqual([ONE, TWO]);
    expect(names({ ...keys, ...production, AI_DISABLED_PROVIDERS: "groq-primary,groq-secondary" })).toEqual([]);
    expect(names({ ...keys, ...production, NIM_IN_PRODUCTION: "true" })).toEqual([ONE, TWO, LAST]);
  });
  it.each([
    ["openai/gpt-oss-20b", { strictJsonSchema: true, reasoningEffort: "low" }, false],
    ["qwen/qwen3.8-27b", { strictJsonSchema: true, reasoningEffort: "none" }, true],
    ["llama-9", { strictJsonSchema: true }, true],
  ])("%s on Groq with its own settings", (model, options, showSchema) => {
    const [groq] = providerChain(parsedEnv({ GROQ_API_KEY: "gsk_x", GROQ_MODEL: model }));
    expect(groq).toMatchObject({ modelId: model, showSchema });
    expect(groq!.options.groq).toEqual(options);
  });
});

describe("structured answers", () => {
  it("come from the first provider that has one", async () => {
    const [groq, nim] = [answering("groq-primary", [GOOD]), answering("nim", [])];
    expect(await run([groq, nim])).toEqual({ output: PARSED, provider: "groq-primary" });
    expect(nim.model.doGenerateCalls).toHaveLength(0);
    expect(attempts).toEqual([{ provider: "groq-primary", model: "groq-primary-model", attempt: 1, status: "ok", errorCode: null, latencyMs: expect.any(Number), inputTokens: 100, outputTokens: 20 }]);
  });

  it.each([
    ["429", httpError(429), "rate_limited http_429"],
    ["Groq's 413 for one request over the minute's tokens", httpError(413, { error: { code: "rate_limit_exceeded" } }), "rate_limited http_413"],
    ["500", httpError(500), "error http_500"],
    ["503 with a page instead of JSON", httpError(503, "<html>"), "error http_503"],
    ["401", httpError(401, { error: "bad key" }), "error http_401"],
    ["400 for another reason", httpError(400, { error: { code: "Priya's resume" } }), "error http_400"],
    ["200 that cannot be read", httpError(200, "<html>"), "error bad_response"],
    ["404", httpError(404, "404 page not found"), "model_gone http_404"],
    ["410", httpError(410, { status: 410, title: "Gone" }), "model_gone http_410"],
    ["400 for a retired model", httpError(400, { error: { code: "model_decommissioned" } }), "model_gone http_400"],
    ["a refused connection", httpError(undefined, undefined, { code: "ECONNREFUSED" }), "error ECONNREFUSED"],
    ["no connection and no reason", httpError(undefined), "error network"],
    ["no connection and a reason in words", httpError(undefined, undefined, { code: "Priya's resume" }), "error network"],
    ["an unknown error", new TypeError("Priya's resume"), "error TypeError"],
    ["an empty answer", "", "invalid_output empty"],
    ["an answer cut off at the length limit", { cutOff: BAD.slice(0, 12) }, "invalid_output cut_off"],
    ["an output Groq rejected without showing it", rejectedByGroq(undefined), "invalid_output json_validate_failed"],
  ] as [string, Reply, string][])("move on at once after %s", async (_, reply, expected) => {
    const [groq, nim] = [answering("groq-primary", [reply]), answering("nim", [GOOD])];
    expect(await run([groq, nim])).toEqual({ output: PARSED, provider: "nim" });
    expect(seen()).toEqual([`groq-primary 1 ${expected}`, "nim 1 ok"]);
    expect(groq.model.doGenerateCalls).toHaveLength(1);
  });

  it("are null when no provider has one, or there is none", async () => {
    expect(await run([answering("groq-primary", [httpError(500)]), answering("nim", [httpError(410)])])).toBeNull();
    expect(seen()).toEqual(["groq-primary 1 error http_500", "nim 1 model_gone http_410"]);
    expect(await run([])).toBeNull();
  });

  it.each([
    ["does not fit", BAD, "schema_mismatch", "- score: Too big: expected number to be <=100"],
    ["is not JSON", "Here you go: {", "invalid_json", "- It is not valid JSON."],
    ["was rejected by Groq", rejectedByGroq(BAD), "schema_mismatch", "- score: Too big: expected number to be <=100"],
  ] as [string, Reply, string, string][])("are repaired once when the output %s", async (_, reply, code, problem) => {
    const groq = answering("groq-primary", [reply, GOOD]);
    expect(await run([groq, answering("nim", [])])).toEqual({ output: PARSED, provider: "groq-primary" });
    expect(seen()).toEqual([`groq-primary 1 invalid_output ${code}`, "groq-primary 2 ok"]);

    const [first, second] = groq.model.doGenerateCalls.map((c) => c.prompt);
    expect(second!.slice(0, first!.length)).toEqual(first);
    const [output, request] = second!.slice(first!.length);
    expect(output).toMatchObject({ role: "assistant", content: [{ type: "text", text: typeof reply === "string" ? reply : BAD }] });
    expect(request).toMatchObject({ role: "user", content: [{ type: "text", text: expect.stringContaining(problem) }] });
  });

  it("are sent back with everything that is wrong with them", async () => {
    const groq = answering("groq-primary", ['{"score":700}', GOOD]);
    await run([groq]);
    const request = JSON.stringify(groq.model.doGenerateCalls[1]!.prompt.at(-1));
    expect(request).toContain("- score: Too big: expected number to be <=100\\n- note: Invalid input: expected string, received undefined");
  });

  it("are not repaired twice", async () => {
    const [groq, nim] = [answering("groq-primary", [BAD, BAD]), answering("nim", [BAD, GOOD])];
    expect(await run([groq, nim])).toEqual({ output: PARSED, provider: "nim" });
    expect(seen()).toEqual(["groq-primary 1 invalid_output schema_mismatch", "groq-primary 2 invalid_output schema_mismatch", "nim 1 invalid_output schema_mismatch", "nim 2 ok"]);
    // The second provider starts from the original request, not from the first one's output.
    expect(nim.model.doGenerateCalls[0]!.prompt).toEqual(groq.model.doGenerateCalls[0]!.prompt);
  });

  it("move on when the repair itself fails", async () => {
    expect(await run([answering("groq-primary", [BAD, httpError(429)]), answering("nim", [GOOD])])).toMatchObject({ provider: "nim" });
    expect(seen()).toEqual(["groq-primary 1 invalid_output schema_mismatch", "groq-primary 2 rate_limited http_429", "nim 1 ok"]);
  });

  it("are used when Groq rejects an output that does fit", async () => {
    expect(await run([answering("groq-primary", [rejectedByGroq(GOOD)])])).toEqual({ output: PARSED, provider: "groq-primary" });
    expect(seen()).toEqual(["groq-primary 1 ok"]);
  });

  it("move on when a provider takes longer than it may", async () => {
    const started = performance.now();
    expect(await run([answering("groq-primary", ["never"], { timeoutMs: 60 }), answering("nim", [GOOD])])).toMatchObject({ provider: "nim" });
    expect(seen()).toEqual(["groq-primary 1 timeout timeout", "nim 1 ok"]);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it("stop when the time for all attempts is nearly used up", async () => {
    const nim = answering("nim", [GOOD]);
    expect(await run([answering("groq-primary", ["never"], { timeoutMs: 60 }), nim], 3_050)).toBeNull();
    expect(seen()).toEqual(["groq-primary 1 timeout timeout"]);
    expect(nim.model.doGenerateCalls).toHaveLength(0);
  });

  it("never get more time than is left", async () => {
    vi.spyOn(AbortSignal, "timeout");
    expect(await run([answering("groq-primary", [GOOD], { timeoutMs: 20_000 })], 4_000)).toMatchObject({ provider: "groq-primary" });
    const [ms] = vi.mocked(AbortSignal.timeout).mock.calls[0]!;
    expect(ms).toBeGreaterThan(3_000);
    expect(ms).toBeLessThanOrEqual(4_000);
  });

  it("come with the schema in the prompt only where the provider does not show it to the model", async () => {
    const [shown, hidden] = [answering("groq-primary", [GOOD]), answering("nim", [GOOD], { showSchema: true })];
    await ask(shown, prompt, schema);
    await ask(hidden, prompt, schema);
    const [a, b] = [shown, hidden].map((p) => p.model.doGenerateCalls[0]!);
    expect(a!.prompt[0]).toMatchObject({ role: "system", content: prompt.system });
    expect(b!.prompt[0]).toMatchObject({ role: "system", content: expect.stringContaining(`${prompt.system}\n\nReply with one JSON object that fits this JSON Schema:\n{`) });
    expect((b!.prompt[0] as { content: string }).content).toContain('"maximum":100');
    for (const call of [a, b]) expect(call!.responseFormat).toMatchObject({ type: "json", schema: { required: ["score", "note"], additionalProperties: false } });
  });
});

describe("the deadline of 45 seconds", () => {
  const groq = (...replies: Reply[]) => answering("groq-primary", replies, { timeoutMs: GROQ!.timeoutMs });
  const nim = (...replies: Reply[]) => answering("nim", replies, { timeoutMs: NIM!.timeoutMs });
  const waited = () => attempts.map((a) => a.latencyMs / 1_000);
  beforeEach(stopClock);

  it("is what all attempts together get, and leaves the routes time for the offline engine", () => {
    expect(CHAIN_DEADLINE_MS).toBe(45_000);
    // Without it, one silent attempt at each provider would already take longer.
    expect(GROQ!.timeoutMs + NIM!.timeoutMs).toBeGreaterThan(CHAIN_DEADLINE_MS);
  });

  it("stops the attempt that is running and gives up, so the offline engine can answer", async () => {
    const answer = run([groq("never"), nim("never")]);
    expect(await doneAfter(answer, 44.9)).toBe(false);
    expect(await doneAfter(answer, 0.2)).toBe(true);
    expect(await answer).toBeNull();
    expect(seen()).toEqual(["groq-primary 1 timeout timeout", "nim 1 timeout timeout"]);
    expect(waited()).toEqual([20, 25]);
  });

  it("also covers the repairs", async () => {
    const answer = run([groq({ text: BAD, after: 15 }, "never"), nim({ text: BAD, after: 6 }, "never")]);
    expect(await doneAfter(answer, 45.1)).toBe(true);
    expect(await answer).toBeNull();
    expect(seen()).toEqual(["groq-primary 1 invalid_output schema_mismatch", "groq-primary 2 timeout timeout", "nim 1 invalid_output schema_mismatch", "nim 2 timeout timeout"]);
    expect(waited()).toEqual([15, 20, 6, 4]);
  });

  it("starts nothing that could not finish in time", async () => {
    const answer = run([groq({ text: BAD, after: 19 }, { text: BAD, after: 19 }), nim({ text: BAD, after: 5 }, GOOD)]);
    expect(await doneAfter(answer, 43.1)).toBe(true);
    expect(await answer).toBeNull();
    expect(waited()).toEqual([19, 19, 5]);
  });

  it("does not touch an answer that comes just in time", async () => {
    const answer = run([groq("never"), nim({ text: GOOD, after: 24.9 })]);
    await doneAfter(answer, 45);
    expect(await answer).toEqual({ output: PARSED, provider: "nim" });
  });
});

describe("streamed answers", () => {
  /** Text pieces, then a normal end, unless an error or silence comes first. */
  function streaming(name: Provider["name"], pieces: (string | Error | "never")[]) {
    const model: MockLanguageModelV4 = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => {
        if (pieces[0] instanceof Error && pieces.length === 1) throw pieces[0];
        if (pieces[0] === "never") return never(abortSignal);
        const silent = pieces.includes("never");
        const parts = pieces.filter((p) => p !== "never").map((p) => (p instanceof Error ? { type: "error" as const, error: p } : { type: "text-delta" as const, id: "1", delta: p }));
        const all = [{ type: "text-start" as const, id: "1" }, ...parts, ...(silent ? [] : [{ type: "text-end" as const, id: "1" }, { type: "finish" as const, finishReason: finished("stop"), usage }])];
        if (!silent) return { stream: convertArrayToReadableStream(all) };
        return {
          stream: new ReadableStream({
            start(controller) {
              all.forEach((part) => controller.enqueue(part));
              abortSignal?.addEventListener("abort", () => controller.error(abortSignal.reason));
            },
          }),
        };
      },
    });
    return provider(name, model);
  }
  let sent: string[];
  const go = (...providers: Provider[]) => stream({ providers, prompt, onAttempt, send: (t) => void sent.push(t) });
  beforeEach(() => {
    sent = [];
  });

  it("arrive in pieces, with the name put back even when a placeholder is split", async () => {
    expect(await go(streaming("groq-primary", ["Good, [CAND", "IDATE_1]", ". Next [N%]?"]))).toBe("groq-primary");
    expect(sent).toEqual(["Good, ", "Priya", ". Next [N%]?"]);
    expect(attempts).toEqual([{ provider: "groq-primary", model: "groq-primary-model", attempt: 1, status: "ok", errorCode: null, latencyMs: expect.any(Number), inputTokens: 100, outputTokens: 20 }]);
  });

  it.each([
    ["the request fails", [httpError(503)], "error http_503"],
    ["the model is gone", [httpError(404)], "model_gone http_404"],
    ["it breaks off before any text", ["", httpError(500)], "error http_500"],
    ["there is only blank text", ["\n", "  "], "invalid_output empty"],
    ["there is no text", [], "invalid_output empty"],
  ] as [string, (string | Error)[], string][])("come from the next provider when %s", async (_, pieces, expected) => {
    expect(await go(streaming("groq-primary", pieces), streaming("nim", ["\n\nHello"]))).toBe("nim");
    expect(sent.join("")).toBe("Hello");
    expect(seen()).toEqual([`groq-primary 1 ${expected}`, "nim 1 ok"]);
  });

  it("are not started again once some text was sent", async () => {
    const nim = streaming("nim", ["Hello"]);
    expect(await go(streaming("groq-primary", ["Good, [CAND", httpError(500)]), nim)).toBe("groq-primary");
    expect(sent.join("")).toBe("Good, [CAND");
    expect(seen()).toEqual(["groq-primary 1 error http_500"]);
    expect(nim.model.doStreamCalls).toHaveLength(0);
  });

  it("come from the next provider when one never starts", async () => {
    vi.useFakeTimers();
    const answer = go(streaming("groq-primary", ["never"]), streaming("nim", ["Hello"]));
    await vi.advanceTimersByTimeAsync(9_900);
    expect(attempts).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(await answer).toBe("nim");
    expect(seen()).toEqual(["groq-primary 1 timeout timeout", "nim 1 ok"]);
  });

  it("end when a provider goes silent halfway", async () => {
    vi.useFakeTimers();
    const answer = go(streaming("groq-primary", ["Good, [CANDIDATE", "never"]), streaming("nim", ["Hello"]));
    await vi.advanceTimersByTimeAsync(10_100);
    expect(await answer).toBe("groq-primary");
    expect(sent.join("")).toBe("Good, [CANDIDATE");
    expect(seen()).toEqual(["groq-primary 1 timeout timeout"]);
  });

  it("end at the deadline, however long the model goes on", async () => {
    stopClock();
    const model = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => ({
        stream: new ReadableStream({
          async start(controller) {
            controller.enqueue({ type: "text-start", id: "1" });
            abortSignal!.addEventListener("abort", () => controller.error(abortSignal!.reason));
            for (let i = 1; !abortSignal!.aborted; i++) {
              controller.enqueue({ type: "text-delta", id: "1", delta: `${i} ` });
              await seconds(8);
            }
          },
        }),
      }),
    });
    const nim = streaming("nim", ["Hello"]);
    const answer = go(provider("groq-primary", model), nim);
    expect(await doneAfter(answer, 44.9)).toBe(false);
    expect(await doneAfter(answer, 0.2)).toBe(true);
    expect(await answer).toBe("groq-primary");
    // What was sent stays, and no other provider starts again.
    expect(sent.join("")).toBe("1 2 3 4 5 6 ");
    expect(attempts).toMatchObject([{ provider: "groq-primary", status: "timeout", latencyMs: 45_000 }]);
    expect(nim.model.doStreamCalls).toHaveLength(0);
  });

  it("are null when no provider has one", async () => {
    expect(await go(streaming("groq-primary", [httpError(500)]), streaming("nim", [httpError(410)]))).toBeNull();
    expect(sent).toEqual([]);
    expect(await go()).toBeNull();
  });
});

it("prints nothing itself, because an error can hold the whole prompt", async () => {
  const printed = (["log", "info", "warn", "error", "debug"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
  const failing = provider("groq-primary", new MockLanguageModelV4({ doGenerate: async () => Promise.reject(httpError(500, "x")), doStream: async () => Promise.reject(httpError(500, "x")) }));
  await run([failing, answering("nim", [BAD, rejectedByGroq("{")])]);
  await stream({ providers: [failing], prompt, onAttempt, send: () => {} });
  expect(seen()).toHaveLength(4);
  for (const spy of printed) expect(spy).not.toHaveBeenCalled();
});
