"use client";
import { Bookmark, BookmarkCheck, Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Field, Input, Panel, PanelHeader, Select } from "@/components/ui/primitives";
import type { ProjectIdea } from "@/lib/ai/schemas";
import { api } from "@/lib/client";

type Row = { id: string; idea: ProjectIdea; saved: boolean };

export function IdeaCard({ row, onToggle }: { row: Row; onToggle: (r: Row) => void }) {
  const i = row.idea;
  return (
    <Panel className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[17px] font-semibold">{i.title}</h3>
        <button onClick={() => onToggle(row)} aria-pressed={row.saved} aria-label={row.saved ? "Unsave idea" : "Save idea"} className="rounded p-1 text-muted hover:text-ink">
          {row.saved ? <BookmarkCheck className="size-5 text-brand" /> : <Bookmark className="size-5" />}
        </button>
      </div>
      <p className="mt-1 text-sm text-muted">{i.pitch}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <Badge tone="outline" className="capitalize">{i.difficulty}</Badge>
        <span className="flex items-center gap-1 text-muted"><Clock className="size-3.5" />{i.weeks} weeks</span>
      </div>
      <ul className="mt-4 space-y-1 text-sm">{i.features.map((f) => <li key={f} className="flex gap-2"><span className="text-muted">–</span>{f}</li>)}</ul>
      <div className="mt-4 flex flex-wrap gap-1.5">{i.stack.map((s) => <Badge key={s}>{s}</Badge>)}</div>
      <div className="mt-auto pt-4">
        <div className="rounded-lg bg-sunken p-3 text-sm"><div className="mb-1 text-xs font-medium text-muted">On your resume</div>{i.resumeBullet}</div>
      </div>
    </Panel>
  );
}

export function IdeasLab({ saved: initialSaved }: { saved: Row[] }) {
  const router = useRouter();
  const [ideas, setIdeas] = useState<Row[]>([]);
  const [saved, setSaved] = useState(initialSaved);
  const [interest, setInterest] = useState("");
  const [difficulty, setDifficulty] = useState<ProjectIdea["difficulty"]>("intermediate");
  const [loading, setLoading] = useState(false);

  async function toggle(r: Row) {
    const next = { ...r, saved: !r.saved };
    setIdeas((all) => all.map((x) => (x.id === r.id ? next : x)));
    setSaved((all) => (next.saved ? [next, ...all] : all.filter((x) => x.id !== r.id)));
    try {
      await api(`/api/ideas/${r.id}`, { method: "PATCH", json: { saved: next.saved } });
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update");
    }
  }

  return (
    <div className="space-y-8">
      <Panel>
        <PanelHeader title="Generate project ideas" description="Ideas are tailored to the skills on your resume, plus one stretch skill." />
        <form
          className="grid gap-4 p-5 sm:grid-cols-[1fr_200px_auto] sm:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            setLoading(true);
            try {
              const r = await api<{ ideas: Row[] }>("/api/ideas", { method: "POST", json: { interest, difficulty } });
              setIdeas(r.ideas);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Couldn't generate ideas");
            } finally {
              setLoading(false);
            }
          }}
        >
          <Field label="Interested in" htmlFor="interest" hint="Optional — a domain, problem or technology"><Input id="interest" value={interest} onChange={(e) => setInterest(e.target.value)} placeholder="e.g. agriculture, fintech, LLMs" /></Field>
          <Field label="Difficulty" htmlFor="difficulty"><Select id="difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value as ProjectIdea["difficulty"])}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></Select></Field>
          <Button type="submit" loading={loading}>{loading ? "Thinking…" : "Generate ideas"}</Button>
        </form>
      </Panel>
      {ideas.length > 0 && <div className="grid gap-4 lg:grid-cols-3">{ideas.map((r) => <IdeaCard key={r.id} row={r} onToggle={toggle} />)}</div>}
      <section>
        <h2 className="mb-3 font-semibold">Saved ideas</h2>
        {saved.length ? <div className="grid gap-4 lg:grid-cols-3">{saved.map((r) => <IdeaCard key={r.id} row={r} onToggle={toggle} />)}</div> : <Panel className="p-6 text-sm text-muted">Save ideas you like and they&apos;ll stay here.</Panel>}
      </section>
    </div>
  );
}
