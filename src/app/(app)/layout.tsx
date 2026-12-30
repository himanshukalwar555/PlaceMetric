import { redirect } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { requireUser } from "@/lib/auth/session";
import { getProfile, onboardingRedirect } from "@/lib/profile";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Until onboarding is finished, every app page sends the user back to it.
  const to = onboardingRedirect(await getProfile(user.id), "app");
  if (to) redirect(to);
  return <AppShell user={user}>{children}</AppShell>;
}
