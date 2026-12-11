import { redirect } from "next/navigation";
import { VerifyEmailForm } from "@/features/auth";
import { safeNext } from "@/lib/auth/redirect";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata = { title: "Confirm your email" };

type Search = Promise<{ next?: string; error?: string; email?: string }>;

/**
 * Where emailed verification links return. A good link has already signed the user
 * in, so they continue to `next`; an expired or used one arrives with ?error=.
 */
export default async function Page({ searchParams }: { searchParams: Search }) {
  const { next: rawNext, error, email } = await searchParams;
  const next = safeNext(rawNext, "/onboarding");
  if (!error && (await getCurrentUser())) redirect(next);
  return <VerifyEmailForm email={email ?? ""} error={error ?? null} next={next} />;
}
