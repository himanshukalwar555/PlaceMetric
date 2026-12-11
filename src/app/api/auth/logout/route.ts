import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth/session";
import { route } from "@/lib/http";

export const POST = route(async () => {
  await destroySession();
  return NextResponse.json({ ok: true });
});

/** Clears a stale session (e.g. the account was deleted) and sends the user to sign in. */
export async function GET(req: Request) {
  await destroySession();
  return NextResponse.redirect(new URL("/login", req.url));
}
