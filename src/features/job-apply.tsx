"use client";
import { ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import { dayLabel, STATUS_LABELS, type ApplicationStatus } from "@/lib/jobs/filters";
import { toastError } from "./toast-error";

type State = { status: ApplicationStatus | null; clickedAt: string | null };

/** The person's own state for one job. It changes at once and goes back if the server refuses. */
export function useApplication(jobId: string, initial: State) {
  const router = useRouter();
  // Laid over the server's values, so that a refresh does not undo a change that is on its way.
  const [over, setOver] = useState<Partial<State>>({});
  const [busy, setBusy] = useState(false);
  const state = { ...initial, ...over };

  async function send(change: Partial<State>, request: () => Promise<unknown>, done: string) {
    const before = over;
    setOver({ ...over, ...change });
    setBusy(true);
    try {
      await request();
      toast.success(done);
      // The counts of the tracker come from the server.
      router.refresh();
    } catch (err) {
      setOver(before);
      toastError(err, "Couldn't update. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return {
    ...state,
    busy,
    opened: () => setOver((o) => ({ ...o, clickedAt: new Date().toISOString() })),
    toggleSaved: () =>
      state.status === "saved"
        ? send({ status: null }, () => api(`/api/jobs/${jobId}/save`, { method: "DELETE" }), "Removed from saved jobs")
        : send({ status: "saved" }, () => api(`/api/jobs/${jobId}/save`, { method: "POST" }), "Saved"),
    setStatus: (status: ApplicationStatus) => send({ status }, () => api(`/api/jobs/${jobId}/application`, { method: "PATCH", json: { status } }), status === "applied" ? "Marked as applied" : `Moved to ${STATUS_LABELS[status]}`),
  };
}

/** Opens the listing through our own address, which records it. A plain link, because Next would load a `Link` in advance and record that. */
export function ApplyLink({ jobId, title, site, onOpen }: { jobId: string; title: string; site: string; onOpen(): void }) {
  return (
    <Button asChild size="sm" variant="secondary" className="h-auto min-h-8 max-w-full whitespace-normal py-1.5">
      <a href={`/jobs/${jobId}/apply`} target="_blank" rel="noopener noreferrer" onClick={onOpen}>
        <span className="min-w-0 break-words">Apply on {site}<span className="sr-only">: {title} (opens in a new tab)</span></span>
        <ExternalLink aria-hidden />
      </a>
    </Button>
  );
}

/** Asks only about a job that was opened and is not marked yet. */
export function AppliedPrompt({ status, clickedAt, title, busy, onApplied }: State & { title: string; busy: boolean; onApplied(): void }) {
  const ask = clickedAt !== null && (status === null || status === "saved");
  return (
    <div aria-live="polite" className="contents">
      {ask && (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          You opened this on {dayLabel(clickedAt)}. Did you apply?
          <Button size="sm" loading={busy} onClick={onApplied}>Mark as applied<span className="sr-only">: {title}</span></Button>
        </span>
      )}
    </div>
  );
}
