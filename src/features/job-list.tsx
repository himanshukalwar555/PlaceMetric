"use client";
import { Bookmark, BookmarkCheck, ExternalLink, MapPin } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Panel, Select } from "@/components/ui/primitives";
import { api } from "@/lib/client";
import { salaryLabel } from "@/lib/jobs/salary";
import { cn } from "@/lib/utils";

export type JobCard = {
  id: string; title: string; company: string; location: string; type: string; mode: string | null;
  salaryMinLpa: number | null; salaryMaxLpa: number | null; salaryIsEstimate: boolean; description: string;
  postedAt: string; fit: number | null; matched: string[]; missing: string[]; saved: boolean;
  /** Where to apply, always https. Demo jobs have none. */
  redirectUrl: string | null; publisher: string;
};

const TYPE = { full_time: "Full-time", internship: "Internship", contract: "Contract" } as Record<string, string>;
const MODE = { onsite: "On-site", hybrid: "Hybrid", remote: "Remote" } as Record<string, string>;

export function JobList({ jobs: initial, hasResume }: { jobs: JobCard[]; hasResume: boolean }) {
  const [jobs, setJobs] = useState(initial);
  const [type, setType] = useState("all");
  const [mode, setMode] = useState("all");
  const [savedOnly, setSavedOnly] = useState(false);
  const shown = useMemo(() => jobs.filter((j) => (type === "all" || j.type === type) && (mode === "all" || j.mode === mode) && (!savedOnly || j.saved)), [jobs, type, mode, savedOnly]);

  async function toggle(j: JobCard) {
    setJobs((all) => all.map((x) => (x.id === j.id ? { ...x, saved: !x.saved } : x)));
    try {
      await api(`/api/jobs/${j.id}/save`, { method: j.saved ? "DELETE" : "POST" });
      toast.success(j.saved ? "Removed from saved jobs" : "Saved");
    } catch (e) {
      setJobs((all) => all.map((x) => (x.id === j.id ? { ...x, saved: j.saved } : x)));
      toast.error(e instanceof Error ? e.message : "Couldn't update");
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select aria-label="Job type" value={type} onChange={(e) => setType(e.target.value)} className="w-40"><option value="all">All types</option>{Object.entries(TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Select aria-label="Work mode" value={mode} onChange={(e) => setMode(e.target.value)} className="w-40"><option value="all">Any location</option>{Object.entries(MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={savedOnly} onChange={(e) => setSavedOnly(e.target.checked)} className="size-4 accent-[var(--brand)]" /> Saved only</label>
        <span className="ml-auto text-sm text-muted tabular">{shown.length} jobs</span>
      </div>
      <ul className="space-y-3">
        {shown.map((j) => (
          <li key={j.id}>
            <Panel className="p-5">
              <div className="flex flex-wrap items-start gap-4">
                <div className="min-w-0 flex-1">
                  <h3 className="text-[17px] font-semibold">{j.title}</h3>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                    <span className="font-medium text-ink">{j.company}</span>
                    <span className="flex items-center gap-1"><MapPin className="size-3.5" />{j.location}</span>
                    <span>{[TYPE[j.type], j.mode && MODE[j.mode]].filter(Boolean).join(" · ")}</span>
                    {salaryLabel(j) && <span>{salaryLabel(j)}</span>}
                  </div>
                </div>
                {hasResume && j.fit !== null && (
                  <div className="text-right">
                    <div className={cn("tabular text-2xl font-semibold", j.fit >= 70 ? "text-good" : j.fit >= 40 ? "text-fair" : "text-muted")}>{j.fit}%</div>
                    <div className="text-xs text-muted">skill match</div>
                  </div>
                )}
                <button onClick={() => toggle(j)} aria-pressed={j.saved} aria-label={j.saved ? `Unsave ${j.title}` : `Save ${j.title}`} className="rounded-md p-2 text-muted hover:bg-sunken hover:text-ink">
                  {j.saved ? <BookmarkCheck className="size-5 text-brand" /> : <Bookmark className="size-5" />}
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed">{j.description}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {j.matched.map((s) => <Badge key={s} tone="good">{s}</Badge>)}
                {j.missing.map((s) => <Badge key={s} tone="outline">{s}</Badge>)}
              </div>
              {j.redirectUrl && (
                <Button asChild size="sm" variant="secondary" className="mt-4 h-auto min-h-8 max-w-full whitespace-normal py-1.5">
                  <a href={j.redirectUrl} target="_blank" rel="noopener noreferrer">
                    <span className="min-w-0 break-words">Apply on {j.publisher || j.company}<span className="sr-only">: {j.title} (opens in a new tab)</span></span>
                    <ExternalLink aria-hidden />
                  </a>
                </Button>
              )}
            </Panel>
          </li>
        ))}
        {!shown.length && <Panel className="p-6 text-sm text-muted">No jobs match these filters.</Panel>}
      </ul>
    </div>
  );
}
