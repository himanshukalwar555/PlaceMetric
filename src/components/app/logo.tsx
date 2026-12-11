import { cn } from "@/lib/utils";

export function Logo({ inverted, className }: { inverted?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-[17px] font-semibold tracking-tight", inverted ? "text-white" : "text-ink", className)}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
        <rect x="2" y="2" width="20" height="20" rx="5" fill="var(--brand)" />
        <path d="M7 15.5 10.5 12l2.5 2.5L17.5 9" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="17.5" cy="9" r="1.8" fill="var(--highlight)" />
      </svg>
      PlaceMetric
    </span>
  );
}
