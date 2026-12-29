import Link from "next/link";
import type { SearchParams } from "nuqs/server";
import { Panel, PanelHeader, PageHeader } from "@/components/ui/primitives";
import { BarList, ChartTable } from "@/features/chart-parts";
import { MarketRole } from "@/features/market-role";
import { RoleCityHeatmap } from "@/features/role-city-heatmap";
import { TrendChart } from "@/features/trend-chart";
import { requireUser } from "@/lib/auth/session";
import { resumeSkills } from "@/lib/data";
import { getDb } from "@/lib/db";
import { MIN_LISTINGS, MIN_WEEKS, openingsByRoleAndCity, skillShares, statedPay, weeklyOpenings, type SkillShares, type Trend } from "@/lib/jobs/market";
import { loadMarketParams } from "@/lib/jobs/market-params";
import { getProfile, ROLE_OPTIONS } from "@/lib/profile";

export const metadata = { title: "Job Market" };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Skills({ role, shares: { listings, companies, skills }, mine }: { role: string; shares: SkillShares; mine: Set<string> | null }) {
  const from = `${plural(listings, "opening")} at ${plural(companies, "company", "companies")}`;
  return (
    <Panel>
      <PanelHeader title="Skills employers ask for" description={skills.length ? `Share of ${role} openings that name each skill. From ${from}.` : undefined} />
      <div className="p-5">
        {skills.length ? (
          <>
            <BarList label={`Skills in ${role} openings`} max={100} bars={skills.map((s) => ({ name: s.name, value: s.share, label: `${s.share}%`, note: mine?.has(s.name) && "On your resume" }))} />
            <ChartTable caption={`Skills in ${role} openings`} columns={["Skill", "Openings", "Share"]} rows={skills.map((s) => [s.name, s.openings, `${s.share}%`])} />
            <p className="mt-3 text-xs text-muted">Soft skills, such as communication, are left out.</p>
          </>
        ) : (
          <p className="text-sm text-muted">We have only {from} for {role}. We show skills from {MIN_LISTINGS} openings, because fewer can&apos;t tell you what most employers want. Your <Link href="/skills" className="text-brand hover:underline">skill analysis</Link> covers this role.</p>
        )}
      </div>
    </Panel>
  );
}

function Weekly({ role, trend: { weeks, companies, points } }: { role: string; trend: Trend }) {
  return (
    <Panel>
      <PanelHeader title="Openings over time" description={points.length ? `${role} openings on the job boards of ${plural(companies, "company", "companies")}, counted once a week.` : undefined} />
      <div className="p-5">
        {points.length ? (
          <>
            <TrendChart name="Openings" byDate data={points.map((p) => ({ at: p.at, value: p.openings }))} />
            <p className="mt-3 text-xs text-muted">Only companies that we could count in every week shown are included. An opening can stay in the count for up to two weeks after it closes.</p>
          </>
        ) : weeks < MIN_WEEKS ? (
          <p className="text-sm text-muted">We count the openings once a week, and show the trend after {MIN_WEEKS} counts. So far there {weeks === 1 ? "is" : "are"} {weeks}.</p>
        ) : (
          <p className="text-sm text-muted">There are too few {role} openings on the job boards we follow to show a trend.</p>
        )}
      </div>
    </Panel>
  );
}

export default async function MarketPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  const [params, db, profile, mine] = await Promise.all([loadMarketParams(searchParams), getDb(), getProfile(user.id), resumeSkills(user.id)]);
  const role = params.role ?? ROLE_OPTIONS.find((r) => r === profile?.targetRoles[0]) ?? "Backend Engineer";
  const [counts, shares, trend, pay] = await Promise.all([openingsByRoleAndCity(db), skillShares(db, role), weeklyOpenings(db, role), statedPay(db)]);
  const total = counts.reduce((n, c) => n + c.openings, 0);

  return (
    <>
      <PageHeader title="Job Market" description="What the openings on PlaceMetric ask for, and where they are." />
      {total === 0 ? (
        <Panel className="p-6 text-sm text-muted">There are no openings to count right now. They are updated twice a day.</Panel>
      ) : (
        <div className="space-y-6">
          <MarketRole role={role} />
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <Skills role={role} shares={shares} mine={mine} />
            <Weekly role={role} trend={trend} />
          </div>
          <Panel>
            <PanelHeader title="Openings by role and city" description={`All ${total} openings that are listed now, for every role.`} />
            <div className="p-5"><RoleCityHeatmap counts={counts} /></div>
          </Panel>
          {pay.length > 0 && (
            <Panel>
              <PanelHeader title="Stated salaries by city" description="The middle salary of the openings that state one, for all roles together, in lakh rupees a year. Most openings state none." />
              <div className="p-5"><BarList label="Middle stated salary by city" max={Math.max(...pay.map((p) => p.medianLpa))} bars={pay.map((p) => ({ name: p.city, value: p.medianLpa, label: `₹${p.medianLpa} LPA`, note: plural(p.listings, "opening") }))} /></div>
            </Panel>
          )}
          <p className="text-xs text-muted">Counted from the openings we list: the careers pages of companies we follow, and a sample from job sites. This is not the whole job market. A job in several cities counts under the first one.</p>
        </div>
      )}
    </>
  );
}
