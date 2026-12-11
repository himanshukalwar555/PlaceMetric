import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Logo } from "@/components/app/logo";
import { PrintButton } from "@/features/print-button";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Certificate" };

export default async function CertificateView({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const [c] = await db.select().from(schema.certificates).where(and(eq(schema.certificates.id, id), eq(schema.certificates.userId, user.id))).limit(1);
  if (!c || c.source !== "assessment") notFound();
  return (
    <div>
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="mx-auto aspect-[1.414] max-w-3xl rounded-sm border-[10px] border-double border-rail/80 bg-white p-[6%] text-[#16263a] shadow-sm">
        <div className="flex h-full flex-col">
          <Logo />
          <div className="my-auto">
            <p className="text-sm text-[#586577]">Certificate of skill</p>
            <h1 className="mt-2 text-[clamp(1.6rem,4vw,2.6rem)] leading-tight font-semibold">{user.name}</h1>
            <p className="mt-4 max-w-lg text-[#586577]">has passed the PlaceMetric assessment in</p>
            <p className="mt-1 text-xl font-semibold"><span className="marked">{c.title}</span></p>
            <p className="mt-4 text-[#586577]">with a score of <span className="tabular font-semibold text-[#16263a]">{c.score}%</span>.</p>
          </div>
          <div className="flex items-end justify-between text-xs text-[#586577]">
            <div><div className="font-medium text-[#16263a]">{formatDate(c.issuedAt)}</div>Date issued</div>
            <div className="text-right"><div className="tabular font-mono text-[#16263a]">{c.id.slice(0, 8).toUpperCase()}</div>Certificate ID</div>
          </div>
        </div>
      </article>
    </div>
  );
}
