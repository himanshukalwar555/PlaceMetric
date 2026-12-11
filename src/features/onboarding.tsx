"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { submitOnEnter } from "@/components/ui/primitives";
import { BackgroundFields, GoalsFields, readProfileForm, StatusFields, type FieldErrors } from "@/features/profile-fields";
import { api, ClientApiError } from "@/lib/client";
import type { ProfileFormValues, ProfileOptions } from "@/lib/profile/form";
import { cn } from "@/lib/utils";

type Step = 1 | 2 | 3;
type StepResult = { done: false; nextStep: Step } | { done: true };

const STEPS: Record<Step, { name: string; title: string; lead: string }> = {
  1: { name: "About you", title: "Where are you in your career?", lead: "This decides which jobs and learning paths we show you first." },
  2: { name: "Background", title: "Your background", lead: "Used to match you with roles at the right level." },
  3: { name: "Goals", title: "What are you aiming for?", lead: "Pick up to three roles. Your reports, job matches and learning path follow them." },
};

export function OnboardingFlow({ firstName, initialStep, values, options }: { firstName: string; initialStep: Step; values: ProfileFormValues; options: ProfileOptions }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(initialStep);
  const [status, setStatus] = useState(values.status);
  // What the user has entered so far, so Back shows it again.
  const [entered, setEntered] = useState(values);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const moved = useRef(false);

  // Keyboard and screen-reader users land on the new step's heading, not at the top of the page.
  useEffect(() => {
    if (moved.current) headingRef.current?.focus();
  }, [step]);

  // After a failed save, focus the first field with an error; its message is read out with it.
  useEffect(() => {
    if (!Object.keys(errors).length) return;
    const invalid = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const target = invalid?.tagName === "FIELDSET" ? invalid.querySelector<HTMLElement>("input:not(:disabled)") : invalid;
    target?.focus();
  }, [errors]);

  function go(to: Step) {
    moved.current = true;
    setErrors({});
    setFormError(null);
    setStep(to);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = readProfileForm(e.currentTarget);
    setLoading(true);
    setErrors({});
    setFormError(null);
    try {
      const r = await api<StepResult>("/api/account/onboarding", { method: "POST", json: { step, data } });
      setEntered((prev) => ({ ...prev, ...(data as Partial<ProfileFormValues>) }));
      if (r.done) {
        router.replace("/resume");
        router.refresh();
        return; // keep the button busy while the next page loads
      }
      go(r.nextStep);
    } catch (err) {
      if (err instanceof ClientApiError && err.fields && Object.keys(err.fields).length) {
        setErrors(err.fields);
      } else {
        setFormError(err instanceof Error ? err.message : "Couldn't save. Try again.");
        if (err instanceof ClientApiError && err.code === "onboarding_order") go(1);
        if (err instanceof ClientApiError && err.code === "onboarding_incomplete") go(2);
      }
    }
    setLoading(false);
  }

  const meta = STEPS[step];
  const last = step === 3;

  return (
    <div>
      <p className="text-sm text-muted">Welcome{firstName ? `, ${firstName}` : ""}. Three short steps, saved as you go.</p>

      <ol className="mt-4 grid grid-cols-3 gap-2" aria-label="Onboarding progress">
        {([1, 2, 3] as const).map((n) => (
          <li key={n} aria-current={n === step ? "step" : undefined} className="min-w-0">
            <span className={cn("block h-1.5 rounded-full", n <= step ? "bg-brand" : "bg-line")} aria-hidden />
            <span className={cn("mt-1.5 block truncate text-xs", n === step ? "font-medium text-ink" : "text-muted")}>
              <span className="sr-only">Step {n} of 3: </span>
              {STEPS[n].name}
              {n < step && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        ))}
      </ol>

      <h1 ref={headingRef} tabIndex={-1} className="mt-8 text-2xl font-semibold outline-none">
        {meta.title}
      </h1>
      <p className="mt-1 text-sm text-muted">{meta.lead}</p>

      {formError && (
        <div role="alert" className="mt-6 rounded-[var(--radius-control)] border border-bad/30 bg-bad/8 px-4 py-3 text-sm text-bad">
          {formError}
        </div>
      )}

      <form ref={formRef} key={step} onSubmit={onSubmit} onKeyDown={submitOnEnter} noValidate className="mt-6 space-y-6">
        {step === 1 && <StatusFields value={status} onChange={setStatus} error={errors.status?.[0]} />}
        {step === 2 && status && <BackgroundFields key={status} status={status} values={entered} errors={errors} years={options.graduationYears} />}
        {step === 3 && <GoalsFields values={entered} errors={errors} options={options} />}

        <div className="flex items-center justify-between gap-3 border-t border-line pt-5">
          {step > 1 ? (
            <Button type="button" variant="secondary" onClick={() => go((step - 1) as Step)} disabled={loading}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" loading={loading}>
            {last ? "Finish" : "Continue"}
          </Button>
        </div>
        <p className="text-right text-xs text-muted">Press Enter to {last ? "finish" : "continue"}.</p>
      </form>
    </div>
  );
}
