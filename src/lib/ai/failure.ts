/** Turns whatever a provider call throws into a status and a short code. */
import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError, RetryError, StreamProviderError } from "ai";
import type { llmCallStatus } from "../db/schema";

export type CallStatus = (typeof llmCallStatus.enumValues)[number];

export type Failure = {
  status: Exclude<CallStatus, "ok">;
  code: string;
  /** What the model wrote, when there is something to repair. Never log it. */
  text?: string;
};

/** Error messages can quote the model's output or the prompt, so only values shaped like a code are kept. */
const safeCode = (value: unknown) => {
  const code = typeof value === "string" || typeof value === "number" ? String(value) : "";
  return /^[\w.-]{1,40}$/.test(code) ? code : undefined;
};

type ErrorBody = { error?: { code?: unknown; failed_generation?: unknown } };

function parseBody(body: string | undefined): ErrorBody["error"] {
  try {
    const parsed = JSON.parse(body ?? "") as ErrorBody | null;
    return typeof parsed?.error === "object" ? parsed.error : undefined;
  } catch {
    return undefined;
  }
}

function classifyHttp(status: number, body: ErrorBody["error"]): Failure {
  const code = safeCode(body?.code);
  // Groq's strict mode checks the finished output and answers 400 when it does not fit, with the output in the error.
  if (code === "json_validate_failed") {
    return { status: "invalid_output", code, text: typeof body?.failed_generation === "string" ? body.failed_generation : undefined };
  }
  // The same for a tool that we did not offer, or that it called when it should answer.
  if (code === "tool_use_failed") return { status: "invalid_output", code };
  if (status === 404 || status === 410 || code === "model_not_found" || code === "model_decommissioned") return { status: "model_gone", code: `http_${status}` };
  // Groq answers 413 with this code when one request alone is over the tokens allowed in a minute.
  if (status === 429 || code === "rate_limit_exceeded") return { status: "rate_limited", code: `http_${status}` };
  return { status: "error", code: status < 300 ? "bad_response" : `http_${status}` };
}

export function classify(err: unknown): Failure {
  if (RetryError.isInstance(err)) return classify(err.lastError);
  if (NoObjectGeneratedError.isInstance(err)) {
    const text = err.text?.trim();
    if (!text) return { status: "invalid_output", code: "empty" };
    // Asking again would be cut off in the same place.
    if (err.finishReason === "length") return { status: "invalid_output", code: "cut_off" };
    return { status: "invalid_output", code: "schema_mismatch", text };
  }
  if (NoOutputGeneratedError.isInstance(err)) return { status: "invalid_output", code: "empty" };
  if (APICallError.isInstance(err)) {
    if (err.statusCode) return classifyHttp(err.statusCode, parseBody(err.responseBody));
    return { status: "error", code: safeCode((err.cause as { code?: unknown } | undefined)?.code) ?? "network" };
  }
  if (StreamProviderError.isInstance(err)) {
    return err.statusCode ? classifyHttp(err.statusCode, { code: err.code }) : { status: "error", code: safeCode(err.code) ?? "stream" };
  }
  const name = err instanceof Error || err instanceof DOMException ? err.name : undefined;
  if (name === "AI_ToolChoiceViolationError") return { status: "invalid_output", code: "tool_not_allowed" };
  if (name === "TimeoutError" || name === "AbortError") return { status: "timeout", code: "timeout" };
  return { status: "error", code: safeCode(name) ?? "unknown" };
}
