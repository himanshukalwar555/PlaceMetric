"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Panel, PanelHeader, Select } from "@/components/ui/primitives";
import { authClient, authErrorMessage } from "@/lib/auth/auth-client";
import { api, ClientApiError } from "@/lib/client";

type Profile = { name: string; email: string; targetRole: string | null; experience: string; college: string | null; graduationYear: number | null };

function useForm(url: string, method: string, success: string, after?: () => void) {
  const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setLoading(true);
    setFields({});
    try {
      await api(url, { method, json: Object.fromEntries(new FormData(form)) });
      toast.success(success);
      after?.();
    } catch (err) {
      if (err instanceof ClientApiError) setFields(err.fields ?? {});
      toast.error(err instanceof Error ? err.message : "Couldn't save");
    } finally {
      setLoading(false);
    }
  }
  return { loading, fields, onSubmit };
}

function usePasswordForm() {
  const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const { currentPassword = "", newPassword = "" } = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const invalid: Record<string, string> = {};
    if (!currentPassword) invalid.currentPassword = "Enter your current password";
    if (newPassword.length < 8) invalid.newPassword = "Use at least 8 characters";
    setFields(invalid);
    if (Object.keys(invalid).length) return;
    setLoading(true);
    const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
    setLoading(false);
    if (error) {
      if (error.code === "INVALID_PASSWORD") setFields({ currentPassword: authErrorMessage(error) });
      if (error.code === "PASSWORD_REUSED") setFields({ newPassword: authErrorMessage(error) });
      toast.error(authErrorMessage(error));
      return;
    }
    form.reset();
    toast.success("Password changed. Your other devices are signed out.");
  }
  return { loading, fields, onSubmit };
}

export function SettingsForms({ profile, hasPassword }: { profile: Profile; hasPassword: boolean }) {
  const router = useRouter();
  const p = useForm("/api/account/profile", "PATCH", "Profile saved", () => router.refresh());
  const pw = usePasswordForm();
  const [confirmDelete, setConfirmDelete] = useState("");
  const [deleting, setDeleting] = useState(false);
  const year = new Date().getFullYear();

  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader title="Profile" description="Used to personalise your reports, job matches and learning path." />
        <form onSubmit={p.onSubmit} className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Full name" htmlFor="name" error={p.fields.name?.[0]}><Input id="name" name="name" defaultValue={profile.name} required /></Field>
          <Field label="Email" htmlFor="email" hint="Contact support to change your email"><Input id="email" value={profile.email} disabled /></Field>
          <Field label="Target role" htmlFor="targetRole"><Input id="targetRole" name="targetRole" defaultValue={profile.targetRole ?? ""} placeholder="e.g. Backend Engineer" /></Field>
          <Field label="Experience" htmlFor="experience">
            <Select id="experience" name="experience" defaultValue={profile.experience}>
              <option value="student">Student</option><option value="entry">Entry level (0–2 yrs)</option><option value="mid">Mid level (2–5 yrs)</option><option value="senior">Senior (5–10 yrs)</option><option value="lead">Lead (10+ yrs)</option>
            </Select>
          </Field>
          <Field label="College" htmlFor="college"><Input id="college" name="college" defaultValue={profile.college ?? ""} /></Field>
          <Field label="Graduation year" htmlFor="graduationYear" error={p.fields.graduationYear?.[0]}>
            <Select id="graduationYear" name="graduationYear" defaultValue={profile.graduationYear ?? ""}><option value="">Select year</option>{Array.from({ length: 8 }, (_, i) => year - 3 + i).map((y) => <option key={y}>{y}</option>)}</Select>
          </Field>
          <div className="flex justify-end sm:col-span-2"><Button type="submit" loading={p.loading}>Save profile</Button></div>
        </form>
      </Panel>

      {hasPassword ? (
        <Panel>
          <PanelHeader title="Password" />
          <form onSubmit={pw.onSubmit} className="grid gap-4 p-5 sm:grid-cols-2" noValidate>
            <Field label="Current password" htmlFor="currentPassword" error={pw.fields.currentPassword}><Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required /></Field>
            <Field label="New password" htmlFor="newPassword" hint="At least 8 characters" error={pw.fields.newPassword}><Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={8} required /></Field>
            <div className="flex justify-end sm:col-span-2"><Button type="submit" loading={pw.loading} variant="secondary">Change password</Button></div>
          </form>
        </Panel>
      ) : (
        <Panel>
          <PanelHeader title="Password" description="You sign in with Google, so there's no PlaceMetric password. To add one, sign out and use Forgot password with this email." />
        </Panel>
      )}

      <Panel className="border-bad/30">
        <PanelHeader title="Delete account" description="Permanently deletes your account, resumes, reports and certificates. This can't be undone." />
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-end">
          <Field label='Type "delete my account" to confirm' htmlFor="confirmDelete" className="flex-1"><Input id="confirmDelete" value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} /></Field>
          <Button
            variant="danger"
            disabled={confirmDelete !== "delete my account"}
            loading={deleting}
            onClick={async () => {
              setDeleting(true);
              try {
                await api("/api/account/profile", { method: "DELETE" });
                router.push("/");
                router.refresh();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Couldn't delete account");
                setDeleting(false);
              }
            }}
          >
            Delete account
          </Button>
        </div>
      </Panel>
    </div>
  );
}
