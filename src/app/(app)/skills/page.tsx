import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge, Panel, PanelHeader, PageHeader, ScoreDial } from "@/components/ui/primitives";
import { NeedResume } from "@/features/need-resume";
import { SkillForm } from "@/features/skill-form";
import { SkillRadar } from "@/features/skill-radar";
import { ROLES } from "@/lib/analysis/taxonomy";
import { requireUser } from "@/lib/auth/session";
import { latestResume, latestSkillGap } from "@/lib/data";
import { getProfile } from "@/lib/profile";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Skill Analysis" };
const IMPORTANCE = { critical: { tone: "bad", label: "Critical" }, important: { tone: "fair", label: "Important" }, nice_to_have: { tone: "outline", label: "Nice to have" } } as const;

export default async function SkillsPage() {
  const user = await requireUser();
  const [resume, report, profile] = await Promise.all([latestResume(user.id), latestSkillGap(user.id), getProfile(user.id)]);
  if (!resume && !report) return (<><PageHeader title="Skill Analysis" /><NeedResume what="Skill analysis" /></>);
  const g = report?.result;
  return (
    <>
      <PageHeader title="Skill Analysis" description="Compare the skills on your resume with what employers expect for a role." />
      {!resume && <div className="mb-6"><NeedResume what="A new skill analysis" /></div>}
      {resume && <Panel className="mb-6">
        <PanelHeader title="Which role are you aiming for?" description={report ? `Last analysed: ${report.targetRole}, ${formatDate(report.createdAt)}` : undefined} />
        <SkillForm roles={ROLES.map((r) => r.title)} defaultRole={report?.targetRole ?? profile?.targetRoles[0] ?? ""} />
      </Panel>}
      {g && (
        <div className="space-y-6">
          <Panel className="grid gap-6 p-6 md:grid-cols-[auto_1fr] md:items-center">
            <ScoreDial value={g.readiness} label="Ready" />
            <div>
              <h2 className="text-xl font-semibold">Readiness for {g.targetRole}</h2>
              <p className="mt-2 max-w-2xl leading-relaxed text-muted">{g.summary}</p>
              <Button asChild variant="secondary" className="mt-4"><Link href="/learning">Open your learning path</Link></Button>
            </div>
          </Panel>
          <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
            <Panel>
              <PanelHeader title="Competency map" description="Your coverage against what the role expects." />
              <div className="p-3"><SkillRadar data={g.radar} /></div>
            </Panel>
            <Panel>
              <PanelHeader title="Skills to add" description={`${g.missingSkills.length} gaps, most important first`} />
              <ul className="max-h-[22rem] divide-y divide-line overflow-y-auto">
                {g.missingSkills.map((m) => (
                  <li key={m.name} className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{m.name}</span>
                      <Badge tone={IMPORTANCE[m.importance].tone}>{IMPORTANCE[m.importance].label}</Badge>
                    </div>
                    <p className="mt-0.5 text-sm text-muted">{m.reason}</p>
                  </li>
                ))}
                {!g.missingSkills.length && <li className="px-5 py-6 text-sm text-muted">You cover every skill we track for this role.</li>}
              </ul>
            </Panel>
          </div>
          <Panel>
            <PanelHeader title="Skills you already have" />
            <div className="flex flex-wrap gap-2 p-5">
              {g.matchedSkills.map((m) => (
                <Badge key={m.name} tone={m.strength === "strong" ? "good" : m.strength === "working" ? "brand" : "neutral"}>
                  {m.name} <span className="opacity-70">· {m.strength}</span>
                </Badge>
              ))}
              {!g.matchedSkills.length && <p className="text-sm text-muted">None of this role&apos;s core skills appear on your resume yet.</p>}
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
