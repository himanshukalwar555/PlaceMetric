import Link from "next/link";
import { TrendingDown, TrendingUp, Minus } from "lucide-react";
import { Badge, Meter, Panel, PanelHeader, PageHeader, ScoreDial } from "@/components/ui/primitives";
import { NeedResume } from "@/features/need-resume";
import { RunButton } from "@/features/actions";
import { requireUser } from "@/lib/auth/session";
import { latestInsights, latestResume } from "@/lib/data";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Career Intelligence" };
const DEMAND = { very_high: { label: "Very high demand", tone: "good" }, high: { label: "High demand", tone: "good" }, moderate: { label: "Moderate demand", tone: "fair" }, low: { label: "Low demand", tone: "bad" } } as const;
const MOMENTUM = { rising: TrendingUp, steady: Minus, cooling: TrendingDown } as const;

export default async function CareerPage() {
  const user = await requireUser();
  const [resume, insights] = await Promise.all([latestResume(user.id), latestInsights(user.id)]);
  if (!resume) return (<><PageHeader title="Career Intelligence" /><NeedResume what="Career intelligence" /></>);
  const stale = insights && +insights.createdAt < +resume.createdAt;
  const i = insights?.result;
  return (
    <>
      <PageHeader
        title="Career Intelligence"
        description="The career paths your profile fits best, with indicative salaries and the skills that would move you forward."
        action={<RunButton url="/api/insights" label={insights ? "Refresh insights" : "Generate insights"} busyLabel="Analysing your profile…" success="Insights updated" variant={insights && !stale ? "secondary" : "primary"} />}
      />
      {stale && <p className="mb-4 rounded-md border border-fair/30 bg-fair/8 px-4 py-2.5 text-sm">You&apos;ve uploaded a newer resume since these insights were generated. Refresh to update them.</p>}
      {!i ? (
        <Panel className="p-6 text-muted">Generate insights to see your best-fit career paths, salary ranges and trending skills.</Panel>
      ) : (
        <div className="space-y-6">
          <Panel className="grid gap-6 p-6 md:grid-cols-[auto_1fr] md:items-center">
            <ScoreDial value={i.marketPosition} label="Market fit" />
            <div>
              <p className="text-lg leading-relaxed">{i.summary}</p>
              <p className="mt-2 text-xs text-muted">Generated {formatDate(insights!.createdAt)}</p>
            </div>
          </Panel>

          <section aria-labelledby="paths">
            <h2 id="paths" className="mb-3 font-semibold">Best-fit career paths</h2>
            <div className="grid gap-4 lg:grid-cols-3">
              {i.paths.map((p, idx) => (
                <Panel key={p.title} className={idx === 0 ? "border-brand/40" : undefined}>
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-lg font-semibold">{p.title}</h3>
                      <span className="tabular text-2xl font-semibold">{p.fit}<span className="text-sm text-muted">%</span></span>
                    </div>
                    <Meter value={p.fit} className="mt-3" label={`${p.title} fit`} />
                    <Badge tone={DEMAND[p.demand].tone} className="mt-4">{DEMAND[p.demand].label}</Badge>
                    <p className="mt-3 text-sm text-muted">{p.why}</p>
                    <dl className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-sunken p-3 text-center">
                      {(["entry", "mid", "senior"] as const).map((k) => (
                        <div key={k}>
                          <dt className="text-xs capitalize text-muted">{k}</dt>
                          <dd className="font-semibold">₹{p.salaryRangeLpa[k]}L</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-3 text-sm">{p.growthOutlook}</p>
                    {p.nextSkills.length > 0 && (
                      <div className="mt-4">
                        <div className="text-xs font-medium text-muted">Learn next</div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">{p.nextSkills.map((s) => <Badge key={s} tone="outline">{s}</Badge>)}</div>
                      </div>
                    )}
                  </div>
                </Panel>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">Salaries are indicative annual CTC ranges in India (₹ lakhs), not offers.</p>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel>
              <PanelHeader title="Skills employers are hiring for" />
              <ul className="divide-y divide-line">
                {i.trendingSkills.map((t) => {
                  const Icon = MOMENTUM[t.momentum];
                  return (
                    <li key={t.name} className="flex items-center justify-between px-5 py-2.5 text-sm">
                      <span className="flex items-center gap-2"><Icon className={t.momentum === "rising" ? "size-4 text-good" : t.momentum === "cooling" ? "size-4 text-bad" : "size-4 text-muted"} aria-label={t.momentum} />{t.name}</span>
                      {t.haveIt ? <Badge tone="good">On your resume</Badge> : <Badge tone="outline">Not yet</Badge>}
                    </li>
                  );
                })}
              </ul>
            </Panel>
            <Panel>
              <PanelHeader title="Recommended next steps" />
              <ul className="divide-y divide-line">
                {i.actions.map((a) => (
                  <li key={a.title}>
                    <Link href={a.href} className="block px-5 py-3.5 hover:bg-sunken">
                      <div className="font-medium">{a.title}</div>
                      <div className="text-sm text-muted">{a.detail}</div>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
