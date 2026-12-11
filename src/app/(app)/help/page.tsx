import { Panel, PanelHeader, PageHeader } from "@/components/ui/primitives";
import { SupportForm } from "@/features/support-form";

export const metadata = { title: "Help & Support" };

const FAQ = [
  { q: "How is my resume score calculated?", a: "We measure structure, keyword coverage, quantified impact, clarity and contact details, then an AI reviewer checks the result against how recruiters screen. The score is a guide to what to fix first, not a prediction of any one employer's decision." },
  { q: "Which file types can I upload?", a: "Text-based PDFs and .txt files up to 5 MB. Scanned images can't be read; export your resume from Word or Google Docs as a PDF instead." },
  { q: "Who can see my resume?", a: "Only you. Resumes and reports are tied to your account and used only to generate your results. Deleting your account in Settings removes everything." },
  { q: "Why does it say I'm not eligible for a drive?", a: "Drives set minimum CGPA, branches and graduation years. Check that your profile in Settings is complete and correct; eligibility updates immediately." },
  { q: "How do I earn a certificate?", a: "Pass any assessment with 70% or more. Certificates appear on the Certificates page and can be printed or saved as PDF." },
  { q: "Are the salary figures real offers?", a: "No. They're indicative CTC ranges for India to help you compare paths. Actual offers depend on the company, location and your interviews." },
];

export default function HelpPage() {
  return (
    <>
      <PageHeader title="Help & Support" description="Answers to common questions, or send us a message." />
      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Panel>
          <PanelHeader title="Frequently asked questions" />
          <div className="divide-y divide-line">
            {FAQ.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="cursor-pointer list-none font-medium marker:hidden">
                  <span className="flex items-center justify-between gap-4">{f.q}<span className="text-muted transition-transform group-open:rotate-45" aria-hidden>+</span></span>
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </Panel>
        <Panel className="h-fit"><PanelHeader title="Contact support" /><SupportForm /></Panel>
      </div>
    </>
  );
}
