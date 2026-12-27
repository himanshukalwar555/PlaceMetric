"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Choice, ChoiceGroup, Field, Input } from "@/components/ui/primitives";
import { authClient, authErrorMessage, safeNext, verifyCallback } from "@/lib/auth/auth-client";

/** Errors Better Auth sends back to /login after a Google sign-in. */
const OAUTH_ERRORS: Record<string, string> = {
  account_not_linked:
    "This email already has a PlaceMetric account that hasn't been confirmed. Reset its password to claim it, then sign in with Google.",
  access_denied: "Google sign-in was cancelled.",
  signup_disabled: "There's no PlaceMetric account for this Google address yet. Choose Create an account below to set one up.",
};

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7Z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8l4-3Z" />
      <path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.5 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z" />
    </svg>
  );
}

const AGE_ERROR = "Confirm that you're 18 or older to create an account";

export function AuthForm({ mode, googleEnabled }: { mode: "login" | "register"; googleEnabled: boolean }) {
  const params = useSearchParams();
  const next = safeNext(params.get("next"), mode === "register" ? "/onboarding" : "/dashboard");
  const oauthError = params.get("error");
  const [loading, setLoading] = useState<"email" | "google" | null>(null);
  const [error, setError] = useState<string | null>(oauthError ? (OAUTH_ERRORS[oauthError] ?? "Google sign-in didn't work. Try again.") : null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [adult, setAdult] = useState(false);
  const isRegister = mode === "register";
  const focusAge = () => document.getElementById("ageConfirmed-yes")?.focus();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const email = (data.email ?? "").trim();
    const password = data.password ?? "";
    const name = (data.name ?? "").trim();

    const invalid: Record<string, string> = {};
    if (isRegister && !adult) invalid.age = AGE_ERROR;
    if (isRegister && name.length < 2) invalid.name = "Enter your name";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid.email = "Enter a valid email address";
    if (isRegister ? password.length < 8 : !password) invalid.password = isRegister ? "Use at least 8 characters" : "Enter your password";
    setFields(invalid);
    setError(null);
    if (invalid.age) focusAge();
    if (Object.keys(invalid).length) return;

    setLoading("email");
    if (isRegister) {
      // Not a field of the user, so the client's own type does not know `ageConfirmed`.
      const account = { name, email, password, ageConfirmed: adult, callbackURL: verifyCallback(next) };
      const { error } = await authClient.signUp.email(account);
      setLoading(null);
      if (error) return setError(authErrorMessage(error));
      // The response is the same whether or not the email was already registered,
      // so the page never reveals which addresses have accounts.
      setSentTo(email);
      return;
    }

    // On success the client navigates to callbackURL, and /verify-email forwards a
    // signed-in user to `next`. It is also where a re-sent verification link returns
    // if the email isn't confirmed yet, so one URL serves both cases.
    const { error } = await authClient.signIn.email({ email, password, callbackURL: verifyCallback(next) });
    if (error) {
      setLoading(null);
      setError(authErrorMessage(error));
    }
  }

  async function onGoogle() {
    if (isRegister && !adult) {
      setFields({ age: AGE_ERROR });
      setError(null);
      return focusAge();
    }
    setLoading("google");
    setError(null);
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: next,
      newUserCallbackURL: "/onboarding",
      errorCallbackURL: "/login",
      // Only the register page may create an account, and only with the age confirmed.
      ...(isRegister && { requestSignUp: true, additionalData: { ageConfirmed: adult } }),
    });
    if (error) {
      setLoading(null);
      setError(authErrorMessage(error));
    }
  }

  if (sentTo) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Check your inbox</h1>
        <p className="mt-3 text-muted">
          We&apos;ve sent an email to <span className="font-medium text-ink">{sentTo}</span>. Open it to finish creating your account; the link works for 24 hours. If this address already has an account, the email tells you how to sign in.
        </p>
        <p className="mt-6 text-sm text-muted">
          Nothing arrived? Check spam, or{" "}
          <Link className="font-medium text-brand hover:underline" href={`/verify-email?email=${encodeURIComponent(sentTo)}&next=${encodeURIComponent(next)}`}>send it again</Link>.
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">{isRegister ? "Create your account" : "Sign in to PlaceMetric"}</h1>
      <p className="mt-1.5 text-muted">{isRegister ? "Takes under a minute. Next, you'll upload your resume." : "Welcome back."}</p>

      {isRegister && (
        <ChoiceGroup legend="Your age" name="ageConfirmed" columns={1} error={fields.age} className="mt-8">
          <Choice
            type="checkbox"
            name="ageConfirmed"
            value="yes"
            label="I'm 18 or older"
            description="Needed to create an account, with Google or with email."
            checked={adult}
            onChange={(checked) => {
              setAdult(checked);
              if (checked) setFields((f) => ({ ...f, age: "" }));
            }}
          />
        </ChoiceGroup>
      )}

      {googleEnabled && (
        <>
          <Button type="button" variant="secondary" className={isRegister ? "mt-4 w-full" : "mt-8 w-full"} loading={loading === "google"} disabled={loading !== null} onClick={onGoogle}>
            <GoogleIcon /> Continue with Google
          </Button>
          <div className="my-6 flex items-center gap-3 text-xs text-muted" role="separator">
            <span className="h-px flex-1 bg-line" /> or with email <span className="h-px flex-1 bg-line" />
          </div>
        </>
      )}

      <form onSubmit={onSubmit} className={googleEnabled ? "space-y-4" : isRegister ? "mt-4 space-y-4" : "mt-8 space-y-4"} noValidate>
        {isRegister && (
          <Field label="Full name" htmlFor="name" error={fields.name}>
            <Input id="name" name="name" autoComplete="name" required />
          </Field>
        )}
        <Field label="Email" htmlFor="email" error={fields.email}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password" hint={isRegister ? "At least 8 characters" : undefined} error={fields.password}>
          <Input id="password" name="password" type="password" autoComplete={isRegister ? "new-password" : "current-password"} required minLength={isRegister ? 8 : undefined} />
        </Field>
        {!isRegister && (
          <div className="-mt-1 text-right text-sm">
            <Link className="text-brand hover:underline" href="/forgot-password">Forgot password?</Link>
          </div>
        )}
        {error && <p role="alert" className="rounded-md border border-bad/30 bg-bad/8 px-3 py-2 text-sm text-bad">{error}</p>}
        <Button type="submit" className="w-full" loading={loading === "email"} disabled={loading !== null}>
          {isRegister ? "Create account" : "Sign in"}
        </Button>
      </form>
      {isRegister && (
        <p className="mt-4 text-xs leading-relaxed text-muted">
          By creating an account, with Google or with email, you agree to the{" "}
          <Link className="font-medium text-brand hover:underline" href="/terms">Terms of Service</Link> and{" "}
          <Link className="font-medium text-brand hover:underline" href="/privacy">Privacy Policy</Link>.
        </p>
      )}
      <p className="mt-6 text-sm text-muted">
        {isRegister ? "Already have an account? " : "New to PlaceMetric? "}
        <Link className="font-medium text-brand hover:underline" href={isRegister ? "/login" : "/register"}>
          {isRegister ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </>
  );
}
