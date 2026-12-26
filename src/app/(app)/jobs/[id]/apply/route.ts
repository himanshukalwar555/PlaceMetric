import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { UUID, type IdCtx } from "@/lib/guards";
import { applyUrl, recordClick } from "@/lib/jobs/applications";
import { errorForLog, logger } from "@/lib/logger";

/** Opens in a new tab, so a listing that is gone gets a sentence to read and not JSON. */
const gone = () => new Response("This listing has been removed. Close this tab to go back to PlaceMetric.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/** Records that the person opened the listing, then sends them to the address that the sync stored for it. */
export async function GET(_req: Request, ctx: IdCtx) {
  const user = await requireUser();
  const { id } = await ctx.params;
  if (!UUID.test(id)) return gone();
  const db = await getDb();
  const url = await applyUrl(db, id);
  if (!url) return gone();
  try {
    await recordClick(db, user.id, id);
  } catch (err) {
    // Applying matters more than our record of it.
    logger.error("job_click_not_recorded", errorForLog(err));
  }
  return new Response(null, { status: 302, headers: { location: url, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
