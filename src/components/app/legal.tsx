/** Presentational building blocks for the privacy and terms pages. */

export function LegalHeader({ title, updated, children }: { title: string; updated: string; children?: React.ReactNode }) {
  return (
    <header className="border-b border-line pb-6">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">Last updated {updated}</p>
      {children && <div className="mt-4 leading-relaxed">{children}</div>}
    </header>
  );
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-ink/90 [&_a]:font-medium [&_a]:text-brand [&_a:hover]:underline [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}
