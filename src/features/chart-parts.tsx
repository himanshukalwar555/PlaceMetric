import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The same numbers as a chart, for reading without seeing or hovering over it. */
export function ChartTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="w-fit cursor-pointer text-brand hover:underline">Show as a table</summary>
      <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label={caption}>
        <table className="w-full tabular">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line text-left text-muted">
              {columns.map((c, i) => <th key={c} scope="col" className={cn("py-1.5 pr-3 font-medium", i > 0 && "text-right")}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, ...values]) => (
              <tr key={name} className="border-b border-line last:border-0">
                <th scope="row" className="py-1.5 pr-3 text-left font-normal">{name}</th>
                {values.map((v, i) => <td key={i} className="py-1.5 pr-3 text-right">{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export type Bar = { name: string; value: number; label: string; note?: ReactNode };

/** Bars on one baseline with their numbers written out, so that they need neither a tooltip nor a table. */
export function BarList({ bars, max, label }: { bars: Bar[]; max: number; label: string }) {
  return (
    <ul aria-label={label} className="space-y-3 text-sm">
      {bars.map((b) => (
        <li key={b.name}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0">{b.name}{b.note && <span className="ml-2 text-xs text-muted">{b.note}</span>}</span>
            <span className="shrink-0 tabular font-semibold">{b.label}</span>
          </div>
          <div className="mt-1 h-2 rounded-r bg-sunken" aria-hidden>
            <div className="h-full rounded-r bg-brand" style={{ width: `${max ? (b.value / max) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
