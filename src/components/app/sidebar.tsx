"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { FOOTER_NAV, MAIN_NAV, TOOLS_NAV, type NavItem } from "./nav";
import { Logo } from "./logo";

function Item({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const path = usePathname();
  const active = path === item.href || path.startsWith(`${item.href}/`);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-md px-3 py-2 text-[14px] transition-colors",
        active ? "bg-rail-active font-medium text-white" : "text-rail-ink hover:bg-rail-active/60 hover:text-white",
      )}
    >
      {active && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-highlight" aria-hidden />}
      <Icon className={cn("size-[17px] shrink-0", active ? "text-highlight" : "opacity-80")} aria-hidden />
      {item.label}
    </Link>
  );
}

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-rail px-3 py-5">
      <Link href="/dashboard" onClick={onNavigate} className="mb-6 px-3">
        <Logo inverted />
      </Link>
      <nav aria-label="Main" className="space-y-0.5">
        {MAIN_NAV.map((i) => <Item key={i.href} item={i} onNavigate={onNavigate} />)}
      </nav>
      <div className="mt-6 mb-2 px-3 text-xs font-medium text-rail-ink/60">Tools</div>
      <nav aria-label="Tools" className="space-y-0.5">
        {TOOLS_NAV.map((i) => <Item key={i.href} item={i} onNavigate={onNavigate} />)}
      </nav>
      <nav aria-label="Account" className="mt-auto space-y-0.5 border-t border-white/8 pt-4">
        {FOOTER_NAV.map((i) => <Item key={i.href} item={i} onNavigate={onNavigate} />)}
      </nav>
    </div>
  );
}
