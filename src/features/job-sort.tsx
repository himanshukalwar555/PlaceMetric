"use client";
import { useQueryStates } from "nuqs";
import { useTransition } from "react";
import { InfoTip } from "@/components/ui/info-tip";
import { Select } from "@/components/ui/primitives";
import { jobParams, SORT_LABELS, type JobParams } from "@/lib/jobs/filters";

/**
 * Edits the sort in the URL. Best match compares with a resume, so without one it cannot be chosen, and says why.
 * `byText`: the order shown also uses the text of the resume, which the percentages on the cards do not.
 */
export function JobSort({ hasResume, byText }: { hasResume: boolean; byText: boolean }) {
  const [pending, startTransition] = useTransition();
  const [{ sort }, setParams] = useQueryStates({ sort: jobParams.sort, page: jobParams.page }, { shallow: false, startTransition });
  return (
    <div className="relative flex items-center gap-2" aria-busy={pending}>
      <label htmlFor="job-sort" className="shrink-0 text-sm text-muted">Sort by</label>
      <Select id="job-sort" value={hasResume ? sort : "newest"} onChange={(e) => void setParams({ sort: e.target.value as JobParams["sort"], page: null })}>
        <option value="newest">{SORT_LABELS.newest}</option>
        <option value="match" disabled={!hasResume}>{hasResume ? SORT_LABELS.match : `${SORT_LABELS.match} (upload your resume first)`}</option>
      </Select>
      {byText && sort === "match" && <InfoTip label="How Best match works">Ranked by your skills and how closely the job matches your resume. The % shows skill match only.</InfoTip>}
    </div>
  );
}
