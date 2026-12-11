"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/primitives";
import { api, ClientApiError } from "@/lib/client";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string[]>>({});

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setFields({});
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      await api(`/api/auth/${mode}`, { method: "POST", json: data });
      const next = params.get("next");
      router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : mode === "register" ? "/resume" : "/dashboard");
      router.refresh();
    } catch (err) {
      if (err instanceof ClientApiError) {
        setError(err.message);
        setFields(err.fields ?? {});
      } else setError("Something went wrong. Try again.");
      setLoading(false);
    }
  }

  const isRegister = mode === "register";
  return (
    <>
      <h1 className="text-2xl font-semibold">{isRegister ? "Create your account" : "Sign in to PlaceMetric"}</h1>
      <p className="mt-1.5 text-muted">{isRegister ? "Takes under a minute. Next, you'll upload your resume." : "Welcome back."}</p>
      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        {isRegister && (
          <Field label="Full name" htmlFor="name" error={fields.name?.[0]}>
            <Input id="name" name="name" autoComplete="name" required />
          </Field>
        )}
        <Field label="Email" htmlFor="email" error={fields.email?.[0]}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password" hint={isRegister ? "At least 8 characters" : undefined} error={fields.password?.[0]}>
          <Input id="password" name="password" type="password" autoComplete={isRegister ? "new-password" : "current-password"} required minLength={isRegister ? 8 : undefined} />
        </Field>
        {error && <p role="alert" className="rounded-md border border-bad/30 bg-bad/8 px-3 py-2 text-sm text-bad">{error}</p>}
        <Button type="submit" className="w-full" loading={loading}>
          {isRegister ? "Create account" : "Sign in"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted">
        {isRegister ? "Already have an account? " : "New to PlaceMetric? "}
        <Link className="font-medium text-brand hover:underline" href={isRegister ? "/login" : "/register"}>
          {isRegister ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </>
  );
}
