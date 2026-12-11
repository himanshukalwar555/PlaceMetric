import { and, eq } from "drizzle-orm";
import { PageHeader } from "@/components/ui/primitives";
import { SettingsForms } from "@/features/settings";
import { requireUser } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { getProfile } from "@/lib/profile";
import { profileOptions, toFormValues } from "@/lib/profile/form";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const u = await requireUser();
  const db = await getDb();
  const profile = await getProfile(u.id, db);
  const [credential] = await db
    .select({ id: schema.account.id })
    .from(schema.account)
    .where(and(eq(schema.account.userId, u.id), eq(schema.account.providerId, "credential")))
    .limit(1);
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsForms
        hasPassword={!!credential}
        account={{ name: u.name, email: u.email }}
        profile={toFormValues(profile)}
        options={profileOptions()}
      />
    </>
  );
}
