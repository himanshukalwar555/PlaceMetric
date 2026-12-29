import Link from "next/link";
import { Panel, PanelHeader, PageHeader } from "@/components/ui/primitives";
import { BarList } from "@/features/chart-parts";
import { TrendChart } from "@/features/trend-chart";
import { PASS_MARK } from "@/lib/analysis/grading";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { STATUS_LABELS, STATUSES } from "@/lib/jobs/filters";
import { progressFor, type Score } from "@/lib/progress";

export const metadata = { title: "Your Progress" };

function Section({ title, description, href, link, children }: { title: string; description?: string; href: string; link: string; children: React.ReactNode }) {
  return (
    <Panel>
      <PanelHeader title={title} description={description} action={<Link href={href} className="shrink-0 text-sm text-brand hover:underline">{link}</Link>} />
      <div className="p-5">{children}</div>
    </Panel>
  );
}

const Empty = ({ children }: { children: string }) => <p className="text-sm text-muted">{children}</p>;

/** The latest score, and a line once there are two. */
function Scores({ name, unit = "", scores, more }: { name: string; unit?: string; scores: Score[]; more: string }) {
  const last = scores.at(-1)!, change = last.score - scores[0]!.score;
  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-3xl font-semibold">{last.score}{unit}</span>
        <span className="text-sm text-muted">{scores.length === 1 ? more : change === 0 ? `the same as the first of ${scores.length}` : `${Math.abs(change)} ${change > 0 ? "higher" : "lower"} than the first of ${scores.length}`}</span>
      </p>
      {scores.length > 1 && <div className="mt-3"><TrendChart name={name} outOf={100} data={scores.map((s) => ({ at: s.at, value: s.score }))} /></div>}
    </>
  );
}

export default async function ProgressPage() {
  const user = await requireUser();
  const { resume, readiness, interviews, subjects, goals, applications } = await progressFor(await getDb(), user.id);
  const [done, all] = [goals?.reduce((n, g) => n + g.done, 0) ?? 0, goals?.reduce((n, g) => n + g.goals, 0) ?? 0];

  return (
    <>
      <PageHeader title="Your Progress" description="Your scores, goals and applications over time. Charts show your last 20 results." />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section title="Resume score" href="/resume" link="Open analyzer">
          {resume.length ? <Scores name="Resume score" scores={resume} more="Upload an improved version to see a trend." /> : <Empty>Analyse your resume to get your first score.</Empty>}
        </Section>

        <Section title="Role readiness" description={readiness ? readiness.role : undefined} href="/skills" link="Analyse a role">
          {readiness ? (
            <>
              <Scores name="Readiness" unit="%" scores={readiness.scores} more="Analyse this role again after you update your resume to see a trend." />
              {readiness.others.length > 0 && <p className="mt-3 text-sm text-muted">Other roles: {readiness.others.map((o) => `${o.role} ${o.score}%`).join(", ")}</p>}
            </>
          ) : (
            <Empty>Analyse your skills for a target role to see how ready you are.</Empty>
          )}
        </Section>

        <Section title="Mock interviews" href="/interview" link="Practise">
          {interviews.length ? <Scores name="Interview score" scores={interviews} more="Finish another interview to see a trend." /> : <Empty>Finish a mock interview with feedback to get your first score.</Empty>}
        </Section>

        <Section title="Assessments" description={subjects.length ? `Your best score in each subject. The pass mark is ${PASS_MARK}%.` : undefined} href="/assessments" link="Take a test">
          {subjects.length ? (
            <BarList label="Best score by subject" max={100} bars={subjects.map((s) => ({ name: s.subject, value: s.best, label: `${s.best}%`, note: `${s.best >= PASS_MARK ? "Passed" : "Not passed yet"} · ${s.attempts} ${s.attempts === 1 ? "attempt" : "attempts"}` }))} />
          ) : (
            <Empty>Take a test to see your best score in each subject.</Empty>
          )}
        </Section>

        <Section title="Learning goals" description={goals && readiness ? `Your learning path for ${readiness.role}` : undefined} href={goals ? "/learning" : "/skills"} link={goals ? "Continue" : "Start"}>
          {goals ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-2"><span className="text-3xl font-semibold">{done} of {all}</span><span className="text-sm text-muted">goals done</span></p>
              <div className="mt-4"><BarList label="Goals done in each phase" max={1} bars={goals.map((g, i) => ({ name: `${i + 1}. ${g.phase}`, value: g.goals ? g.done / g.goals : 0, label: `${g.done} of ${g.goals}` }))} /></div>
            </>
          ) : (
            <Empty>Your learning path starts with a skill analysis for a target role.</Empty>
          )}
        </Section>

        <Section title="Applications" description={applications.all ? `${applications.all} ${applications.all === 1 ? "job" : "jobs"} in your tracker, by status` : undefined} href={applications.all ? "/jobs?status=all" : "/jobs"} link={applications.all ? "Open tracker" : "Find jobs"}>
          {applications.all ? (
            <BarList label="Applications by status" max={Math.max(...STATUSES.map((s) => applications[s]))} bars={STATUSES.map((s) => ({ name: STATUS_LABELS[s], value: applications[s], label: String(applications[s]) }))} />
          ) : (
            <Empty>Save a job, or mark one as applied, to follow it here.</Empty>
          )}
        </Section>
      </div>
    </>
  );
}
