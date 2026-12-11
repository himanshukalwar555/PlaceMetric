"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";

export function DriveButton({ id, registered, disabled }: { id: string; registered: boolean; disabled: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  return (
    <Button
      size="sm"
      variant={registered ? "secondary" : "primary"}
      disabled={disabled && !registered}
      loading={loading}
      onClick={async () => {
        setLoading(true);
        try {
          await api(`/api/drives/${id}/register`, { method: registered ? "DELETE" : "POST" });
          toast.success(registered ? "Registration withdrawn" : "Registered for this drive");
          router.refresh();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Couldn't update registration");
        } finally {
          setLoading(false);
        }
      }}
    >
      {registered ? "Withdraw" : "Register"}
    </Button>
  );
}
