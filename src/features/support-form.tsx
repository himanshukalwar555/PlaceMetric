"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { api, ClientApiError } from "@/lib/client";

export function SupportForm() {
  const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const [ticket, setTicket] = useState<string | null>(null);
  if (ticket)
    return (
      <div className="p-5">
        <p className="font-medium">Message sent</p>
        <p className="mt-1 text-sm text-muted">Reference <span className="tabular font-mono">{ticket.slice(0, 8).toUpperCase()}</span>. We reply by email, usually within one working day.</p>
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => setTicket(null)}>Send another</Button>
      </div>
    );
  return (
    <form
      className="space-y-4 p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setLoading(true);
        setFields({});
        try {
          const r = await api<{ ticketId: string }>("/api/support", { method: "POST", json: Object.fromEntries(new FormData(e.currentTarget)) });
          setTicket(r.ticketId);
        } catch (err) {
          if (err instanceof ClientApiError) setFields(err.fields ?? {});
          toast.error(err instanceof Error ? err.message : "Couldn't send");
        } finally {
          setLoading(false);
        }
      }}
    >
      <Field label="Topic" htmlFor="topic">
        <Select id="topic" name="topic" defaultValue="ai_results">
          <option value="account">Account and sign-in</option><option value="ai_results">Resume or AI results</option><option value="placement">Placement drives</option><option value="bug">Something isn&apos;t working</option><option value="other">Other</option>
        </Select>
      </Field>
      <Field label="Subject" htmlFor="subject" error={fields.subject?.[0]}><Input id="subject" name="subject" required /></Field>
      <Field label="Message" htmlFor="message" hint="Include what you expected and what happened instead." error={fields.message?.[0]}><Textarea id="message" name="message" required className="min-h-32" /></Field>
      <div className="flex justify-end"><Button type="submit" loading={loading}>Send message</Button></div>
    </form>
  );
}
