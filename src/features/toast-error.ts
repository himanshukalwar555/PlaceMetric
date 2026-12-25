"use client";
import { toast } from "sonner";
import { ClientApiError } from "@/lib/client";

/** Shows why a request failed. A limit stays on screen longer, because it says how long to wait. */
export function toastError(err: unknown, fallback: string) {
  const limited = err instanceof ClientApiError && err.status === 429;
  toast.error(err instanceof Error ? err.message : fallback, limited ? { duration: 12_000 } : undefined);
}
