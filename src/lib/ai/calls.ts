import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../db";
import { errorForLog, logger } from "../logger";
import type { Attempt } from "./chain";
import type { Provider } from "./providers";
import type { RedactionCounts } from "./redact";

type Row = Omit<Attempt, "provider" | "model"> & { provider: Attempt["provider"] | "offline"; model: string | null; /** Of a coach turn. */ step?: number };

/** The row for an answer of the offline engine. */
export const offlineRow = (started: number) => ({ provider: "offline", model: null, attempt: 1, status: "ok", errorCode: null, latencyMs: Math.round(performance.now() - started), inputTokens: null, outputTokens: null }) as const;

/** Saves one row in `llm_calls` for every attempt at one request. Logging never makes a request fail. */
export function callLog(task: string, prompt: { id: string; version: number }, userId: string) {
  const requestId = crypto.randomUUID();
  const writes: Promise<void>[] = [];

  const save = async (row: Row, redactions: RedactionCounts | null) => {
    try {
      const db = await getDb();
      await db.insert(schema.llmCalls).values({ ...row, userId, requestId, task, promptId: prompt.id, promptVersion: prompt.version, redactions });
    } catch (err) {
      logger.error("ai_call_not_recorded", { task, requestId, ...errorForLog(err) });
    }
  };

  return {
    requestId,
    add(row: Row, redactions: RedactionCounts | null = null) {
      const { provider, model, attempt, step, status, errorCode, latencyMs } = row;
      const log = status === "ok" ? logger.info : status === "model_gone" ? logger.error : logger.warn;
      log(status === "model_gone" ? "ai_model_gone" : "ai_call", { requestId, task, provider, model, attempt, step, status, errorCode, latencyMs });
      writes.push(save(row, redactions));
    },
    /** Wait for this before the response ends: a serverless function may stop right after it. */
    saved: () => Promise.all(writes),
  };
}

/** Providers whose model was gone when they last answered. A timeout or a rate limit says nothing about that, so those rows are skipped. */
export async function withoutGoneModels(providers: readonly Provider[]): Promise<Provider[]> {
  const db = await getDb();
  const c = schema.llmCalls;
  const latest = await Promise.all(
    providers.map((p) =>
      db
        .select({ status: c.status })
        .from(c)
        .where(and(eq(c.provider, p.name), eq(c.model, p.modelId), inArray(c.status, ["ok", "invalid_output", "model_gone"])))
        .orderBy(desc(c.createdAt))
        .limit(1),
    ),
  );
  return providers.filter((_, i) => latest[i]?.[0]?.status !== "model_gone");
}
