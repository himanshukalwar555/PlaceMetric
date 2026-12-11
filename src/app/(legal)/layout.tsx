import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { SiteFooter } from "@/components/app/site-footer";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-6">
        <Link href="/"><Logo /></Link>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-6 pt-8 pb-20">{children}</main>
      <SiteFooter />
    </div>
  );
}
