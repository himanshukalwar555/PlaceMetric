import Link from "next/link";
import { Logo } from "@/components/app/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,520px)]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="self-start"><Logo /></Link>
        <div className="my-auto w-full max-w-sm py-12">{children}</div>
      </div>
      <aside className="hidden flex-col justify-end bg-rail p-12 text-white lg:flex">
        <p className="text-sm text-rail-ink">Your first report includes</p>
        <ul className="mt-4 space-y-3 text-lg leading-snug">
          <li>An ATS score with the reasons behind it</li>
          <li>Rewrites for your weakest bullet points</li>
          <li>The roles your skills fit best right now</li>
          <li>The skills to learn next, in order</li>
        </ul>
      </aside>
    </div>
  );
}
