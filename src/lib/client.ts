"use client";

export class ClientApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields?: Record<string, string[]>) {
    super(message);
  }
}

/** JSON fetch wrapper that surfaces the server's error message. */
export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "content-type": "application/json", ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const e = body?.error;
    throw new ClientApiError(res.status, e?.code ?? "network_error", e?.message ?? "We couldn't reach the server. Check your connection and try again.", e?.fields);
  }
  return res.json() as Promise<T>;
}
