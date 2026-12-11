import { NextResponse } from "next/server";
import { getDb, schema } from "@/lib/db";
import { readJson, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { certificateRequest } from "@/lib/ai/schemas";

export const POST = route(async (req) => {
  const user = await requireApiUser();
  const b = await readJson(req, certificateRequest);
  const db = await getDb();
  const [cert] = await db
    .insert(schema.certificates)
    .values({ userId: user.id, title: b.title, issuer: b.issuer, source: "external", credentialUrl: b.credentialUrl || null, issuedAt: new Date(b.issuedAt) })
    .returning();
  return NextResponse.json({ certificate: cert }, { status: 201 });
});
