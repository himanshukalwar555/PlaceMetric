"use client";
import { useState } from "react";
import { Choice, ChoiceGroup, Field, Input, Select } from "@/components/ui/primitives";
import type { ProfileFormValues, ProfileOptions } from "@/lib/profile/form";

export type FieldErrors = Record<string, string[] | undefined>;

/** Reads a profile form, keeping every checked value for the multi-choice fields. */
export function readProfileForm(form: HTMLFormElement) {
  const fd = new FormData(form);
  const out: Record<string, unknown> = {};
  for (const [key, value] of fd) {
    if (key === "targetRoles" || key === "preferredLocations") continue;
    out[key] = value;
  }
  if (form.querySelector('[name="targetRoles"]')) out.targetRoles = fd.getAll("targetRoles");
  if (form.querySelector('[name="preferredLocations"]')) out.preferredLocations = fd.getAll("preferredLocations");
  return out;
}

export function StatusFields({ value, onChange, error }: { value: ProfileFormValues["status"]; onChange: (v: "student" | "professional") => void; error?: string }) {
  return (
    <ChoiceGroup legend="Which describes you now?" name="status" error={error} columns={1}>
      <Choice type="radio" name="status" value="student" label="Student" description="In college or about to graduate" checked={value === "student"} onChange={(c) => c && onChange("student")} />
      <Choice type="radio" name="status" value="professional" label="Working professional" description="In a job now, or between jobs" checked={value === "professional"} onChange={(c) => c && onChange("professional")} />
    </ChoiceGroup>
  );
}

export function BackgroundFields({ status, values, errors, years }: { status: "student" | "professional"; values: ProfileFormValues; errors: FieldErrors; years: number[] }) {
  const err = (k: string) => errors[k]?.[0];
  if (status === "student") {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="College or university" htmlFor="college" error={err("college")} className="sm:col-span-2">
          <Input id="college" name="college" defaultValue={values.college} autoComplete="organization" required />
        </Field>
        <Field label="Degree" htmlFor="degree" hint="For example, B.Tech Computer Science" error={err("degree")}>
          <Input id="degree" name="degree" defaultValue={values.degree} required />
        </Field>
        <Field label="Graduation year" htmlFor="graduationYear" hint={`${years.at(-1)} to ${years[0]}`} error={err("graduationYear")}>
          <Select id="graduationYear" name="graduationYear" defaultValue={values.graduationYear} required>
            <option value="">Choose a year</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </Field>
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Current job title" htmlFor="currentTitle" hint="If you're between jobs, your most recent one" error={err("currentTitle")} className="sm:col-span-2">
        <Input id="currentTitle" name="currentTitle" defaultValue={values.currentTitle} autoComplete="organization-title" required />
      </Field>
      <Field label="Years of experience" htmlFor="yearsExperience" hint="Whole years; 0 if under one" error={err("yearsExperience")}>
        <Input id="yearsExperience" name="yearsExperience" type="number" inputMode="numeric" min={0} max={50} step={1} defaultValue={values.yearsExperience} required />
      </Field>
      <Field label="Degree (optional)" htmlFor="degree" error={err("degree")}>
        <Input id="degree" name="degree" defaultValue={values.degree} />
      </Field>
      <Field label="College or university (optional)" htmlFor="college" error={err("college")} className="sm:col-span-2">
        <Input id="college" name="college" defaultValue={values.college} autoComplete="organization" />
      </Field>
    </div>
  );
}

export function GoalsFields({ values, errors, options }: { values: ProfileFormValues; errors: FieldErrors; options: ProfileOptions }) {
  const [roles, setRoles] = useState<string[]>(values.targetRoles);
  const full = roles.length >= options.maxRoles;
  return (
    <div className="space-y-6">
      <ChoiceGroup
        legend={`Target roles (up to ${options.maxRoles})`}
        name="targetRoles"
        error={errors.targetRoles?.[0]}
        hint={`${roles.length} of ${options.maxRoles} chosen${full ? ". Clear one to pick another." : ""}`}
      >
        {options.roles.map((r) => (
          <Choice
            key={r}
            type="checkbox"
            name="targetRoles"
            value={r}
            label={r}
            checked={roles.includes(r)}
            disabled={full && !roles.includes(r)}
            onChange={(c) => setRoles((prev) => (c ? [...prev, r] : prev.filter((x) => x !== r)))}
          />
        ))}
      </ChoiceGroup>
      <ChoiceGroup legend="Where would you like to work?" name="preferredLocations" hint="Choose all that apply" error={errors.preferredLocations?.[0]}>
        {options.locations.map((l) => (
          <Choice key={l} type="checkbox" name="preferredLocations" value={l} label={l} defaultChecked={values.preferredLocations.includes(l)} />
        ))}
      </ChoiceGroup>
    </div>
  );
}
