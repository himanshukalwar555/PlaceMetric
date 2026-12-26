import Link from "next/link";
import { Button } from "@/components/ui/button";

export function Pagination({ page, pages, href, label }: { page: number; pages: number; href(page: number): string; label: string }) {
  if (pages < 2) return null;
  const step = (to: number, text: string) =>
    to >= 1 && to <= pages ? <Button asChild variant="secondary" size="sm"><Link href={href(to)} rel={to < page ? "prev" : "next"}>{text}</Link></Button> : <Button variant="secondary" size="sm" disabled>{text}</Button>;
  return (
    <nav aria-label={label} className="flex items-center justify-between gap-3">
      {step(page - 1, "Previous")}
      <span className="tabular text-sm text-muted">Page {page} of {pages}</span>
      {step(page + 1, "Next")}
    </nav>
  );
}
