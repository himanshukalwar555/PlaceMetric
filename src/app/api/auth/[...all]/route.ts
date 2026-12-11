import { getAuth } from "@/lib/auth/auth";

// Every Better Auth endpoint (sign-in, sign-up, OAuth callback, verify-email,
// password reset, sign-out, get-session) is served from here.
async function handler(req: Request) {
  const auth = await getAuth();
  return auth.handler(req);
}

export { handler as GET, handler as POST };
