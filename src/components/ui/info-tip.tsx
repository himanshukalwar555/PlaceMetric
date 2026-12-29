"use client";
import { Info } from "lucide-react";
import { useId, useState } from "react";

/**
 * An info button whose text shows on hover, focus or tap, and closes with Escape.
 * The text takes the width of the nearest positioned parent, so it cannot run off a phone screen.
 */
export function InfoTip({ label, children }: { label: string; children: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={label}
        aria-describedby={id}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
        className="grid size-8 place-items-center rounded-md text-muted hover:text-ink"
      >
        <Info className="size-4" aria-hidden />
      </button>
      {/* Padding instead of a margin, so the pointer can move onto the text without closing it. */}
      <span hidden={!open} className="absolute inset-x-0 top-full z-20 pt-1">
        <span id={id} role="tooltip" className="block rounded-lg border border-line bg-surface p-3 text-sm text-ink shadow-lg">{children}</span>
      </span>
    </span>
  );
}
