import { logger } from "../logger";

// No `server-only` here: the knowledge sync runs through tsx.

/** Search waits this long for the vector of a query, then goes on with keywords only. */
export const QUERY_TIMEOUT_MS = 3_000;
const DOCUMENTS_TIMEOUT_MS = 30_000;
/** Texts in one request. */
const BATCH = 32;

export type EmbeddingConfig = { CLOUDFLARE_ACCOUNT_ID?: string; CLOUDFLARE_API_TOKEN?: string; EMBEDDING_MODEL: string; EMBEDDINGS_DISABLED?: "true" | "false" };
export type Embedder = {
  model: string;
  /** Null if it fails or takes too long. Never pass anything a person wrote without redacting it first. */
  query(text: string): Promise<number[] | null>;
  /** Vectors in the order of the texts. A batch that fails twice is null for each of its texts. */
  documents(texts: string[]): Promise<(number[] | null)[]>;
};

/** A short code for the log. A message could quote the text that was sent. */
const codeOf = (err: unknown) => (err instanceof EmbeddingError ? err.message : err instanceof Error ? err.name : "unknown");
class EmbeddingError extends Error {}

/** Embeddings from Cloudflare Workers AI. Null without the two keys, or when switched off: search then uses keywords only. */
export function createEmbedder({ CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, EMBEDDING_MODEL: model, EMBEDDINGS_DISABLED: off }: EmbeddingConfig, dimensions: number): Embedder | null {
  if (!account || !token || off === "true") return null;

  /** The model adds its own instruction to `queries`, so the two kinds of text must not be mixed up. */
  async function request(kind: "queries" | "documents", texts: string[], timeout: number): Promise<number[][]> {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ [kind]: texts }),
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) throw new EmbeddingError(`http_${res.status}`);
    const data = ((await res.json()) as { result?: { data?: unknown } }).result?.data;
    const fits = Array.isArray(data) && data.length === texts.length && data.every((v) => Array.isArray(v) && v.length === dimensions && v.every(Number.isFinite));
    if (!fits) throw new EmbeddingError("unexpected_answer");
    return data as number[][];
  }

  return {
    model,
    async query(text) {
      try {
        return (await request("queries", [text], QUERY_TIMEOUT_MS))[0]!;
      } catch (err) {
        logger.warn("embedding_failed", { kind: "query", model, error: codeOf(err) });
        return null;
      }
    },
    async documents(texts) {
      const out: (number[] | null)[] = [];
      for (let i = 0; i < texts.length; i += BATCH) {
        const batch = texts.slice(i, i + BATCH);
        let vectors: number[][] | null = null;
        for (let attempt = 1; attempt <= 2 && !vectors; attempt++) {
          try {
            vectors = await request("documents", batch, DOCUMENTS_TIMEOUT_MS);
          } catch (err) {
            logger.warn("embedding_failed", { kind: "documents", model, attempt, error: codeOf(err) });
          }
        }
        out.push(...(vectors ?? batch.map(() => null)));
      }
      return out;
    },
  };
}
