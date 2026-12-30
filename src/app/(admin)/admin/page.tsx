import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { createLoader, parseAsNumberLiteral, type SearchParams } from "nuqs/server";
import { Badge, PageHeader, Panel, PanelHeader } from "@/components/ui/primitives";
import { BarList } from "@/features/chart-parts";
import { TrendChart } from "@/features/trend-chart";
import { aiStats, GROQ_DAILY_REQUESTS, groqUse, RANGES, SYNC_OVERDUE_HOURS, syncStats, type Answerer } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { JSEARCH_DAILY_CAP, JSEARCH_MONTHLY_QUOTA } from "@/lib/jobs/sync";
import { cn } from "@/lib/utils";

/** Checked here too, because the title of a page that does not exist should not say "Admin". */
export async function generateMetadata() {
  await requireAdmin();
  return { title: "Admin" };
}

const load = createLoader({ days: parseAsNumberLiteral(RANGES).withDefault(7) });

const ANSWERERS: Record<Answerer, string> = { "groq-primary": "First Groq model", "groq-secondary": "Second Groq model", nim: "NVIDIA NIM (local tests)", offline: "Offline engine" };
const SOURCES = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", jsearch: "JSearch", demo: "Demo" };
const STATUS = { ok: ["good", "OK"], failed: ["bad", "Failed"], running: ["neutral", "Running"] } as const;

const clock = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
const number = new Intl.NumberFormat("en-IN");
const seconds = (ms: number | null) => (ms === null ? "–" : `${(ms / 1000).toFixed(1)} s`);
const share = (part: number, all: number) => (all ? `${Math.round((part / all) * 100)}%` : "–");
const words = (code: string) => code.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());

