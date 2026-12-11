import Link from "next/link";
import { Award, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Panel, PanelHeader, PageHeader } from "@/components/ui/primitives";
import { CertificateForm, DeleteCertificate } from "@/features/certificate-form";
import { requireUser } from "@/lib/auth/session";
import { certificatesFor } from "@/lib/data";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Certificates" };

export default async function CertificatesPage() {
  const user = await requireUser();
  const certs = await certificatesFor(user.id);
  return (
    <>
      <PageHeader title="Certificates" description="Certificates you've earned from PlaceMetric assessments, plus any you've added from elsewhere." />
      <Panel className="mb-6">
        {certs.length ? (
          <ul className="divide-y divide-line">
            {certs.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <Award className="size-5 shrink-0 text-brand" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{c.title}</div>
                  <div className="text-sm text-muted">{c.issuer} · {formatDate(c.issuedAt)}</div>
                </div>
                {c.source === "assessment" ? <Badge tone="brand" className="tabular">Scored {c.score}%</Badge> : <Badge tone="outline">Added by you</Badge>}
                {c.source === "assessment" ? (
                  <Button asChild size="sm" variant="secondary"><Link href={`/certificates/${c.id}`}>View</Link></Button>
                ) : (
                  <>
                    {c.credentialUrl && <Button asChild size="sm" variant="secondary"><a href={c.credentialUrl} target="_blank" rel="noopener noreferrer">Credential <ExternalLink /></a></Button>}
                    <DeleteCertificate id={c.id} />
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Award />} title="No certificates yet" body="Pass an assessment with 70% or more to earn one, or add certificates from courses you've completed." action={<Button asChild><Link href="/assessments">Take an assessment</Link></Button>} />
        )}
      </Panel>
      <Panel>
        <PanelHeader title="Add a certificate from elsewhere" description="Coursera, NPTEL, AWS, Google and so on." />
        <CertificateForm />
      </Panel>
    </>
  );
}
