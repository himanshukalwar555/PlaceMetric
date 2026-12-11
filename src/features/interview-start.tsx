"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

const MODES = [
  { id: "behavioral", title: "Behavioural", body: "Teamwork, conflict, ownership — answered with STAR." },
  { id: "technical", title: "Technical", body: "Fundamentals, debugging and trade-offs for your role." },
  { id: "system_design", title: "System design", body: "APIs, data models, scaling and failure modes." },
] as const;

export function InterviewStart({ defaultRole }: { defaultRole: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("behavioral");
  const [role, setRole] = useState(defaultRole);
  const [loading, setLoading] = useState(false);
  return (
    <form
      className="space-y-5 p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
          const { session } = await api<{ session: { id: string } }>("/api/interview", { method: "POST", json: { role, mode } });
          router.push(`/interview/${session.id}`);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Couldn't start the interview");
          setLoading(false);
        }
      }}
    >
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Interview type</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {MODES.map((m) => (
            <label key={m.id} className={cn("cursor-pointer rounded-lg border p-4 transition-colors", mode === m.id ? "border-brand bg-brand/6" : "border-line hover:border-muted")}>
              <input type="radio" name="mode" value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} className="sr-only" />
              <div className="font-medium">{m.title}</div>
              <div className="mt-1 text-sm text-muted">{m.body}</div>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Role" htmlFor="ivrole" className="flex-1">
          <Input id="ivrole" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Software Engineer" required minLength={2} />
        </Field>
        <Button type="submit" loading={loading}>Start interview</Button>
      </div>
    </form>
  );
}
