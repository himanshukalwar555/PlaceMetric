/** What the coach's citations stand for. Only ids are saved: titles and links always come from the database. */
import { eq, inArray } from "drizzle-orm";
import type { Database } from "../db";
import { jobs, knowledgeChunks as chunks, knowledgeItems as items } from "../db/schema";
import { salaryLabel } from "../jobs/salary";

/** `ref` is the number in the text, such as K1 for the knowledge base, J1 for a job and P1 for a page of ours. */
export type SavedSource = { ref: string; kind: "knowledge" | "job" | "page"; id: string };
export type ShownSource = SavedSource & { title: string; detail: string | null; href: string | null };

export const PAGES = {
  "/resume": "Resume Analyzer",
  "/skills": "Skill Analysis",
  "/learning": "Learning Path",
  "/progress": "Your progress",
} as const;
export type PagePath = keyof typeof PAGES;

const idsOf = (sources: SavedSource[], kind: SavedSource["kind"]) => sources.filter((s) => s.kind === kind).map((s) => s.id);

/** In the order given, without those that are gone. */
export async function showSources(db: Database, sources: SavedSource[]): Promise<ShownSource[]> {
  const [entries, listings] = [idsOf(sources, "knowledge"), idsOf(sources, "job")];
  const [knowledge, openings] = await Promise.all([
    entries.length ? db.select({ id: chunks.id, title: chunks.title, kind: items.kind, url: items.url }).from(chunks).innerJoin(items, eq(items.id, chunks.itemId)).where(inArray(chunks.id, entries)) : [],
    listings.length
      ? db
          .select({ id: jobs.id, title: jobs.title, company: jobs.company, location: jobs.location, isActive: jobs.isActive, redirectUrl: jobs.redirectUrl, salaryMinLpa: jobs.salaryMinLpa, salaryMaxLpa: jobs.salaryMaxLpa, salaryIsEstimate: jobs.salaryIsEstimate })
          .from(jobs)
          .where(inArray(jobs.id, listings))
      : [],
  ]);
  return sources.flatMap((source): ShownSource[] => {
    if (source.kind === "page") {
      const title = PAGES[source.id as PagePath];
      return title ? [{ ...source, title, detail: null, href: source.id }] : [];
    }
    if (source.kind === "knowledge") {
      const k = knowledge.find((r) => r.id === source.id);
      return k ? [{ ...source, title: k.title, detail: k.kind, href: k.url }] : [];
    }
    const j = openings.find((r) => r.id === source.id);
    if (!j) return [];
    const detail = [j.company, j.location, salaryLabel(j), j.isActive ? null : "closed"].filter(Boolean).join(" · ");
    return [{ ...source, title: j.title, detail, href: j.isActive && j.redirectUrl ? `/jobs/${j.id}/apply` : null }];
  });
}
