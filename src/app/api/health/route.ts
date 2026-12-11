import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { activeProvider } from "@/lib/ai/service";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
    return NextResponse.json({ status: "ok", db: "up", ai: activeProvider, time: new Date().toISOString() });
  } catch (err) {
    logger.error("health_check_failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ status: "degraded", db: "down", ai: activeProvider }, { status: 503 });
  }
}
