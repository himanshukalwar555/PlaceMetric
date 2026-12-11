import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import { Badge, Panel, PageHeader } from "@/components/ui/primitives";
import { DriveButton } from "@/features/drive-actions";
import { requireUser } from "@/lib/auth/session";
import { drivesFor } from "@/lib/data";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Placement Drives" };

function daysLeft(d: Date) {
  const n = Math.ceil((+d - Date.now()) / 86_400_000);
  return n <= 0 ? "closes today" : n === 1 ? "1 day left" : `${n} days left`;
}

export default async function DrivesPage() {
  const user = await requireUser();
  const drives = await drivesFor(user);
  const upcoming = drives.filter((d) => !d.past);
  const past = drives.filter((d) => d.past);
  const profileIncomplete = user.cgpa == null || !user.branch || !user.graduationYear;
  return (
    <>
      <PageHeader title="Placement Drives" description="Campus drives open to your batch. We check eligibility against your profile before you register." />
      {profileIncomplete && (
        <p className="mb-5 rounded-md border border-fair/30 bg-fair/8 px-4 py-3 text-sm">
          Add your CGPA, branch and graduation year in <Link href="/settings" className="font-medium text-brand underline">Settings</Link> to see which drives you can register for.
        </p>
      )}
      <ul className="space-y-3">
        {upcoming.map(({ drive: d, registered, closed, eligibility }) => (
          <li key={d.id}>
            <Panel className="p-5">
              <div className="flex flex-wrap items-start gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[17px] font-semibold">{d.company}</h3>
                    {registered ? <Badge tone="brand">Registered</Badge> : closed ? <Badge tone="outline">Registration closed</Badge> : eligibility.eligible ? <Badge tone="good">Eligible</Badge> : <Badge tone="bad">Not eligible</Badge>}
                  </div>
                  <div className="mt-0.5 text-sm">{d.role} · <span className="font-medium">₹{d.ctcLpa} LPA</span></div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                    <span className="flex items-center gap-1"><CalendarDays className="size-3.5" /> Drive on {formatDate(d.driveDate)}</span>
                    <span className="flex items-center gap-1"><MapPin className="size-3.5" /> {d.location}</span>
                    <span>Min CGPA {d.minCgpa}</span>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <DriveButton id={d.id} registered={registered} disabled={closed || !eligibility.eligible} />
                  {!closed && !registered && <span className="text-xs text-muted">{daysLeft(d.registrationDeadline)}</span>}
                </div>
              </div>
              <p className="mt-3 text-sm">{d.description}</p>
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                <div><span className="text-muted">Rounds: </span>{d.rounds.join(" → ")}</div>
                <div><span className="text-muted">Prepare: </span>{d.skills.join(", ")}</div>
              </div>
              {!eligibility.eligible && !closed && <p className="mt-3 text-sm text-bad">{eligibility.reasons.join(". ")}</p>}
            </Panel>
          </li>
        ))}
        {!upcoming.length && <Panel className="p-6 text-sm text-muted">No upcoming drives right now. New drives appear here as your placement cell adds them.</Panel>}
      </ul>
      {past.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-semibold">Past drives</h2>
          <Panel>
            <ul className="divide-y divide-line text-sm">
              {past.map(({ drive: d, registered }) => (
                <li key={d.id} className="flex justify-between px-5 py-3"><span>{d.company} — {d.role}</span><span className="text-muted">{formatDate(d.driveDate)}{registered ? " · attended" : ""}</span></li>
              ))}
            </ul>
          </Panel>
        </section>
      )}
    </>
  );
}
