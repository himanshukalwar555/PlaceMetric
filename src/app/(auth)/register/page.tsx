import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/app/auth-form";
import { getCurrentUser } from "@/lib/auth/session";
import { env } from "@/lib/env";

export const metadata = { title: "Create account" };

export default async function Page() {
  // A real session check, not just a cookie: a stale cookie must still reach the form.
  if (await getCurrentUser()) redirect("/dashboard");
  return <Suspense><AuthForm mode="register" googleEnabled={!!env.GOOGLE_CLIENT_ID} /></Suspense>;
}
