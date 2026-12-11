"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { authClient, authErrorMessage, verifyCallback } from "@/lib/auth/auth-client";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

function Alert({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="rounded-md border border-bad/30 bg-bad/8 px-3 py-2 text-sm text-bad">{children}</p>;
}

function BackToSignIn() {
  return (
    <p className="mt-6 text-sm text-muted">
      <Link className="font-medium text-brand hover:underline" href="/login">Back to sign in</Link>
    </p>
  );
}

export function ForgotPasswordForm() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    if (!isEmail(email)) return setError("Enter a valid email address");
    setError(null);
    setLoading(true);
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    setLoading(false);
    if (error) return setError(authErrorMessage(error));
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Check your inbox</h1>
        <p className="mt-3 text-muted">
          If <span className="font-medium text-ink">{sentTo}</span> has a PlaceMetric account, we&apos;ve sent it a link to choose a new password. The link works for one hour.
        </p>
        <BackToSignIn />
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Reset your password</h1>
      <p className="mt-1.5 text-muted">Enter your account&apos;s email and we&apos;ll send you a link. This also works if you signed up with Google and want a password.</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" className="w-full" loading={loading}>Send reset link</Button>
      </form>
      <BackToSignIn />
    </>
  );
}

export function ResetPasswordForm({ token, error: linkError }: { token: string | null; error: string | null }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);

  if (!token || linkError) {
    return (
      <>
        <h1 className="text-2xl font-semibold">This link doesn&apos;t work any more</h1>
        <p className="mt-3 text-muted">Reset links work once, for one hour. Ask for a new one and use the latest email.</p>
        <Button asChild className="mt-8 w-full"><Link href="/forgot-password">Send a new link</Link></Button>
        <BackToSignIn />
      </>
    );
  }

  if (done) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Password changed</h1>
        <p className="mt-3 text-muted">You&apos;ve been signed out everywhere. Sign in with your new password.</p>
        <Button asChild className="mt-8 w-full"><Link href="/login">Sign in</Link></Button>
      </>
    );
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const password = data.password ?? "";
    const invalid: Record<string, string> = {};
    if (password.length < 8) invalid.password = "Use at least 8 characters";
    else if (password !== data.confirm) invalid.confirm = "The passwords don't match";
    setFields(invalid);
    setError(null);
    if (Object.keys(invalid).length) return;
    setLoading(true);
    const { error } = await authClient.resetPassword({ newPassword: password, token: token! });
    setLoading(false);
    if (error?.code === "PASSWORD_REUSED") return setFields({ password: authErrorMessage(error) });
    if (error) return setError(authErrorMessage(error));
    setDone(true);
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      <p className="mt-1.5 text-muted">This signs you out on every device.</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Field label="New password" htmlFor="password" hint="At least 8 characters" error={fields.password}>
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm" error={fields.confirm}>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" className="w-full" loading={loading}>Save new password</Button>
      </form>
    </>
  );
}

export function VerifyEmailForm({ email, error: linkError, next }: { email: string; error: string | null; next: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    if (!isEmail(value)) return setError("Enter a valid email address");
    setError(null);
    setLoading(true);
    const { error } = await authClient.sendVerificationEmail({ email: value, callbackURL: verifyCallback(next) });
    setLoading(false);
    if (error) return setError(authErrorMessage(error));
    setSentTo(value);
  }

  if (sentTo) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Check your inbox</h1>
        <p className="mt-3 text-muted">
          If <span className="font-medium text-ink">{sentTo}</span> is waiting to be confirmed, a new link is on its way. Use the newest email; it works for 24 hours.
        </p>
        <BackToSignIn />
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">{linkError ? "This link doesn't work any more" : "Confirm your email"}</h1>
      <p className="mt-1.5 text-muted">
        {linkError
          ? "Confirmation links work once, for 24 hours. Send yourself a new one."
          : "We'll send a new confirmation link to your email."}
      </p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" defaultValue={email} required />
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" className="w-full" loading={loading}>Send a new link</Button>
      </form>
      <BackToSignIn />
    </>
  );
}
