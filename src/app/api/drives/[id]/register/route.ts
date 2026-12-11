import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ApiError, route } from "@/lib/http";
import { requireApiUser } from "@/lib/auth/session";
import { idParam, type IdCtx } from "@/lib/guards";
import { checkEligibility } from "@/lib/data";

export const POST = route<IdCtx>(async (_req, ctx) => {
  const user = await requireApiUser();
  const driveId = await idParam(ctx);
  const db = await getDb();
  const [drive] = await db.select().from(schema.placementDrives).where(eq(schema.placementDrives.id, driveId)).limit(1);
  if (!drive) throw new ApiError(404, "not_found", "That drive no longer exists.");
  if (+drive.registrationDeadline < Date.now()) throw new ApiError(409, "registration_closed", "Registration for this drive has closed.");
  const { eligible, reasons } = checkEligibility(user, drive);
  if (!eligible) throw new ApiError(403, "not_eligible", reasons[0] ?? "You're not eligible for this drive.");
  await db.insert(schema.driveRegistrations).values({ userId: user.id, driveId }).onConflictDoNothing();
  return NextResponse.json({ registered: true });
});

export const DELETE = route<IdCtx>(async (_req, ctx) => {
  const user = await requireApiUser();
  const driveId = await idParam(ctx);
  const db = await getDb();
  await db.delete(schema.driveRegistrations).where(and(eq(schema.driveRegistrations.userId, user.id), eq(schema.driveRegistrations.driveId, driveId)));
  return NextResponse.json({ registered: false });
});
