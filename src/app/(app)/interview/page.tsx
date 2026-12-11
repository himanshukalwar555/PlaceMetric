import Link from "next/link";
import { Badge, Panel, PanelHeader, PageHeader } from "@/components/ui/primitives";
import { InterviewStart } from "@/features/interview-start";
import { requireUser } from "@/lib/auth/session";
import { interviewList } from "@/lib/data";
import { getProfile } from "@/lib/profile";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Mock Interview" };
const LABEL = { behavioral: "Behavioural", technical: "Technical", system_design: "System design" };

export default async function InterviewPage() {
  const user = await requireUser();
  const [sessions, profile] = await Promise.all([interviewList(user.id, 10), getProfile(user.id)]);
  return (
    <>
      <PageHeader title="Mock Interview" description="Practise with an AI interviewer. You'll get coaching after each answer and a score at the end." />
      <Panel className="mb-6"><PanelHeader title="Start a practice interview" /><InterviewStart defaultRole={profile?.targetRoles[0] ?? ""} /></Panel>
      <Panel>
        <PanelHeader title="Past sessions" />
        {sessions.length ? (
          <ul className="divide-y divide-line">
            {sessions.map((s) => (
              <li key={s.id}>
                <Link href={`/interview/${s.id}`} className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-sunken">
                  <div>
                    <div className="font-medium">{s.role}</div>
                    <div className="text-sm text-muted">{LABEL[s.mode]} · {formatDate(s.createdAt)}</div>
                  </div>
                  {s.score != null ? <Badge tone={s.score >= 75 ? "good" : s.score >= 50 ? "fair" : "bad"} className="tabular">{s.score}</Badge> : <Badge tone="outline">In progress</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-6 text-sm text-muted">Your completed interviews and scores will appear here.</p>
        )}
      </Panel>
    </>
  );
}
