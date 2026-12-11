"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { api, ClientApiError } from "@/lib/client";

export function CertificateForm() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  return (
    <form
      className="grid gap-4 p-5 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        setLoading(true);
        setFields({});
        try {
          await api("/api/certificates", { method: "POST", json: Object.fromEntries(new FormData(form)) });
          toast.success("Certificate added");
          form.reset();
          router.refresh();
        } catch (err) {
          if (err instanceof ClientApiError) setFields(err.fields ?? {});
          toast.error(err instanceof Error ? err.message : "Couldn't add certificate");
        } finally {
          setLoading(false);
        }
      }}
    >
      <Field label="Certificate name" htmlFor="title" error={fields.title?.[0]}><Input id="title" name="title" placeholder="AWS Cloud Practitioner" required /></Field>
      <Field label="Issued by" htmlFor="issuer" error={fields.issuer?.[0]}><Input id="issuer" name="issuer" placeholder="Amazon Web Services" required /></Field>
      <Field label="Date issued" htmlFor="issuedAt" error={fields.issuedAt?.[0]}><Input id="issuedAt" name="issuedAt" type="date" required /></Field>
      <Field label="Credential URL" htmlFor="credentialUrl" hint="Optional" error={fields.credentialUrl?.[0]}><Input id="credentialUrl" name="credentialUrl" type="url" placeholder="https://" /></Field>
      <div className="sm:col-span-2 flex justify-end"><Button type="submit" loading={loading}>Add certificate</Button></div>
    </form>
  );
}

export function DeleteCertificate({ id }: { id: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>Remove</Button>;
  return (
    <span className="flex gap-1">
      <Button size="sm" variant="danger" onClick={async () => { try { await api(`/api/certificates/${id}`, { method: "DELETE" }); toast.success("Certificate removed"); router.refresh(); } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't remove"); } }}>Remove</Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Keep</Button>
    </span>
  );
}
