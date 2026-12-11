import { ResetPasswordForm } from "@/features/auth";

export const metadata = { title: "Choose a new password" };

type Search = Promise<{ token?: string; error?: string }>;

/** The emailed reset link checks the token, then lands here with ?token= or ?error=. */
export default async function Page({ searchParams }: { searchParams: Search }) {
  const { token, error } = await searchParams;
  return <ResetPasswordForm token={token ?? null} error={error ?? null} />;
}
