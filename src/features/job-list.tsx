"use client";
import { Bookmark, BookmarkCheck, MapPin } from "lucide-react";
import { useState } from "react";
import { Badge, Panel } from "@/components/ui/primitives";
import { dayLabel, MODE_LABELS, STATUS_LABELS, TYPE_LABELS } from "@/lib/jobs/filters";
import { salaryLabel } from "@/lib/jobs/salary";
import type { JobGroup, Opening } from "@/lib/jobs/search";
import { cn } from "@/lib/utils";
import { AppliedPrompt, ApplyLink, useApplication } from "./job-apply";

const MAX_BADGES = 8;

function experienceLabel({ experienceMin, level }: Opening) {
  if (experienceMin !== null) return experienceMin === 0 ? "Freshers welcome" : `${experienceMin}+ years`;
  return level === null ? "Experience not stated" : null;
}

const facts = (o: Opening) => [TYPE_LABELS[o.type], o.mode && MODE_LABELS[o.mode], experienceLabel(o), salaryLabel(o), `Posted ${dayLabel(o.postedAt)}`].filter(Boolean).join(" · ");

function SaveButton({ title, job }: { title: string; job: ReturnType<typeof useApplication> }) {
  // Past "saved", the tracker decides; the bookmark must not lose an application.
  if (job.status && job.status !== "saved") return <Badge tone="brand">{STATUS_LABELS[job.status]}</Badge>;
  const saved = job.status === "saved";
  return (
    <button onClick={job.toggleSaved} disabled={job.busy} aria-pressed={saved} aria-label={`Save ${title}`} className="rounded-md p-2 text-muted hover:bg-sunken hover:text-ink">
      {saved ? <BookmarkCheck className="size-5 text-brand" aria-hidden /> : <Bookmark className="size-5" aria-hidden />}
    </button>
  );
}

function Actions({ opening, job }: { opening: Opening; job: ReturnType<typeof useApplication> }) {
  if (!opening.canApply) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <ApplyLink jobId={opening.id} title={opening.title} site={opening.publisher || opening.company} onOpen={job.opened} />
      <AppliedPrompt status={job.status} clickedAt={job.clickedAt} title={opening.title} busy={job.busy} onApplied={() => job.setStatus("applied")} />
    </div>
  );
}

function Skills({ opening: { matched, missing } }: { opening: Opening }) {
  const all = [...matched.map((name) => ({ name, has: true })), ...missing.map((name) => ({ name, has: false }))];
  if (!all.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {all.slice(0, MAX_BADGES).map(({ name, has }) => <Badge key={name} tone={has ? "good" : "outline"}>{name}</Badge>)}
      {all.length > MAX_BADGES && <span className="self-center text-xs text-muted">+{all.length - MAX_BADGES} more</span>}
    </div>
  );
}

/** One of the look-alike openings behind a card. They share the title, so its own text and date tell them apart. */
function OtherOpening({ opening }: { opening: Opening }) {
  const job = useApplication(opening.id, opening);
  return (
    <li className="border-t border-line pt-4">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-sm text-muted"><MapPin className="size-3.5 shrink-0" aria-hidden />{opening.location}</p>
          <p className="text-sm text-muted">{facts(opening)}{opening.fit !== null && ` · ${opening.fit}% skill match`}</p>
        </div>
        <SaveButton title={`${opening.title}, posted ${dayLabel(opening.postedAt)}`} job={job} />
      </div>
      <p className="mt-2 line-clamp-2 text-sm leading-relaxed">{opening.description}</p>
      <Actions opening={opening} job={job} />
    </li>
  );
}

function JobCard({ group: { openings } }: { group: JobGroup }) {
  const [first, ...others] = openings as [Opening, ...Opening[]];
  const job = useApplication(first.id, first);
  const [open, setOpen] = useState(false);
  return (
    <Panel className="p-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-[17px] font-semibold">{first.title}{others.length > 0 && <Badge tone="brand" className="ml-2 align-middle">{openings.length} openings</Badge>}</h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span className="font-medium text-ink">{first.company}</span>
            <span className="flex items-center gap-1"><MapPin className="size-3.5 shrink-0" aria-hidden />{first.location}</span>
          </div>
          <p className="mt-0.5 text-sm text-muted">{facts(first)}</p>
        </div>
        {first.fit !== null && (
          <div className="text-right">
            <div className={cn("tabular text-2xl font-semibold", first.fit >= 70 ? "text-good" : first.fit >= 40 ? "text-fair" : "text-muted")}>{first.fit}%</div>
            <div className="text-xs text-muted">skill match</div>
          </div>
        )}
        <SaveButton title={first.title} job={job} />
      </div>
      <p className="mt-3 line-clamp-3 text-sm leading-relaxed">{first.description}</p>
      <Skills opening={first} />
      <Actions opening={first} job={job} />
      {others.length > 0 && (
        <div className="mt-4">
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="text-sm font-medium text-brand hover:underline">
            {open ? "Hide" : "Show"} {others.length === 1 ? "the other opening" : `the other ${others.length} openings`}<span className="sr-only"> for {first.title} at {first.company}</span>
          </button>
          {open && <ul className="mt-3 space-y-4">{others.map((o) => <OtherOpening key={o.id} opening={o} />)}</ul>}
        </div>
      )}
    </Panel>
  );
}

export function JobList({ groups }: { groups: JobGroup[] }) {
  return <ul className="space-y-3">{groups.map((g) => <li key={g.openings[0]!.id}><JobCard group={g} /></li>)}</ul>;
}
