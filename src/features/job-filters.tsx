"use client";
import { debounce, useQueryStates } from "nuqs";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/primitives";
import { jobParams, LEVEL_LABELS, MODE_LABELS, POSTED_LABELS, SALARY_OPTIONS, SOURCE_LABELS, TYPE_LABELS, type JobParams, type Level } from "@/lib/jobs/filters";
import { cn } from "@/lib/utils";

const CLEARED = { q: null, role: null, city: null, mode: null, type: null, exp: null, posted: null, salary: null, source: null, page: null };

/** Edits the filters in the URL; the server then sends the page again. `defaultExp` is what counts while the URL names no level. */
export function JobFilters({ roles, cities, defaultExp }: { roles: readonly string[]; cities: readonly string[]; defaultExp: Level | "any" }) {
  const [pending, startTransition] = useTransition();
  const [params, setParams] = useQueryStates(jobParams, { shallow: false, startTransition });
  // Another filter means another list, so it starts at the first page.
  const set = (change: { [K in keyof JobParams]?: JobParams[K] | null }) => void setParams({ ...change, page: null });
  const changed = Object.keys(CLEARED).some((k) => k !== "page" && params[k as keyof JobParams] !== jobParams[k as keyof JobParams].parseServerSide(undefined));

  const choice = (key: "role" | "city" | "mode" | "type" | "source", label: string, any: string, options: [string, string][], none = "") => (
    <Field label={label} htmlFor={`job-${key}`}>
      <Select id={`job-${key}`} value={params[key] ?? none} onChange={(e) => set({ [key]: e.target.value || null })}>
        <option value={none}>{any}</option>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </Select>
    </Field>
  );

  return (
    <form role="search" aria-label="Filter jobs" aria-busy={pending} onSubmit={(e) => e.preventDefault()} className="rounded-[var(--radius-panel)] border border-line bg-surface p-4 sm:p-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        <Field label="Search" htmlFor="job-q" className="col-span-2 md:col-span-3 lg:col-span-1">
          <Input id="job-q" type="search" maxLength={100} placeholder="Title or skill" value={params.q} onChange={(e) => void setParams({ q: e.target.value || null, page: null }, { limitUrlUpdates: debounce(400) })} />
        </Field>
        {/* "All roles" is written out, so that the job site links can tell it from a filter nobody touched. */}
        {choice("role", "Role", "All roles", roles.map((r) => [r, r]), "any")}
        {choice("city", "City", "All cities", cities.map((c) => [c, c]))}
        <Field label="Experience" htmlFor="job-exp">
          <Select id="job-exp" value={params.exp ?? defaultExp} onChange={(e) => set({ exp: e.target.value as Level | "any" })}>
            <option value="any">Any level</option>
            {Object.entries(LEVEL_LABELS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </Select>
        </Field>
        <Field label="Posted within" htmlFor="job-posted">
          <Select id="job-posted" value={params.posted} onChange={(e) => set({ posted: e.target.value as JobParams["posted"] })}>
            {(["1", "7", "30", "90", "any"] as const).map((value) => <option key={value} value={value}>{POSTED_LABELS[value]}</option>)}
          </Select>
        </Field>
        {choice("mode", "Work mode", "Any mode", Object.entries(MODE_LABELS))}
        {choice("type", "Job type", "All types", Object.entries(TYPE_LABELS))}
        <Field label="Minimum salary" htmlFor="job-salary">
          <Select id="job-salary" value={params.salary ?? ""} onChange={(e) => set({ salary: (Number(e.target.value) || null) as JobParams["salary"] })}>
            <option value="">Any, or not stated</option>
            {SALARY_OPTIONS.map((n) => <option key={n} value={n}>₹{n} LPA or more</option>)}
          </Select>
        </Field>
        {choice("source", "Source", "All sources", Object.entries(SOURCE_LABELS))}
        <div className="flex items-end">
          <Button type="button" variant="ghost" disabled={!changed} onClick={() => void setParams(CLEARED)} className={cn("w-full", !changed && "invisible")}>Clear filters</Button>
        </div>
      </div>
    </form>
  );
}
