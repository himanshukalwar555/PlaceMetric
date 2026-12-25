import { Badge, Panel, PanelHeader, PageHeader } from "@/components/ui/primitives";
import { Assessment } from "@/features/assessment";
import { requireUser } from "@/lib/auth/session";
import { assessmentHistory } from "@/lib/data";
import { ASSESSMENT_SKILLS } from "@/lib/analysis/market";
import { formatDate } from "@/lib/utils";
import { configuredChain } from "@/lib/ai/service";
import { SKILLS } from "@/lib/analysis/taxonomy";

export const metadata = { title: "Assessments" };

export default async function AssessmentsPage() {
  const user = await requireUser();
  const history = await assessmentHistory(user.id);
  const skills = configuredChain === "offline" ? ASSESSMENT_SKILLS : SKILLS.map((s) => s.name);
  return (
    <>
      <PageHeader title="Assessments" description="Test yourself on the skills recruiters screen for. Passing scores earn a certificate." />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Assessment skills={skills} />
        <Panel className="h-fit">
          <PanelHeader title="Your attempts" />
          {history.length ? (
            <ul className="divide-y divide-line text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between px-5 py-2.5">
                  <div><div className="font-medium">{h.skill}</div><div className="text-xs text-muted capitalize">{h.level} · {formatDate(h.createdAt)}</div></div>
                  {h.score != null ? <Badge tone={h.score >= 70 ? "good" : "bad"} className="tabular">{h.score}%</Badge> : <Badge tone="outline">Unfinished</Badge>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-sm text-muted">No attempts yet.</p>
          )}
        </Panel>
      </div>
    </>
  );
}