function Table({ caption, columns, rows }: { caption: string; columns: string[]; rows: { key: string; cells: React.ReactNode[] }[] }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
      <table className="w-full text-sm tabular">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-left text-muted">
            {columns.map((c, i) => <th key={c} scope="col" className={cn("px-3 py-2 font-medium whitespace-nowrap first:pl-5 last:pr-5", i > 0 && "text-right")}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, cells: [name, ...values] }) => (
            <tr key={key} className="border-b border-line last:border-0">
              <th scope="row" className="px-3 py-2 pl-5 text-left font-normal">{name}</th>
              {values.map((v, i) => <td key={i} className="px-3 py-2 text-right whitespace-nowrap last:pr-5">{v}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Tile = ({ label, value, note }: { label: string; value: string; note: string }) => (
  <Panel className="p-5">
    <p className="text-sm text-muted">{label}</p>
    <p className="mt-1 text-3xl font-semibold">{value}</p>
    <p className="mt-1 text-xs text-muted">{note}</p>
  </Panel>
);

const Empty = ({ children }: { children: string }) => <p className="p-5 text-sm text-muted">{children}</p>;

export default async function AdminPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdmin();
  const [{ days }, db] = await Promise.all([load(searchParams), getDb()]);
  const [ai, groq, sync] = await Promise.all([aiStats(db, days), groqUse(db, env.GROQ_API_KEY ? [env.GROQ_MODEL, env.GROQ_FALLBACK_MODEL] : []), syncStats(db)]);
  const by = (who: Answerer) => ai.answeredBy.find((a) => a.provider === who)?.requests ?? 0;
  const period = days === 1 ? "the last 24 hours" : `the last ${days} days`;

  return (
    <>
      <PageHeader
        title="Admin"
        description="AI requests and job syncs. Only totals: nothing here says who made a request or what was in it."
        action={
          <nav aria-label="Period" className="flex gap-1 text-sm">
            {RANGES.map((r) => (
              <Link key={r} href={`/admin?days=${r}`} aria-current={r === days ? "page" : undefined} className={cn("rounded-[var(--radius-control)] px-3 py-1.5", r === days ? "bg-brand text-brand-ink" : "text-muted hover:bg-sunken hover:text-ink")}>
                {r === 1 ? "24 hours" : `${r} days`}
              </Link>
            ))}
          </nav>
        }
      />

      {sync.overdue.length > 0 && (
        <Panel role="alert" className="mb-6 flex items-start gap-3 border-bad/40 p-5">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-bad" aria-hidden />
          <div className="text-sm">
            <p className="font-semibold">No complete job sync in the last {SYNC_OVERDUE_HOURS} hours</p>
            <p className="mt-1 text-muted">{sync.overdue.map((o) => `${SOURCES[o.source]}: ${o.at ? `last one ${clock.format(o.at)}` : "none yet"}`).join(" · ")}. Check the Sync jobs workflow in GitHub Actions.</p>
          </div>
        </Panel>
      )}

      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="AI requests" value={number.format(ai.requests)} note={`In ${period}`} />
          <Tile label="Not answered by the first model" value={share(ai.requests - by("groq-primary"), ai.requests)} note={`${number.format(by("offline"))} by the offline engine`} />
          <Tile label="Needed a repair" value={share(ai.repaired, ai.requests)} note="The first output did not fit the schema" />
          <Tile label="Slowest 5% take over" value={seconds(ai.p95)} note="All attempts at a request together" />
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="Requests per day" description="Days in India time" />
            {ai.perDay.length > 1 ? <div className="p-5"><TrendChart name="AI requests" byDate data={ai.perDay.map((d) => ({ at: `${d.day}T00:00:00+05:30`, value: d.requests }))} /></div> : <Empty>There is a chart once there are requests on two days of this period.</Empty>}
          </Panel>
          <Panel>
            <PanelHeader title="Who answered" description="The model or engine whose answer the person got" />
            {ai.requests ? (
              <div className="p-5"><BarList label="Requests by who answered" max={ai.requests} bars={ai.answeredBy.map((a) => ({ name: a.provider ? ANSWERERS[a.provider] : "Nobody", value: a.requests, label: number.format(a.requests), note: share(a.requests, ai.requests) }))} /></div>
            ) : (
              <Empty>No AI requests in this period.</Empty>
            )}
          </Panel>
        </div>

        <Panel>
          <PanelHeader title="Models" description="Every attempt counts, so one request can be in several rows. Times are those of attempts that worked." />
          {ai.models.length ? (
            <Table
              caption="Attempts by model"
              columns={["Model", "Attempts", "Worked", "Invalid output", "At its limit", "Failed", "Median", "95th percentile"]}
              rows={ai.models.map((m) => ({ key: `${m.provider} ${m.model}`, cells: [<>{m.model}<span className="block text-xs text-muted">{ANSWERERS[m.provider] ?? m.provider}</span></>, number.format(m.attempts), share(m.ok, m.attempts), share(m.invalid, m.attempts), m.limited, m.failed, seconds(m.p50), seconds(m.p95)] }))}
            />
          ) : (
            <Empty>No model was asked in this period.</Empty>
          )}
        </Panel>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="Features" />
            {ai.tasks.length ? (
              <Table caption="Requests by feature" columns={["Feature", "Requests", "Offline", "Repaired", "95th percentile"]} rows={ai.tasks.map((t) => ({ key: t.task, cells: [words(t.task), number.format(t.requests), share(t.offline, t.requests), share(t.repaired, t.requests), seconds(t.p95)] }))} />
            ) : (
              <Empty>No AI requests in this period.</Empty>
            )}
          </Panel>
          <Panel>
            <PanelHeader title="What went wrong" description="The most frequent, attempts that a later one made up for included" />
            {ai.failures.length ? (
              <Table caption="Failed attempts by reason" columns={["Reason", "Times"]} rows={ai.failures.map((f) => ({ key: `${f.model} ${f.status} ${f.code}`, cells: [<>{words(f.status)}{f.code && f.code !== f.status && ` (${f.code})`}<span className="block text-xs text-muted">{f.model}</span></>, number.format(f.times)] }))} />
            ) : (
              <Empty>No attempt failed in this period.</Empty>
            )}
          </Panel>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="Groq quota" description="Requests in the last 24 hours, whatever the period above" />
            {groq.length ? (
              <div className="p-5">
                <BarList label="Requests to each Groq model" max={GROQ_DAILY_REQUESTS} bars={groq.map((g) => ({ name: g.model, value: Math.min(g.requests, GROQ_DAILY_REQUESTS), label: `${g.requests} of ${GROQ_DAILY_REQUESTS}`, note: `${number.format(g.tokens)} tokens${g.refused ? ` · ${g.refused} refused` : ""}` }))} />
                <p className="mt-4 text-xs text-muted">Only requests of this app. Probes from a computer use the same quota and are not counted here.</p>
              </div>
            ) : (
              <Empty>No Groq key is set.</Empty>
            )}
          </Panel>
          <Panel>
            <PanelHeader title="JSearch quota" description="Requests by the job sync, days and months in UTC" />
            <div className="p-5">
              <BarList label="Requests to JSearch" max={1} bars={([["This month", sync.jsearch.month, JSEARCH_MONTHLY_QUOTA], ["Today", sync.jsearch.today, JSEARCH_DAILY_CAP]] as const).map(([name, used, of]) => ({ name, value: Math.min(used / of, 1), label: `${used} of ${of}` }))} />
              <p className="mt-4 text-xs text-muted">RapidAPI may start its month on another day, and checks with doctor are not counted here.</p>
            </div>
          </Panel>
        </div>

        <Panel>
          <PanelHeader title="Job syncs" description="The latest runs, one row for each source. Times in India." />
          {sync.runs.length ? (
            <Table
              caption="Latest job syncs"
              columns={["Source", "Started", "Status", "Took", "Requests", "Read", "New", "Refreshed"]}
              rows={sync.runs.map((r) => ({
                key: r.id,
                cells: [
                  <>{SOURCES[r.source]}{r.error && <span className="block max-w-xs text-xs break-words text-muted">{r.error}</span>}</>,
                  clock.format(r.startedAt),
                  <Badge key="status" tone={STATUS[r.status][0]}>{STATUS[r.status][1]}</Badge>,
                  r.finishedAt ? seconds(+r.finishedAt - +r.startedAt) : "–",
                  ...[r.queries, r.fetched, r.inserted, r.updated].map((v) => number.format(v)),
                ],
              }))}
            />
          ) : (
            <Empty>The job sync has not run on this database yet.</Empty>
          )}
        </Panel>
      </div>
    </>
  );
}
