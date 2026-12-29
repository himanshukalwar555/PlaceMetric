"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Panel, PanelHeader, ScoreDial, Textarea } from "@/components/ui/primitives";
import type { SavedJobMatch } from "@/lib/ai/schemas";
import { api } from "@/lib/client";
import type { Source } from "@/lib/knowledge/context";
import { NeedResume } from "./need-resume";
import { SourceLink } from "./sources";
import { toastError } from "./toast-error";

const VERDICT = { strong_match: "Strong match", good_match: "Good match", stretch: "Stretch role", poor_match: "Weak match" };

/** Without a resume there is nothing to compare, but the last match is still shown. */
export function JobMatchTool({ latest, latestSources, hasResume }: { latest: SavedJobMatch | null; latestSources: Record<string, Source>; hasResume: boolean }) {
  const router = useRouter();
  const [jd, setJd] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(latest);
  const [sources, setSources] = useState(latestSources);
  const cited = result?.resources?.filter((r) => sources[r.resource]) ?? [];

  return (
    <div className="space-y-6">
      {!hasResume ? <NeedResume what="Job matching" /> : <Panel>
        <PanelHeader title="Check your fit for a specific job" description="Paste a job description to see your match score and how to tailor your resume." />
        <form
          className="p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setLoading(true);
            try {
              const r = await api<{ match: { result: SavedJobMatch }; sources: Record<string, Source> }>("/api/jobs/match", { method: "POST", json: { jobDescription: jd } });
              setResult(r.match.result);
              setSources(r.sources);
              setJd("");
              router.refresh();
            } catch (err) {
              toastError(err, "Match failed");
            } finally {
              setLoading(false);
            }
          }}
        >
          <Textarea aria-label="Job description" value={jd} onChange={(e) => setJd(e.target.value)} className="min-h-40" placeholder="Paste the full job description…" />
          <div className="mt-3 flex justify-end"><Button type="submit" loading={loading} disabled={jd.trim().length < 80}>{loading ? "Comparing…" : "Check my fit"}</Button></div>
        </form>
      </Panel>}
      {result && (
        <Panel>
          <div className="grid gap-6 border-b border-line p-6 md:grid-cols-[auto_1fr] md:items-center">
            <ScoreDial value={result.matchScore} label="Match" size={116} />
            <div>
              <Badge tone={result.matchScore >= 60 ? "good" : result.matchScore >= 40 ? "fair" : "bad"}>{VERDICT[result.verdict]}</Badge>
              <h3 className="mt-2 text-lg font-semibold">{result.jobTitle}{result.company ? ` · ${result.company}` : ""}</h3>
              <p className="mt-1 text-muted">{result.summary}</p>
            </div>
          </div>
          <div className="grid gap-6 p-6">
            <div>
              <h4 className="text-sm font-medium">Keywords you match</h4>
              <div className="mt-2 flex flex-wrap gap-1.5">{result.matchedKeywords.map((k) => <Badge key={k} tone="good">{k}</Badge>)}{!result.matchedKeywords.length && <span className="text-sm text-muted">None detected</span>}</div>
              <h4 className="mt-5 text-sm font-medium">Missing from your resume</h4>
              <div className="mt-2 flex flex-wrap gap-1.5">{result.missingKeywords.map((k) => <Badge key={k} tone="bad">{k}</Badge>)}{!result.missingKeywords.length && <span className="text-sm text-muted">Nothing missing</span>}</div>
            </div>
            <div>
              <h4 className="text-sm font-medium">Tailor your resume</h4>
              <ul className="mt-2 space-y-2 text-sm">{result.tailoringTips.map((t) => <li key={t} className="flex gap-2"><span className="text-brand">→</span>{t}</li>)}</ul>
            </div>
          </div>
          {cited.length > 0 && (
            <div className="border-t border-line p-6">
              <h4 className="text-sm font-medium">Learn what is missing</h4>
              <ul className="mt-3 grid gap-4 md:grid-cols-2">
                {cited.map((r) => <li key={r.resource}><SourceLink source={sources[r.resource]!}><p className="mt-1 text-muted">{r.why}</p></SourceLink></li>)}
              </ul>
            </div>
          )}
          <div className="border-t border-line p-6">
            <h4 className="text-sm font-medium">Cover letter opening</h4>
            <p className="mt-2 rounded-lg bg-sunken p-4 text-[15px] leading-relaxed">{result.coverLetterOpener}</p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => navigator.clipboard.writeText(result.coverLetterOpener).then(() => toast.success("Copied"))}>Copy opening</Button>
          </div>
        </Panel>
      )}
    </div>
  );
}
