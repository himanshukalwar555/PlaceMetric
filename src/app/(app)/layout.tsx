import { SidebarContent } from "@/components/app/sidebar";
import { Topbar } from "@/components/app/topbar";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getProfile, onboardingRedirect } from "@/lib/profile";
import { configuredChain } from "@/lib/ai/service";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Until onboarding is finished, every app page sends the user back to it.
  const to = onboardingRedirect(await getProfile(user.id), "app");
  if (to) redirect(to);
  return (
    <div className="lg:grid lg:grid-cols-[256px_1fr]">
      <aside className="no-print sticky top-0 hidden h-dvh overflow-y-auto lg:block">
        <SidebarContent />
      </aside>
      <div className="min-w-0">
        <Topbar name={user.name} email={user.email} aiMode={configuredChain} />
        <main id="main" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-10">
          {children}
        </main>
      </div>
    </div>
  );
}
