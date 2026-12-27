import "server-only";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { after } from "next/server";
import type { Database } from "../db";
import * as schema from "../db/schema";
import type { EmailMessage } from "../email";
import { existingAccountMessage } from "../email/templates/existing-account";
import { resetPasswordMessage } from "../email/templates/reset-password";
import { verifyEmailMessage } from "../email/templates/verify-email";
import { AUTH_IP_ADDRESS } from "./ip";
import { roleFor } from "./roles";

const DAY = 60 * 60 * 24;

export const PASSWORD_REUSED = { code: "PASSWORD_REUSED", message: "Choose a password you haven't used for this account." } as const;

export const AGE_NOT_CONFIRMED = { code: "AGE_NOT_CONFIRMED", message: "Confirm that you're 18 or older to create an account." } as const;

type HookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/** True when `password` matches the user's current password hash (false if they have none). */
async function isCurrentPassword(ctx: HookContext, userId: string, password: string) {
  const account = await ctx.context.internalAdapter.findCredentialAccount(userId);
  if (!account?.password) return false;
  return ctx.context.password.verify({ hash: account.password, password });
}

/**
 * Rejects a new password equal to the current one, before Better Auth changes
 * anything (a rejected reset leaves its token usable).
 *
 * - change-password: checked only once the submitted current password verifies,
 *   so a stolen session can't use the message to test password guesses. With the
 *   current password confirmed, "new equals stored" is "new equals current".
 * - reset-password: checked only for a live token; bad tokens get Better Auth's
 *   own INVALID_TOKEN. Only someone holding the emailed link learns the answer.
 */
const rejectReusedPassword = createAuthMiddleware(async (ctx) => {
  const body = (ctx.body ?? {}) as Record<string, unknown>;
  const newPassword = body.newPassword;
  if (typeof newPassword !== "string" || !newPassword) return;

  if (ctx.path === "/change-password") {
    const currentPassword = body.currentPassword;
    if (typeof currentPassword !== "string" || currentPassword !== newPassword) return;
    const session = await getSessionFromCtx(ctx);
    if (session && (await isCurrentPassword(ctx, session.user.id, currentPassword))) throw APIError.from("BAD_REQUEST", PASSWORD_REUSED);
    return;
  }

  if (ctx.path === "/reset-password") {
    const token = body.token ?? (ctx.query as Record<string, unknown> | undefined)?.token;
    if (typeof token !== "string" || !token) return;
    const verification = await ctx.context.internalAdapter.findVerificationValue(`reset-password:${token}`);
    if (!verification || verification.expiresAt < new Date()) return;
    if (await isCurrentPassword(ctx, verification.value, newPassword)) throw APIError.from("BAD_REQUEST", PASSWORD_REUSED);
  }
});

/**
 * Refuses a request that could create an account unless it confirms the age, before anything is stored. Google can create
 * one only when `requestSignUp` is set (`disableImplicitSignUp` below), so these are the only two ways in.
 */
const requireAge = createAuthMiddleware(async (ctx) => {
  const body = (ctx.body ?? {}) as Record<string, unknown>;
  const confirmed =
    ctx.path === "/sign-up/email" ? body.ageConfirmed
    : ctx.path === "/sign-in/social" && body.requestSignUp ? (body.additionalData as Record<string, unknown> | undefined)?.ageConfirmed
    : true;
  if (confirmed !== true) throw APIError.from("BAD_REQUEST", AGE_NOT_CONFIRMED);
});

export type AuthConfig = {
  db: Database;
  secret: string;
  /** The site's base URL (BETTER_AUTH_URL); its origin is the trusted origin. */
  baseURL: string;
  google?: { clientId: string; clientSecret: string };
  adminEmails: readonly string[];
  sendEmail: (message: EmailMessage) => Promise<unknown>;
  /** Runs email sends after the response, so timing doesn't reveal whether an account exists. */
  background?: (task: Promise<unknown>) => void;
};

