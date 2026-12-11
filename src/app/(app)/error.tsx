"use client";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="max-w-lg py-16">
      <h1 className="text-xl font-semibold">This page didn&apos;t load</h1>
      <p className="mt-2 text-muted">A server error stopped this page from loading. Your data is safe. Try again, and if it keeps happening, send us the reference below from Help & Support.</p>
      {error.digest && <p className="mt-3 text-xs text-muted tabular">Reference: {error.digest}</p>}
      <Button className="mt-6" onClick={reset}>Try again</Button>
    </div>
  );
}
