import Link from "next/link";
import { ArrowRight, CalendarDays, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Meter, Panel, PanelHeader, ScoreDial } from "@/components/ui/primitives";
import { ScoreTrend } from "@/features/score-trend";
import { requireUser } from "@/lib/auth/session";
import { analysisHistory, dashboardStats, drivesFor, latestAnalysis, latestSkillGap, learningProgressFor, recommendedJobs } from "@/lib/data";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function Dashboard() {
  const user = await requireUser();
  const [analysis, history, gap, stats, drives, jobs] = await Promise.all([
    latestAnalysis(user.id), analysisHistory(user.id, 10), latestSkillGap(user.id), dashboardStats(user.id), drivesFor(user), recommendedJobs(user.id),
  ]);
  const progress = gap ? await learningProgressFor(gap.id) : [];
  const totalGoals = gap?.result.roadmap.reduce((n, p) => n + p.goals.length, 0) ?? 0;
  const pathPct = totalGoals ? Math.round((progress.length / totalGoals) * 100) : 0;
  const upcoming = drives.filter((d) => !d.past && !d.closed).slice(0, 3);
  const profileDone = user.cgpa != null && !!user.branch && !!user.graduationYear;

  const steps = [
    { done: !!analysis, label: "Analyse your resume", href: "/resume" },
    { done: !!gap, label: "Pick a target role", href: "/skills" },
    { done: profileDone, label: "Add academic details", href: "/settings" },
    { done: stats.interviews > 0, label: "Do a mock interview", href: "/interview" },
    { done: stats.certs > 0, label: "Earn a certificate", href: "/assessments" },
  ];
  const next = steps.find((s) => !s.done);

  return (
    <>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold sm:text-[28px]">{greeting()}, {user.name.split(" ")[0]}</h1>
        <p className="mt-1 text-muted">{next ? <>Next step: <Link className="font-medium text-brand hover:underline" href={next.href}>{next.label.toLowerCase()}</Link>.</> : "You've completed every setup step. Keep your scores moving."}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel>
          <PanelHeader title="Resume score" action={<Link href="/resume" className="text-sm text-brand hover:underline">Open analyzer</Link>} />
          {analysis ? (
            <div className="grid gap-6 p-5 sm:grid-cols-[auto_1fr] sm:items-center">
              <ScoreDial value={analysis.overallScore} label="Overall" size={120} />
              <div className="min-w-0">
                <p className="font-medium">{analysis.result.headline}</p>
                {history.length > 1 ? (
                  <ScoreTrend data={[...history].reverse().map((h) => ({ date: formatDate(h.createdAt).replace(/, \d{4}$/, ""), score: h.score }))} />
                ) : (
                  <p className="mt-2 text-sm text-muted">Upload an improved version to start tracking your progress over time.</p>
                )}
              </div>
            </div>
          ) : (
            <div className="p-5">
              <p className="text-muted">Upload your resume to get your score and personalised recommendations across PlaceMetric.</p>
              <Button asChild className="mt-4"><Link href="/resume">Analyse my resume</Link></Button>
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Getting started" description={`${steps.filter((s) => s.done).length} of ${steps.length} done`} />
          <ul className="p-2">
            {steps.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className="flex items-center gap-3 rounded-md px-3 py-2 text-sm hover:bg-sunken">
                  <span className={s.done ? "grid size-5 place-items-center rounded-full bg-good text-white" : "size-5 rounded-full border-2 border-line"}>{s.done && <Check className="size-3" />}</span>
                  <span className={s.done ? "text-muted line-through" : ""}>{s.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Panel>
          <PanelHeader title="Learning path" action={gap && <Link href="/learning" className="text-sm text-brand hover:underline">Continue</Link>} />
          <div className="p-5">
            {gap ? (
              <>
                <div className="text-sm text-muted">{gap.targetRole}</div>
                <div className="mt-1 flex items-baseline gap-2"><span className="tabular text-3xl font-semibold">{pathPct}%</span><span className="text-sm text-muted">complete</span></div>
                <Meter value={pathPct} className="mt-3" label="Learning path progress" />
                <div className="mt-4 text-sm"><span className="text-muted">Role readiness: </span><span className="tabular font-semibold">{gap.readiness}%</span></div>
              </>
            ) : (
              <p className="text-sm text-muted">Run a skill analysis to get a learning path for your target role. <Link href="/skills" className="text-brand hover:underline">Start</Link></p>
            )}
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Upcoming drives" action={<Link href="/drives" className="text-sm text-brand hover:underline">All drives</Link>} />
          <ul className="divide-y divide-line">
            {upcoming.map(({ drive: d, eligibility, registered }) => (
              <li key={d.id} className="px-5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{d.company}</span>
                  {registered ? <Badge tone="brand">Registered</Badge> : eligibility.eligible ? <Badge tone="good">Eligible</Badge> : null}
                </div>
                <div className="mt-0.5 flex items-center gap-1 text-xs text-muted"><CalendarDays className="size-3" /> {formatDate(d.driveDate)} · <span>₹{d.ctcLpa} LPA</span></div>
              </li>
            ))}
            {!upcoming.length && <li className="px-5 py-6 text-sm text-muted">No open drives right now.</li>}
          </ul>
        </Panel>

        <Panel>
          <PanelHeader title="Top job matches" action={<Link href="/jobs" className="text-sm text-brand hover:underline">All jobs</Link>} />
          <ul className="divide-y divide-line">
            {jobs.slice(0, 3).map(({ job, fit }) => (
              <li key={job.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0"><div className="truncate font-medium">{job.title}</div><div className="text-xs text-muted">{job.company}</div></div>
                {analysis && <span className="tabular text-sm font-semibold">{fit}%</span>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel className="mt-6">
        <dl className="grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
          {[
            { k: "Mock interviews", v: stats.interviews, href: "/interview" },
            { k: "Assessments taken", v: stats.assessmentsTaken, href: "/assessments" },
            { k: "Certificates", v: stats.certs, href: "/certificates" },
            { k: "Drives registered", v: stats.drives, href: "/drives" },
          ].map((s) => (
            <Link key={s.k} href={s.href} className="group px-5 py-4 hover:bg-sunken">
              <dt className="flex items-center justify-between text-sm text-muted">{s.k}<ArrowRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" /></dt>
              <dd className="tabular mt-1 text-2xl font-semibold">{s.v}</dd>
            </Link>
          ))}
        </dl>
      </Panel>
    </>
  );
}
