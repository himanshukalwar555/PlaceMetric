"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Field, Panel, Select, Textarea } from "@/components/ui/primitives";
import { api } from "@/lib/client";
import { dayLabel, MAX_NOTES, STATUS_LABELS, STATUSES, type ApplicationStatus } from "@/lib/jobs/filters";
import type { TrackedJob } from "@/lib/jobs/search";
import { AppliedPrompt, ApplyLink, useApplication } from "./job-apply";
import { toastError } from "./toast-error";

function Notes({ job }: { job: TrackedJob }) {
  const [saved, setSaved] = useState(job.notes ?? "");
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api(`/api/jobs/${job.jobId}/application`, { method: "PATCH", json: { notes: text } });
          setSaved(text);
          toast.success("Notes saved");
        } catch (err) {
          toastError(err, "Couldn't save your notes");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Notes" htmlFor={`notes-${job.jobId}`}>
        <Textarea id={`notes-${job.jobId}`} value={text} maxLength={MAX_NOTES} onChange={(e) => setText(e.target.value)} className="min-h-20" placeholder="Contacts, interview dates, what to prepare" />
      </Field>
      {text !== saved && <Button type="submit" size="sm" loading={busy} className="mt-2">Save notes</Button>}
    </form>
  );
}

function Tracked({ job }: { job: TrackedJob }) {
  const router = useRouter();
  const state = useApplication(job.jobId, job);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const status = state.status ?? "saved";

  async function remove() {
    setRemoving(true);
    try {
      await api(`/api/jobs/${job.jobId}/application`, { method: "DELETE" });
      toast.success("Removed from your tracker");
      router.refresh();
    } catch (err) {
      toastError(err, "Couldn't remove it");
      setRemoving(false);
    }
  }

  return (
    <Panel className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-[17px] font-semibold">{job.title}{job.closed && <Badge tone="outline" className="ml-2 align-middle">Listing closed</Badge>}</h3>
          <p className="mt-0.5 text-sm text-muted"><span className="font-medium text-ink">{job.company}</span>{job.city && ` · ${job.city}`}</p>
          <p className="mt-0.5 text-sm text-muted">{job.appliedAt && status !== "saved" ? `Applied ${dayLabel(job.appliedAt)}` : `Added ${dayLabel(job.addedAt)}`}</p>
        </div>
        <Field label="Status" htmlFor={`status-${job.jobId}`} className="w-40">
          <Select id={`status-${job.jobId}`} value={status} disabled={state.busy} onChange={(e) => state.setStatus(e.target.value as ApplicationStatus)}>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </Select>
        </Field>
      </div>
      <Notes job={job} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {job.canApply && <ApplyLink jobId={job.jobId} title={job.title} site={job.publisher || job.company} onOpen={state.opened} />}
        <AppliedPrompt status={state.status} clickedAt={state.clickedAt} title={job.title} busy={state.busy} onApplied={() => state.setStatus("applied")} />
        <span className="ml-auto flex items-center gap-2">
          {confirming ? (
            <>
              <span className="text-sm text-muted">Remove this job and its notes?</span>
              <Button size="sm" variant="danger" loading={removing} onClick={remove}>Remove</Button>
              <Button size="sm" variant="ghost" autoFocus onClick={() => setConfirming(false)}>Keep</Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>Remove<span className="sr-only"> {job.title} from your tracker</span></Button>
          )}
        </span>
      </div>
    </Panel>
  );
}

export function JobTracker({ jobs }: { jobs: TrackedJob[] }) {
  return <ul className="space-y-3">{jobs.map((j) => <li key={j.jobId}><Tracked job={j} /></li>)}</ul>;
}
