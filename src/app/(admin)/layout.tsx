import { AppShell } from "@/components/app/app-shell";
import { requireAdmin } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Outside the group of the app pages, whose loading screen is sent with a 200 before anybody's role is known. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AppShell user={await requireAdmin()}>{children}</AppShell>;
}
