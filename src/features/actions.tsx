"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { api } from "@/lib/client";
import { toastError } from "./toast-error";

/** Button that POSTs to an endpoint, toasts the outcome and refreshes server data. */
export function RunButton({ url, json, label, busyLabel, success, method = "POST", ...props }: ButtonProps & { url: string; json?: unknown; label: string; busyLabel?: string; success?: string; method?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  return (
    <Button
      {...props}
      loading={loading}
      onClick={async () => {
        setLoading(true);
        try {
          await api(url, { method, json: json ?? {} });
          if (success) toast.success(success);
          router.refresh();
        } catch (e) {
          toastError(e, "That didn't work. Try again.");
        } finally {
          setLoading(false);
        }
      }}
    >
      {loading && busyLabel ? busyLabel : label}
    </Button>
  );
}
