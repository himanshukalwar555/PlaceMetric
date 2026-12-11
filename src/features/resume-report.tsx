import Link from "next/link";
import { Badge, Meter, Panel, PanelHeader, ScoreDial } from "@/components/ui/primitives";
import type { ResumeAnalysis } from "@/lib/ai/schemas";

const PRIORITY = { high: "bad", medium: "fair", low: "outline" } as const;

export function ResumeReport({ a }: { a: ResumeAnalysis }) {
  const byCategory = a.extractedSkills.reduce<Record<string, string[]>>((acc, s) => ((acc[s.category] ??= []).push(s.name), acc), {});
  return (
    <div className="space-y-6">
      <Panel className="grid gap-6 p-6 md:grid-cols-[auto_auto_1fr] md:items-center">
        <ScoreDial value={a.overallScore} label="Overall" />
        <ScoreDial value={a.atsScore} label="ATS" size={108} />
        <div>
          <h2 className="text-xl font-semibold">{a.headline}</h2>
          <p className="mt-2 leading-relaxed text-muted">{a.summary}</p>
        </div>
      </Panel>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Panel>
          <PanelHeader title="Section scores" />
          <ul className="divide-y divide-line">
            {a.sections.map((s) => (
              <li key={s.name} className="px-5 py-3.5">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-medium">{s.name}</span>
                  <span className="tabular font-semibold">{s.score}</span>
                </div>
                <Meter value={s.score} className="mt-2" label={`${s.name} score`} />
                <p className="mt-2 text-sm text-muted">{s.feedback}</p>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel>
          <PanelHeader title="What to fix first" description="Ordered by how much each fix will lift your score." />
          <ol className="divide-y divide-line">
            {[...a.improvements].sort((x, y) => ["high", "medium", "low"].indexOf(x.priority) - ["high", "medium", "low"].indexOf(y.priority)).map((imp, i) => (
              <li key={i} className="flex gap-4 px-5 py-4">
                <span className="tabular mt-0.5 w-5 shrink-0 text-sm text-muted">{i + 1}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{imp.issue}</span>
                    <Badge tone={PRIORITY[imp.priority]}>{imp.priority} priority</Badge>
                  </div>
                  <p className="mt-1 text-sm text-muted">{imp.suggestion}</p>
                </div>
              </li>
            ))}
            {!a.improvements.length && <li className="px-5 py-6 text-sm text-muted">No major issues found.</li>}
          </ol>
        </Panel>
      </div>

      {a.bulletRewrites.length > 0 && (
        <Panel>
          <PanelHeader title="Bullet rewrites" description="Replace the bracketed placeholders with your real numbers." />
          <ul className="divide-y divide-line">
            {a.bulletRewrites.map((b, i) => (
              <li key={i} className="grid gap-4 px-5 py-5 md:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-xs font-medium text-muted">Now</div>
                  <p className="leading-relaxed"><span className="marked">{b.original}</span></p>
                </div>
                <div>
                  <div className="mb-1.5 text-xs font-medium text-brand">Suggested</div>
                  <p className="leading-relaxed">{b.improved}</p>
                  <p className="mt-2 text-xs text-muted">{b.why}</p>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel>
          <PanelHeader title="Skills we found" description={`${a.extractedSkills.length} skills recognised`} />
          <div className="space-y-4 p-5">
            {Object.entries(byCategory).map(([cat, skills]) => (
              <div key={cat}>
                <div className="mb-2 text-xs font-medium text-muted">{cat}</div>
                <div className="flex flex-wrap gap-1.5">
                  {skills.map((s) => <Badge key={s}>{s}</Badge>)}
                </div>
              </div>
            ))}
            {!a.extractedSkills.length && <p className="text-sm text-muted">No recognised skills. Add a clear Skills section.</p>}
          </div>
        </Panel>
        <div className="space-y-6">
          <Panel>
            <PanelHeader title="Strengths" />
            <ul className="space-y-2 p-5 text-sm">
              {a.strengths.map((s) => <li key={s} className="flex gap-2"><span className="text-good" aria-hidden>✓</span>{s}</li>)}
            </ul>
          </Panel>
          <Panel>
            <PanelHeader title="Roles you fit" action={<Link href="/skills" className="text-sm text-brand hover:underline">Analyse a role</Link>} />
            <ul className="divide-y divide-line">
              {a.suggestedRoles.map((r) => (
                <li key={r.title} className="flex items-center justify-between px-5 py-3 text-sm">
                  <span>{r.title}</span>
                  <span className="tabular font-semibold">{r.fit}%</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
