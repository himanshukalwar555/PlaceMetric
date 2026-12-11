import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-6 py-24">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted">The link may be old, or the item was deleted.</p>
      <Button asChild className="mt-6"><Link href="/dashboard">Go to dashboard</Link></Button>
    </main>
  );
}
