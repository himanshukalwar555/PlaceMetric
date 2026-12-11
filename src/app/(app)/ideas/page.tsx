import { PageHeader } from "@/components/ui/primitives";
import { IdeasLab } from "@/features/ideas";
import { requireUser } from "@/lib/auth/session";
import { savedIdeas } from "@/lib/data";

export const metadata = { title: "Ideas Lab" };

export default async function IdeasPage() {
  const user = await requireUser();
  const saved = await savedIdeas(user.id);
  return (
    <>
      <PageHeader title="Ideas Lab" description="Portfolio project ideas that prove the skills recruiters look for — each with a ready-made resume bullet." />
      <IdeasLab saved={saved.map((s) => ({ id: s.id, idea: s.idea, saved: s.saved }))} />
    </>
  );
}
