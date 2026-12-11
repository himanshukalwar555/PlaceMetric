import Link from "next/link";
import { ArrowUpRight, Briefcase, ClipboardCheck, FileText, MessagesSquare, Radar, Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/app/logo";
import { getSession } from "@/lib/auth/session";

const FEATURES = [
  { icon: FileText, title: "Resume Analyzer", body: "An ATS score, section-by-section feedback, and rewrites of your weakest bullets." },
  { icon: Radar, title: "Skill Analysis", body: "See which skills a target role screens for, and which ones your resume doesn't show yet." },
  { icon: Route, title: "Learning Path", body: "A week-by-week plan with a portfolio project for each phase. Tick goals off as you go." },
  { icon: MessagesSquare, title: "Mock Interview", body: "Behavioural, technical or system design practice, with coaching after every answer." },
  { icon: Briefcase, title: "Job Recommendations", body: "Openings ranked by how well your resume fits, with the skills you still need for each." },
  { icon: ClipboardCheck, title: "Assessments", body: "Timed skill tests. Score 70% or more and you earn a certificate you can share." },
];

export default async function Landing() {
  const session = await getSession();
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          {session ? (
            <Button asChild><Link href="/dashboard">Open dashboard</Link></Button>
          ) : (
            <>
              <Button asChild variant="ghost"><Link href="/login">Sign in</Link></Button>
              <Button asChild><Link href="/register">Create account</Link></Button>
            </>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pt-10 pb-20 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
          <div>
            <h1 className="text-[clamp(2.4rem,5vw,3.9rem)] leading-[1.04] font-semibold">
              Know what a recruiter will think of your resume before they read it.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-muted">
              PlaceMetric reads your resume the way screeners and ATS software do, shows you the gaps for the role you want, and gets you ready for placement season.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg"><Link href="/register">Analyse my resume</Link></Button>
              <Button asChild size="lg" variant="secondary"><Link href="/login">I have an account</Link></Button>
            </div>
            <p className="mt-4 text-sm text-muted">Free to try. Upload a PDF and see your score in under a minute.</p>
          </div>

          {/* Product moment: a weak bullet gets marked, annotated and rewritten. */}
          <figure aria-label="Example of a resume bullet being reviewed" className="relative">
            <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-6 shadow-[0_1px_0_var(--line),0_24px_48px_-24px_rgba(22,38,58,.25)] sm:p-8">
              <div className="flex items-baseline justify-between border-b border-line pb-3">
                <div>
                  <div className="font-semibold">Aarav Mehta</div>
                  <div className="text-sm text-muted">B.Tech Computer Science, 2026</div>
                </div>
                <div className="text-right">
                  <div className="tabular text-3xl font-semibold leading-none text-fair">54</div>
                  <div className="text-xs text-muted">ATS score</div>
                </div>
              </div>
              <div className="mt-4 text-sm font-semibold">Experience</div>
              <div className="mt-1 text-sm text-muted">Software Intern, Finlytics · Summer 2025</div>
              <ul className="mt-3 space-y-2.5 text-[15px] leading-relaxed">
                <li className="flex gap-2"><span className="text-muted">•</span><span><span className="marked sweep">Responsible for working on the payments dashboard</span> using React.</span></li>
                <li className="flex gap-2 text-muted"><span>•</span><span>Wrote unit tests for API endpoints in Node.js.</span></li>
              </ul>
              <div className="mt-5 rounded-lg border border-brand/25 bg-brand/6 p-4">
                <div className="text-xs font-medium text-brand">Suggested rewrite</div>
                <p className="mt-1.5 text-[15px] leading-relaxed">
                  Rebuilt the payments dashboard in React, cutting load time from 4.1s to 1.3s for 12,000 merchants.
                </p>
                <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                  <span className="tabular rounded bg-good/12 px-1.5 py-0.5 font-medium text-good">+27</span>
                  Leads with a verb and shows a measurable result
                </div>
              </div>
            </div>
            <figcaption className="absolute -top-3 -right-2 rotate-2 rounded-md bg-highlight px-3 py-1.5 text-sm font-medium text-[#16263a] shadow-sm sm:-right-6">
              No result. What changed?
            </figcaption>
          </figure>
        </section>

        <section className="border-t border-line bg-surface/60">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="max-w-xl text-2xl font-semibold">One place for every step of placement prep</h2>
            <div className="mt-10 grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <div key={title} className="flex gap-4">
                  <Icon className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
                  <div>
                    <h3 className="font-semibold">{title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-6 py-16">
          <div>
            <h2 className="text-2xl font-semibold">Placement season starts with your resume.</h2>
            <p className="mt-2 text-muted">Create an account, upload a PDF, and get your first report.</p>
          </div>
          <Button asChild size="lg"><Link href="/register">Create free account <ArrowUpRight /></Link></Button>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 px-6 py-8 text-sm text-muted">
          <span>© {new Date().getFullYear()} PlaceMetric</span>
          <span>Salary figures are indicative ranges, not offers.</span>
        </div>
      </footer>
    </div>
  );
}
