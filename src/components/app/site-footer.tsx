import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-muted">
        <span>© {new Date().getFullYear()} PlaceMetric</span>
        <span>Salary figures are indicative ranges, not offers.</span>
        <nav aria-label="Legal" className="flex gap-5">
          <Link className="hover:text-ink hover:underline" href="/privacy">Privacy</Link>
          <Link className="hover:text-ink hover:underline" href="/terms">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}
