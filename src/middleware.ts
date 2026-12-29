import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

const PROTECTED = ["/dashboard", "/career", "/skills", "/learning", "/resume", "/interview", "/jobs", "/market", "/progress", "/assessments", "/certificates", "/ideas", "/settings", "/help", "/onboarding"];

/**
 * A fast, optimistic check: no session cookie on a protected page means sign in.
 * It does not validate the cookie. Every page and API route checks the session
 * against the database (requireUser / requireApiUser), which is the real check.
 * Signed-in visitors to /login and /register are redirected by those pages
 * themselves after a real session check, so a stale cookie can't cause a loop.
 */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !getSessionCookie(req)) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
