"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Panel, PanelHeader, submitOnEnter } from "@/components/ui/primitives";
import { DeleteAccount } from "@/features/account-actions";
import { BackgroundFields, GoalsFields, readProfileForm, StatusFields, type FieldErrors } from "@/features/profile-fields";
import { authClient, authErrorMessage } from "@/lib/auth/auth-client";
import { api, ClientApiError } from "@/lib/client";
import type { ProfileFormValues, ProfileOptions } from "@/lib/profile/form";

type Account = { name: string; email: string };

function ProfileForm({ account, profile, options }: { account: Account; profile: ProfileFormValues; options: ProfileOptions }) {
  const router = useRouter();
  const [status, setStatus] = useState(profile.status ?? "student");
  const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<FieldErrors>({});
  const err = (k: string) => fields[k]?.[0];

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setLoading(true);
    setFields({});
    try {
      await api("/api/account/profile", { method: "PATCH", json: readProfileForm(form) });
      toast.success("Profile saved");
      router.refresh();
    } catch (error) {
      if (error instanceof ClientApiError) setFields(error.fields ?? {});
      toast.error(error instanceof Error ? error.message : "Couldn't save");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} onKeyDown={submitOnEnter} className="space-y-6 p-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="name" error={err("name")}>
          <Input id="name" name="name" defaultValue={account.name} autoComplete="name" required />
        </Field>
        <Field label="Email" htmlFor="email" hint="Contact support to change your email">
          <Input id="email" value={account.email} disabled />
        </Field>
      </div>
      <StatusFields value={status} onChange={setStatus} error={err("status")} />
      <BackgroundFields key={status} status={status} values={profile} errors={fields} years={options.graduationYears} />
      <GoalsFields values={profile} errors={fields} options={options} />
      <div className="flex justify-end">
        <Button type="submit" loading={loading}>Save profile</Button>
      </div>
    </form>
  );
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

export function SettingsForms({ account, profile, options, hasPassword }: { account: Account; profile: ProfileFormValues; options: ProfileOptions; hasPassword: boolean }) {
  const pw = usePasswordForm();

  return (
    <div className="space-y-6">
      <Panel>
        <PanelHeader title="Profile" description="Used to personalise your reports, job matches and learning path." />
        <ProfileForm account={account} profile={profile} options={options} />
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
        <div className="p-5"><DeleteAccount /></div>
      </Panel>
    </div>
  );
}
