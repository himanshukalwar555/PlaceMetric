import { PageHeader } from "@/components/ui/primitives";
import { SettingsForms } from "@/features/settings";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const u = await requireUser();
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsForms profile={{ name: u.name, email: u.email, targetRole: u.targetRole, experience: u.experience, college: u.college, branch: u.branch, cgpa: u.cgpa, graduationYear: u.graduationYear }} />
    </>
  );
}
