import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { activeChain, configuredChain } from "@/lib/ai/service";
import { env } from "@/lib/env";
import { errorForLog, logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/** Whether the app may ask for embeddings, not whether Cloudflare answers. */
const embeddings = env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN && env.EMBEDDINGS_DISABLED !== "true" ? "on" : "off";

export async function GET() {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return NextResponse.json({ status: "ok", db: "up", ai: await activeChain(), embeddings, time: new Date().toISOString() });
  } catch (err) {
    logger.error("health_check_failed", errorForLog(err));
    return NextResponse.json({ status: "degraded", db: "down", ai: configuredChain, embeddings }, { status: 503 });
  }
}
