import { redirect } from "next/navigation";
import { Logo } from "@/components/app/logo";
import { DeleteAccount, SignOutButton } from "@/features/account-actions";
import { OnboardingFlow } from "@/features/onboarding";
import { requireUser } from "@/lib/auth/session";
import { getProfile, onboardingRedirect, resumeStep } from "@/lib/profile";
import { profileOptions, toFormValues } from "@/lib/profile/form";

export const metadata = { title: "Set up your profile" };
export const dynamic = "force-dynamic";

/**
 * Outside the (app) layout, which sends anyone not yet onboarded here. Settings is
 * unreachable until this is done, so sign-out and account deletion are offered here too.
 */
export default async function OnboardingPage() {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  const to = onboardingRedirect(profile, "onboarding");
  if (to) redirect(to);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6">
        <Logo />
        <div className="flex min-w-0 items-center gap-2">
          <span className="hidden truncate text-sm text-muted sm:inline">{user.email}</span>
          <SignOutButton />
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <OnboardingFlow firstName={user.name.split(" ")[0] ?? ""} initialStep={resumeStep(profile)} values={toFormValues(profile)} options={profileOptions()} />
      </main>

      <footer className="mx-auto w-full max-w-xl px-4 pb-10 sm:px-6">
        <details className="group rounded-[var(--radius-panel)] border border-line">
          <summary className="cursor-pointer list-none rounded-[var(--radius-panel)] px-4 py-3 text-sm text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand">
            Changed your mind? <span className="underline underline-offset-4">Delete your account</span>
          </summary>
          <div className="space-y-3 border-t border-line px-4 py-4">
            <p className="text-sm text-muted">This permanently deletes your account and everything saved so far. It can&apos;t be undone.</p>
            <DeleteAccount id="onboardingConfirmDelete" />
          </div>
        </details>
      </footer>
    </div>
  );
}
