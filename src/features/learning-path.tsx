"use client";
import { BookOpen, Check, Code2, FileText, PlayCircle, Target } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/ui/primitives";
import type { SkillGap } from "@/lib/ai/schemas";
import { api } from "@/lib/client";
import { cn } from "@/lib/utils";

const KIND_ICON = { course: PlayCircle, video: PlayCircle, docs: FileText, book: BookOpen, practice: Code2 } as const;

export function LearningPath({ reportId, roadmap, done: initial }: { reportId: string; roadmap: SkillGap["roadmap"]; done: string[] }) {
  const [done, setDone] = useState(() => new Set(initial));
  const total = roadmap.reduce((n, p) => n + p.goals.length, 0);
  const pct = total ? Math.round((done.size / total) * 100) : 0;

  async function toggle(phase: number, goal: number) {
    const key = `${phase}:${goal}`;
    const next = new Set(done);
    const value = !next.has(key);
    if (value) next.add(key); else next.delete(key);
    setDone(next);
    try {
      await api("/api/learning", { method: "POST", json: { reportId, phase, goal, done: value } });
    } catch (e) {
      setDone(new Set(done));
      toast.error(e instanceof Error ? e.message : "Couldn't save progress");
    }
  }

  let weekCursor = 1;
  return (
    <div className="space-y-6">
      <Panel className="flex flex-wrap items-center gap-6 p-5">
        <div className="tabular text-3xl font-semibold">{pct}%</div>
        <div className="min-w-48 flex-1">
          <div className="text-sm font-medium">{done.size} of {total} goals complete</div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-sunken"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${pct}%` }} /></div>
        </div>
        <div className="text-sm text-muted">About {roadmap.reduce((n, p) => n + p.weeks, 0)} weeks at ~10 hrs/week</div>
      </Panel>
      <ol className="relative space-y-6 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-line">
        {roadmap.map((p, pi) => {
          const from = weekCursor;
          weekCursor += p.weeks;
          const phaseDone = p.goals.every((_, gi) => done.has(`${pi}:${gi}`));
          return (
            <li key={pi} className="relative pl-12">
              <span className={cn("absolute top-1 left-0 grid size-8 place-items-center rounded-full border text-sm font-semibold tabular", phaseDone ? "border-good bg-good text-white" : "border-line bg-surface")}>
                {phaseDone ? <Check className="size-4" /> : pi + 1}
              </span>
              <Panel>
                <div className="border-b border-line px-5 py-4">
                  <div className="text-xs text-muted tabular">Weeks {from}–{weekCursor - 1}</div>
                  <h3 className="mt-0.5 text-lg font-semibold">{p.title}</h3>
                </div>
                <div className="grid gap-6 p-5 md:grid-cols-[1.2fr_1fr]">
                  <ul className="space-y-1">
                    {p.goals.map((g, gi) => {
                      const checked = done.has(`${pi}:${gi}`);
                      return (
                        <li key={gi}>
                          <label className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 hover:bg-sunken">
                            <input type="checkbox" checked={checked} onChange={() => toggle(pi, gi)} className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" />
                            <span className={cn("text-sm", checked && "text-muted line-through")}>{g}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="space-y-4">
                    <div className="rounded-lg bg-sunken p-4">
                      <div className="flex items-center gap-2 text-xs font-medium text-muted"><Target className="size-3.5" /> Proof project</div>
                      <p className="mt-1.5 text-sm">{p.project}</p>
                    </div>
                    {p.resources.length > 0 && (
                      <ul className="space-y-1.5 text-sm">
                        {p.resources.map((r, ri) => {
                          const Icon = KIND_ICON[r.kind];
                          return <li key={ri} className="flex items-center gap-2 text-muted"><Icon className="size-4 shrink-0" aria-hidden /> <span className="text-ink">{r.title}</span></li>;
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              </Panel>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
