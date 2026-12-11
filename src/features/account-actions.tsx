"use client";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth/auth-client";
import { api } from "@/lib/client";

const CONFIRM = "delete my account";

export function SignOutButton({ variant = "ghost" }: { variant?: "ghost" | "secondary" }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  return (
    <Button
      variant={variant}
      size="sm"
      loading={loading}
      onClick={async () => {
        setLoading(true);
        await authClient.signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      <LogOut aria-hidden /> Sign out
    </Button>
  );
}

/** Typed-confirmation account deletion. Deleting cascades to every user-owned row. */
export function DeleteAccount({ id = "confirmDelete" }: { id?: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        if (confirm !== CONFIRM) return;
        setDeleting(true);
        try {
          await api("/api/account/profile", { method: "DELETE" });
          router.push("/");
          router.refresh();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Couldn't delete account");
          setDeleting(false);
        }
      }}
    >
      <Field label={`Type "${CONFIRM}" to confirm`} htmlFor={id} className="flex-1">
        <Input id={id} value={confirm} autoComplete="off" onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <Button type="submit" variant="danger" disabled={confirm !== CONFIRM} loading={deleting}>
        Delete account
      </Button>
    </form>
  );
}
