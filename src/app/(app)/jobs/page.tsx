import Link from "next/link";
import type { SearchParams } from "nuqs/server";
import { Panel, PageHeader } from "@/components/ui/primitives";
import { JobFilters } from "@/features/job-filters";
import { JobList } from "@/features/job-list";
import { JobMatchTool } from "@/features/job-match";
import { JobSort } from "@/features/job-sort";
import { JobSiteCard, JobSiteStrip, NoJobs } from "@/features/job-sites";
import { JobTracker } from "@/features/job-tracker";
import { Pagination } from "@/features/pagination";
import { requireUser } from "@/lib/auth/session";
import { createEmbedder } from "@/lib/ai/embeddings";
import { latestResume, recentMatches, skillsIn } from "@/lib/data";
import { sourcesById } from "@/lib/knowledge/context";
import { getDb } from "@/lib/db";
import { EMBEDDING_DIMENSIONS } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { defaultLevel, jobsUrl, LEVEL_LABELS, loadJobParams, POSTED_LABELS, STATUS_LABELS, STATUSES, type JobParams } from "@/lib/jobs/filters";
import { ensureResumeVector } from "@/lib/jobs/match";
import { searchJobs, trackedJobs, trackerCounts, type Tracker } from "@/lib/jobs/search";
import { getProfile, LOCATION_OPTIONS, ROLE_OPTIONS } from "@/lib/profile";
import { cn } from "@/lib/utils";

export const metadata = { title: "Job Recommendations" };

const embedder = createEmbedder(env, EMBEDDING_DIMENSIONS);

const pill = (active: boolean) => cn("rounded-full border px-3.5 py-1.5 text-sm font-medium", active ? "border-brand bg-brand/12 text-brand" : "border-line bg-surface text-muted hover:text-ink");

function Tabs({ tracker, tracked }: { tracker: boolean; tracked: number }) {
  return (
    <nav aria-label="Jobs" className="mb-5 flex flex-wrap gap-2">
      <Link href="/jobs" aria-current={tracker ? undefined : "page"} className={pill(!tracker)}>Openings</Link>
      <Link href={jobsUrl({ status: "all" })} aria-current={tracker ? "page" : undefined} className={pill(tracker)}>My tracker <span className="tabular">({tracked})</span></Link>
    </nav>
  );
}

function TrackerView({ tracker, status }: { tracker: Tracker; status: NonNullable<JobParams["status"]> }) {
  return (
    <>
      <nav aria-label="Status" className="mb-4 flex flex-wrap gap-2">
        {(["all", ...STATUSES] as const).map((s) => (
          <Link key={s} href={jobsUrl({ status: s })} aria-current={s === status ? "page" : undefined} className={pill(s === status)}>
            {s === "all" ? "All" : STATUS_LABELS[s]} <span className="tabular">({tracker.counts[s]})</span>
          </Link>
        ))}
      </nav>
      <div className="max-w-3xl space-y-4">
        {tracker.jobs.length ? <JobTracker jobs={tracker.jobs} /> : <Panel className="p-6 text-sm text-muted">{status === "all" ? "Nothing here yet. Save an opening, or mark one as applied, to follow it here." : `No jobs with the status "${STATUS_LABELS[status]}".`}</Panel>}
        <Pagination page={tracker.page} pages={tracker.pages} href={(page) => jobsUrl({ status, page })} label="Tracker pages" />
      </div>
    </>
  );
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  const [params, db] = await Promise.all([loadJobParams(searchParams), getDb()]);

  if (params.status) {
    const tracker = await trackedJobs(db, user.id, params.status, params.page);
    return (
      <>
        <PageHeader title="Job Recommendations" description="The jobs you saved and applied to, with your notes." />
        <Tabs tracker tracked={tracker.counts.all} />
        <TrackerView tracker={tracker} status={params.status} />
      </>
    );
  }

  const [profile, resume, counts, matches] = await Promise.all([getProfile(user.id), latestResume(user.id), trackerCounts(db, user.id), recentMatches(user.id, 1)]);
  const skills = resume && skillsIn(resume);
  const best = params.sort === "match" ? resume : null;
  // The first time, this embeds the resume. Switched off, a stored vector is not used either.
  const byText = best && env.EMBEDDINGS_DISABLED !== "true" && (await ensureResumeVector(db, embedder, env.EMBEDDING_MODEL, best, user.name));
  const match = matches[0]?.result ?? null;
  const matchSources = await sourcesById(match?.resources?.map((r) => r.resource) ?? []);
  const defaultExp = defaultLevel(profile?.status);
  const { role, exp, ...rest } = params;
  const level = exp ?? defaultExp;
  const result = await searchJobs(db, user.id, { ...rest, roles: role && role !== "any" ? [role] : [], exp: level }, params.page, skills, best && { resumeId: byText ? best.id : null, model: env.EMBEDDING_MODEL });
  // Only what the job site cards need goes to the browser.
  const wishes = profile && { targetRoles: profile.targetRoles, preferredLocations: profile.preferredLocations };

  return (
    <>
      <PageHeader title="Job Recommendations" description={best ? "The openings that fit your resume best come first." : skills ? "The newest openings first, each compared with the skills on your resume." : "The newest openings first. Upload your resume to see how your skills match each one."} />
      <Tabs tracker={false} tracked={counts.all} />
      <JobFilters roles={ROLE_OPTIONS} cities={LOCATION_OPTIONS} defaultExp={defaultExp} />
      <div className="mt-6 grid gap-8 xl:grid-cols-[1.25fr_1fr]">
        <section aria-label="Openings" className="min-w-0 space-y-4">
          <JobSiteStrip profile={wishes} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p role="status" className="text-sm text-muted tabular">
              {result.openings} {result.openings === 1 ? "opening" : "openings"} · {level === "any" ? "any level" : LEVEL_LABELS[level]} · {POSTED_LABELS[params.posted].toLowerCase()}
            </p>
            <JobSort hasResume={Boolean(resume)} byText={Boolean(byText)} />
          </div>
          {best && <p className="text-sm text-muted">{byText ? "Sorted by your skills and by how close each listing is to the text of your resume." : "Sorted by your skills only. We can't compare the text of your resume right now."}</p>}
          {result.groups.length ? (
            <>
              <JobList groups={result.groups} />
              <Pagination page={result.page} pages={result.pages} href={(page) => jobsUrl({ ...params, page })} label="Pages of openings" />
              <JobSiteCard profile={wishes} />
            </>
          ) : (
            <NoJobs profile={wishes} />
          )}
        </section>
        <section aria-label="Job description match" className="min-w-0">
          <JobMatchTool latest={match} latestSources={matchSources} hasResume={Boolean(resume)} />
        </section>
      </div>
    </>
  );
}
