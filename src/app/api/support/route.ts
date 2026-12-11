import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { supportRequest } from "@/lib/ai/schemas";
import { rateLimit } from "@/lib/rate-limit";

export const POST = route(async (req) => {
  const user = await requireApiUser();
  rateLimit(`support:${user.id}`, 3);
  const b = await readJson(req, supportRequest);
  const db = await getDb();
  const [t] = await db.insert(schema.supportTickets).values({ userId: user.id, ...b }).returning({ id: schema.supportTickets.id });
  return NextResponse.json({ ticketId: t!.id }, { status: 201 });
});
