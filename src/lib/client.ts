"use client";

export class ClientApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields?: Record<string, string[]>) {
    super(message);
  }
}

/** The error for a failed response, with the server's message if it sent one. */
export async function responseError(res: Response, fallback: string) {
  const e = (await res.json().catch(() => null))?.error;
  return new ClientApiError(res.status, e?.code ?? "network_error", e?.message ?? fallback, e?.fields);
}

/** JSON fetch wrapper that surfaces the server's error message. */
export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "content-type": "application/json", ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (!res.ok) throw await responseError(res, "We couldn't reach the server. Check your connection and try again.");
  return res.json() as Promise<T>;
}
