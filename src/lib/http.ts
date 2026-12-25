import "server-only";
import { NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { errorForLog, logger } from "./logger";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export type ApiErrorBody = { error: { code: string; message: string; requestId: string; fields?: Record<string, string[]> } };

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wraps a route handler with consistent error mapping and request logging. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    const requestId = crypto.randomUUID();
    const started = Date.now();
    try {
      const res = await handler(req, ctx);
      res.headers.set("x-request-id", requestId);
      logger.info("request", { requestId, method: req.method, path: new URL(req.url).pathname, status: res.status, ms: Date.now() - started });
      return res;
    } catch (err) {
      let status = 500;
      let headers: Record<string, string> = {};
      let body: ApiErrorBody["error"] = { code: "internal_error", message: "Something went wrong on our side. Try again in a moment.", requestId };
      if (err instanceof ApiError) {
        status = err.status;
        headers = err.headers;
        body = { code: err.code, message: err.message, requestId };
      } else if (err instanceof ZodError) {
        status = 400;
        body = {
          code: "invalid_input",
          message: err.issues[0]?.message ?? "Check the highlighted fields and try again.",
          requestId,
          fields: z.flattenError(err).fieldErrors as Record<string, string[]>,
        };
      }
      const log = status >= 500 ? logger.error : logger.warn;
      log("request_failed", { requestId, path: new URL(req.url).pathname, status, ...errorForLog(err) });
      return NextResponse.json({ error: body } satisfies ApiErrorBody, { status, headers: { ...headers, "x-request-id": requestId } });
    }
  };
}

export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    throw new ApiError(400, "invalid_json", "Request body must be valid JSON.");
  }
  return schema.parse(data);
}
