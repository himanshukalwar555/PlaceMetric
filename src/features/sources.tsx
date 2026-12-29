import { BookOpen, Code2, ExternalLink, FileText, Newspaper, PlayCircle } from "lucide-react";
import type { ReactNode } from "react";
import type { Source } from "@/lib/knowledge/context";

export const KIND_ICON = { course: PlayCircle, video: PlayCircle, docs: FileText, book: BookOpen, practice: Code2, article: Newspaper } as const;
const COST = { free: "Free", part: "Partly free", paid: "Paid" } as const;
const LEVEL = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" } as const;

/** A resource from the knowledge base, with a link to it. */
export function SourceLink({ source: s, children }: { source: Source; children?: ReactNode }) {
  const Icon = KIND_ICON[s.kind];
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0">
        <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-medium underline decoration-line underline-offset-4 hover:decoration-current">
          {s.title}
          <ExternalLink className="ml-1 inline size-3 text-muted" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <div className="text-xs text-muted">{s.by} · {LEVEL[s.level]} · {COST[s.cost]}</div>
        {children}
      </div>
    </div>
  );
}
