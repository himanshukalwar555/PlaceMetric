"use client";
import { ExternalLink } from "lucide-react";
import { useQueryStates } from "nuqs";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/primitives";
import { jobParams } from "@/lib/jobs/filters";
import { searchTarget, siteLinks, targetText, type SearchProfile, type SearchTarget } from "@/lib/jobs/search-links";

const TARGET_PARAMS = { role: jobParams.role, city: jobParams.city, mode: jobParams.mode };

/** Follows the filters as they are now. A target sent by the server would be the previous one until the new page arrives. */
function useSearchTarget(profile: SearchProfile | null) {
  const [filters] = useQueryStates(TARGET_PARAMS);
  return searchTarget(filters, profile);
}

/** Plain links: we don't record who uses them. */
function SiteButtons({ target }: { target: SearchTarget }) {
  return (
    <div className="flex flex-wrap gap-2">
      {siteLinks(target).map(({ site, url }) => (
        <Button key={site} asChild size="sm" variant="secondary">
          <a href={url} target="_blank" rel="noopener noreferrer">Search on {site}<span className="sr-only"> for {targetText(target)} (opens in a new tab)</span><ExternalLink aria-hidden /></a>
        </Button>
      ))}
    </div>
  );
}

export function JobSiteStrip({ profile }: { profile: SearchProfile | null }) {
  const target = useSearchTarget(profile);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[var(--radius-panel)] border border-line bg-surface px-4 py-3">
      <p className="text-sm text-muted">Also look for {targetText(target)} on:</p>
      <SiteButtons target={target} />
    </div>
  );
}

export function JobSiteCard({ profile }: { profile: SearchProfile | null }) {
  const target = useSearchTarget(profile);
  return (
    <Panel className="p-5">
      <h2 className="text-[17px] font-semibold">See the latest openings on job sites</h2>
      <p className="mb-4 mt-1 text-sm text-muted">Search {targetText(target)} directly on these sites. New postings appear there first.</p>
      <SiteButtons target={target} />
    </Panel>
  );
}

export function NoJobs({ profile }: { profile: SearchProfile | null }) {
  const target = useSearchTarget(profile);
  return (
    <Panel className="p-5">
      <p className="mb-4 font-medium">No matches here yet. Try these sites for {targetText(target)}.</p>
      <SiteButtons target={target} />
    </Panel>
  );
}
