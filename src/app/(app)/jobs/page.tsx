import { PageHeader } from "@/components/ui/primitives";
import { JobList } from "@/features/job-list";
import { JobMatchTool } from "@/features/job-match";
import { requireUser } from "@/lib/auth/session";
import { latestResume, recentMatches, recommendedJobs } from "@/lib/data";
import { NeedResume } from "@/features/need-resume";

export const metadata = { title: "Job Recommendations" };

export default async function JobsPage() {
  const user = await requireUser();
  const [jobs, resume, matches] = await Promise.all([recommendedJobs(user.id), latestResume(user.id), recentMatches(user.id, 1)]);
  return (
    <>
      <PageHeader title="Job Recommendations" description="Openings ranked by how well your resume skills match each one." />
      <div className="grid gap-8 xl:grid-cols-[1.25fr_1fr]">
        <section aria-label="Recommended jobs">
          <JobList
            hasResume={!!resume}
            jobs={jobs.map(({ job, fit, matched, missing, saved }) => ({ ...job, postedAt: job.postedAt.toISOString(), fit, matched, missing, saved }))}
          />
        </section>
        <section aria-label="Job description match">
          {resume ? <JobMatchTool latest={matches[0]?.result ?? null} /> : <NeedResume what="Job matching" />}
        </section>
      </div>
    </>
  );
}
