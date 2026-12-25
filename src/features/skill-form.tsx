"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { api } from "@/lib/client";
import { toastError } from "./toast-error";

export function SkillForm({ roles, defaultRole }: { roles: string[]; defaultRole?: string }) {
  const router = useRouter();
  const [role, setRole] = useState(defaultRole ?? "");
  const [loading, setLoading] = useState(false);
  return (
    <form
      className="flex flex-col gap-3 p-5 sm:flex-row"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
          await api("/api/skills", { method: "POST", json: { targetRole: role } });
          toast.success("Skill analysis ready");
          router.refresh();
        } catch (err) {
          toastError(err, "Analysis failed");
        } finally {
          setLoading(false);
        }
      }}
    >
      <label htmlFor="role" className="sr-only">Target role</label>
      <Input id="role" list="role-options" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Backend Engineer, Data Analyst" required minLength={2} />
      <datalist id="role-options">{roles.map((r) => <option key={r} value={r} />)}</datalist>
      <Button type="submit" loading={loading} className="shrink-0">{loading ? "Analysing…" : "Analyse skills"}</Button>
    </form>
  );
}