/** Built from explicit config so tests can run the real thing against in-memory PGlite. */
export function createAuth(c: AuthConfig) {
  const { db } = c;
  const origin = new URL(c.baseURL).origin;

  async function syncRole(userId: string) {
    const [u] = await db.select({ email: schema.user.email, role: schema.user.role }).from(schema.user).where(eq(schema.user.id, userId)).limit(1);
    if (!u) return;
    const role = roleFor(u.email, c.adminEmails);
    if (u.role !== role) await db.update(schema.user).set({ role }).where(eq(schema.user.id, userId));
  }

  return betterAuth({
    appName: "PlaceMetric",
    secret: c.secret,
    baseURL: c.baseURL,
    trustedOrigins: [origin],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification, rateLimit: schema.rateLimit },
    }),

    user: {
      // Readable on the session, never writable through any auth endpoint.
      additionalFields: {
        role: { type: "string", input: false, required: false, defaultValue: "user" },
        // Not returned: the answer to a sign-up must not differ between a new and a registered address.
        ageConfirmedAt: { type: "date", input: false, required: false, returned: false },
      },
    },

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await c.sendEmail({ to: user.email, ...resetPasswordMessage({ name: user.name, url }) });
      },
      // The reset link went to this inbox, so whoever used it owns the address.
      // This is also how the owner reclaims an address someone else signed up with:
      // the reset replaces that person's password, and Google can link afterwards.
      onPasswordReset: async ({ user }) => {
        await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, user.id));
      },
      // Sign-up with a registered address answers exactly like a new sign-up (no
      // enumeration), so without this nothing would arrive. Tell the inbox owner how
      // they sign in instead.
      onExistingUserSignUp: async ({ user }) => {
        const providers = (await db.select({ providerId: schema.account.providerId }).from(schema.account).where(eq(schema.account.userId, user.id))).map((a) => a.providerId);
        await c.sendEmail({
          to: user.email,
          ...existingAccountMessage({
            name: user.name,
            google: providers.includes("google"),
            password: providers.includes("credential"),
            loginUrl: `${origin}/login`,
            resetUrl: `${origin}/forgot-password`,
          }),
        });
      },
    },

    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: DAY,
      sendVerificationEmail: async ({ user, url }) => {
        await c.sendEmail({ to: user.email, ...verifyEmailMessage({ name: user.name, url }) });
      },
    },

    // Without `requestSignUp`, a Google address that has no account gets `signup_disabled` instead of a new account.
    socialProviders: c.google ? { google: { clientId: c.google.clientId, clientSecret: c.google.clientSecret, prompt: "select_account", disableImplicitSignUp: true } } : {},

    account: {
      // Google sign-in joins an existing account with the same email only when that
      // account's email is verified (Better Auth's requireLocalEmailVerified, on by
      // default). An unverified sign-up at someone else's address is never linked.
      accountLinking: { enabled: true, trustedProviders: ["google"] },
    },

    session: {
      expiresIn: 7 * DAY,
      updateAge: DAY,
    },

    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
        "/request-password-reset": { window: 300, max: 3 },
        "/send-verification-email": { window: 300, max: 3 },
      },
    },

    advanced: {
      database: { generateId: "uuid" },
      ipAddress: { ...AUTH_IP_ADDRESS, ipAddressHeaders: [...AUTH_IP_ADDRESS.ipAddressHeaders] },
      ...(c.background ? { backgroundTasks: { handler: c.background } } : {}),
    },

    databaseHooks: {
      user: {
        create: {
          // Nobody gets here without confirming their age, see `requireAge`.
          before: async (u) => ({ data: { ...u, role: roleFor(u.email, c.adminEmails), ageConfirmedAt: new Date() } }),
        },
      },
      session: {
        // Re-read ADMIN_EMAILS at every sign-in, so adding or removing an address
        // takes effect at that person's next login.
        create: { after: async (s) => syncRole(s.userId) },
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        await requireAge(ctx);
        await rejectReusedPassword(ctx);
      }),
    },

    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Next's after() outside a request (scripts, tests) throws; then just let it run. */
function runAfterResponse(task: Promise<unknown>) {
  try {
    after(task);
  } catch {
    void task;
  }
}

const globalForAuth = globalThis as unknown as { __auth?: Promise<Auth> };

export function getAuth(): Promise<Auth> {
  if (!globalForAuth.__auth) {
    globalForAuth.__auth = (async () => {
      const [{ getDb }, envModule, { sendEmail }] = await Promise.all([import("../db"), import("../env"), import("../email")]);
      envModule.assertValidEnv();
      const { env } = envModule;
      const baseURL = env.BETTER_AUTH_URL ?? "http://localhost:3000";
      return createAuth({
        db: await getDb(),
        secret: env.AUTH_SECRET,
        baseURL,
        google: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : undefined,
        adminEmails: env.ADMIN_EMAILS,
        sendEmail,
        background: runAfterResponse,
      });
    })().catch((err) => {
      globalForAuth.__auth = undefined;
      throw err;
    });
  }
  return globalForAuth.__auth;
}
