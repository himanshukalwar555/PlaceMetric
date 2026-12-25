import Link from "next/link";
import { Badge, Panel, PanelHeader, PageHeader } from "@/components/ui/primitives";
import { Assessment } from "@/features/assessment";
import { requireUser } from "@/lib/auth/session";
import { assessmentHistory } from "@/lib/data";
import { assessmentSubjects, questionSource, testLevel } from "@/lib/analysis/market";
import { formatDate } from "@/lib/utils";
import { activeChain } from "@/lib/ai/service";

export const metadata = { title: "Assessments" };

export default async function AssessmentsPage() {
  const user = await requireUser();
  const [history, chain] = await Promise.all([assessmentHistory(user.id), activeChain()]);
  return (
    <>
      <PageHeader title="Assessments" description="Test yourself on the skills recruiters screen for. Passing scores earn a certificate." />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Assessment subjects={assessmentSubjects(chain !== "offline")} />
        <Panel className="h-fit">
          <PanelHeader title="Your attempts" />
          {history.length ? (
            <ul className="divide-y divide-line text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                  <div><div className="font-medium">{questionSource(h) === "general" ? "General questions" : h.skill}</div><div className="text-xs text-muted">{testLevel(h) ?? "Mixed level"} · {formatDate(h.createdAt)}</div>{h.certificateId && <Link href={`/certificates/${h.certificateId}`} className="text-xs font-medium text-brand hover:underline">View certificate</Link>}</div>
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
