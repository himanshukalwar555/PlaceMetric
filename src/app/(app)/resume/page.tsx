import { Panel, PanelHeader, PageHeader } from "@/components/ui/primitives";
import { DeleteResume } from "@/features/resume-delete";
import { ResumeUpload } from "@/features/resume-upload";
import { ResumeReport } from "@/features/resume-report";
import { requireUser } from "@/lib/auth/session";
import { analysisHistory, latestAnalysis, latestResume } from "@/lib/data";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Resume Analyzer" };

export default async function ResumePage() {
  const user = await requireUser();
  const [analysis, resume, history] = await Promise.all([latestAnalysis(user.id), latestResume(user.id), analysisHistory(user.id)]);
  return (
    <>
      <PageHeader title="Resume Analyzer" description="Upload your resume to get an ATS score, section feedback and rewrites for weak bullets." />
      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <Panel>
          <PanelHeader title={resume ? "Upload a new version" : "Upload your resume"} description={resume ? `Current: ${resume.fileName ?? "pasted text"}, ${formatDate(resume.createdAt)}` : undefined} action={resume && <DeleteResume />} />
          <ResumeUpload hasExisting={!!resume} />
        </Panel>
        <Panel>
          <PanelHeader title="Score history" />
          {history.length ? (
            <ul className="divide-y divide-line text-sm">
              {history.map((h, i) => {
                const prev = history[i + 1]?.score;
                const delta = prev != null ? h.score - prev : null;
                return (
                  <li key={h.id} className="flex items-center justify-between px-5 py-2.5">
                    <span className="text-muted">{formatDate(h.createdAt)}</span>
                    <span className="tabular font-semibold">
                      {h.score}
                      {delta != null && delta !== 0 && <span className={delta > 0 ? "ml-1.5 text-good" : "ml-1.5 text-bad"}>{delta > 0 ? `+${delta}` : delta}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-5 py-6 text-sm text-muted">Each analysis is saved here so you can track progress.</p>
          )}
        </Panel>
      </div>
      {analysis && <div className="mt-8"><ResumeReport a={analysis.result} /></div>}
    </>
  );
}
