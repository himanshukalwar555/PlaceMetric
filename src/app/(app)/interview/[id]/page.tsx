import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/primitives";
import { InterviewChat } from "@/features/interview-chat";
import { requireUser } from "@/lib/auth/session";
import { answerNotes, ownedSession } from "@/lib/interview";

export const metadata = { title: "Interview session" };
const LABEL = { behavioral: "Behavioural", technical: "Technical", system_design: "System design" };

export default async function Session({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const s = await ownedSession(user.id, id).catch(() => null);
  if (!s) notFound();
  return (
    <>
      <PageHeader title={`${LABEL[s.mode]} interview`} description={`Practising for: ${s.role}`} />
      <InterviewChat id={s.id} initial={s.messages} feedback={s.feedback ?? null} notes={s.feedback ? await answerNotes(s) : []} />
    </>
  );
}
