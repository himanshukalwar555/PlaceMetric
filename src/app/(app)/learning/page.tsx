import Link from "next/link";
import { Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel, PageHeader } from "@/components/ui/primitives";
import { LearningPath } from "@/features/learning-path";
import { requireUser } from "@/lib/auth/session";
import { latestSkillGap, learningProgressFor } from "@/lib/data";
import { sourcesById } from "@/lib/knowledge/context";

export const metadata = { title: "Learning Path" };

export default async function LearningPage() {
  const user = await requireUser();
  const report = await latestSkillGap(user.id);
  if (!report)
    return (
      <>
        <PageHeader title="Learning Path" />
        <Panel>
          <EmptyState icon={<Route />} title="Pick a target role first" body="Your learning path is built from your skill analysis. Run one for the role you want, and your plan appears here." action={<Button asChild><Link href="/skills">Run skill analysis</Link></Button>} />
        </Panel>
      </>
    );
  const { roadmap } = report.result;
  const cited = roadmap.flatMap((p) => p.resources.filter((r) => typeof r === "string"));
  const [progress, sources] = await Promise.all([learningProgressFor(report.id), sourcesById(cited)]);
  return (
    <>
      <PageHeader title={`Learning Path: ${report.targetRole}`} description="Work through each phase in order. Every phase ends with a project you can put on your resume." action={<Button asChild variant="secondary"><Link href="/skills">Change role</Link></Button>} />
      <LearningPath reportId={report.id} roadmap={roadmap} sources={sources} done={progress.map((p) => `${p.phase}:${p.goal}`)} />
    </>
  );
}
