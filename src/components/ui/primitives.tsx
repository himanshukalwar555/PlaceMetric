import * as React from "react";
import { cn, scoreTone } from "@/lib/utils";

export function Panel({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-[var(--radius-panel)] border border-line bg-surface", className)} {...p} />;
}

export function PanelHeader({ title, description, action, className }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-4 border-b border-line px-5 py-4", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

const control = "w-full rounded-[var(--radius-control)] border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(control, "h-10", className)} {...p} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(control, "min-h-28 py-2.5 leading-relaxed", className)} {...p} />
));
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn(control, "h-10 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23586577%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[right_0.75rem_center] bg-no-repeat pr-9", className)} {...p} />
));
Select.displayName = "Select";

/**
 * A labelled control. The error (or hint) is linked to the control with
 * aria-describedby, and an error sets aria-invalid, so screen readers announce both.
 */
export function Field({ label, htmlFor, hint, error, children, className }: { label: string; htmlFor: string; hint?: string; error?: string; children: React.ReactNode; className?: string }) {
  const noteId = error ? `${htmlFor}-error` : hint ? `${htmlFor}-hint` : undefined;
  const control = React.isValidElement<React.HTMLAttributes<HTMLElement>>(children)
    ? React.cloneElement(children, { "aria-describedby": noteId, "aria-invalid": error ? true : undefined })
    : children;
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium">
        {label}
      </label>
      {control}
      {error ? <p id={noteId} className="text-sm text-bad">{error}</p> : hint ? <p id={noteId} className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

/**
 * A group of checkboxes or radios with a legend. The error or hint is linked to
 * the group, and Enter on any option submits the form (browsers only do that for text inputs).
 */
export function ChoiceGroup({ legend, name, hint, error, children, className, columns = 2 }: { legend: string; name: string; hint?: React.ReactNode; error?: string; children: React.ReactNode; className?: string; columns?: 1 | 2 }) {
  const noteId = error ? `${name}-error` : hint ? `${name}-hint` : undefined;
  return (
    <fieldset aria-describedby={noteId} aria-invalid={error ? true : undefined} className={cn("min-w-0 space-y-2", className)}>
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className={cn("grid gap-2", columns === 2 && "sm:grid-cols-2")}>{children}</div>
      {error ? <p id={noteId} className="text-sm text-bad">{error}</p> : hint ? <p id={noteId} aria-live="polite" className="text-xs text-muted">{hint}</p> : null}
    </fieldset>
  );
}

export function Choice({ type, name, value, label, description, checked, defaultChecked, disabled, onChange }: { type: "checkbox" | "radio"; name: string; value: string; label: string; description?: string; checked?: boolean; defaultChecked?: boolean; disabled?: boolean; onChange?: (checked: boolean) => void }) {
  const id = `${name}-${value.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-line bg-surface px-3 py-2.5 text-sm transition-colors hover:bg-sunken has-[:checked]:border-brand has-[:checked]:bg-brand/8 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand",
        disabled && "cursor-not-allowed opacity-50 hover:bg-surface",
      )}
    >
      <input
        id={id}
        type={type}
        name={name}
        value={value}
        checked={checked}
        defaultChecked={defaultChecked}
        disabled={disabled}
        onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
        className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand)] focus-visible:outline-none"
      />
      <span className="min-w-0">
        <span className="block font-medium">{label}</span>
        {description && <span className="block text-xs text-muted">{description}</span>}
      </span>
    </label>
  );
}

/**
 * Submits the form when Enter is pressed on a checkbox, radio or closed select,
 * which browsers don't do themselves. Attach to a form's onKeyDown.
 */
export function submitOnEnter(e: React.KeyboardEvent<HTMLFormElement>) {
  const t = e.target as HTMLInputElement;
  const choice = t.tagName === "INPUT" && (t.type === "checkbox" || t.type === "radio");
  if (e.key === "Enter" && !e.nativeEvent.isComposing && (choice || t.tagName === "SELECT")) {
    e.preventDefault();
    e.currentTarget.requestSubmit();
  }
}

const tones = {
  neutral: "bg-sunken text-ink",
  brand: "bg-brand/12 text-brand",
  good: "bg-good/12 text-good",
  fair: "bg-fair/14 text-fair",
  bad: "bg-bad/12 text-bad",
  outline: "border border-line text-muted",
} as const;

export function Badge({ tone = "neutral", className, ...p }: React.HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof tones }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", tones[tone], className)} {...p} />;
}

export function toneFor(score: number) {
  const t = scoreTone(score);
  return t === "strong" ? "good" : t === "fair" ? "fair" : "bad";
}

export function Meter({ value, className, label }: { value: number; className?: string; label?: string }) {
  const tone = toneFor(value);
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-sunken", className)} role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cn("h-full rounded-full", tone === "good" ? "bg-good" : tone === "fair" ? "bg-fair" : "bg-bad")} style={{ width: `${value}%` }} />
    </div>
  );
}

/** Circular score gauge: big tabular figure inside a thin arc. */
export function ScoreDial({ value, size = 132, label }: { value: number; size?: number; label: string }) {
  const r = size / 2 - 7;
  const c = 2 * Math.PI * r;
  const tone = toneFor(value);
  const color = tone === "good" ? "var(--good)" : tone === "fair" ? "var(--fair)" : "var(--bad)";
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunken)" strokeWidth={6} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <div className="absolute text-center">
        <div className="tabular text-4xl font-semibold leading-none" style={{ fontSize: size * 0.3 }}>
          {value}
        </div>
        <div className="mt-1 text-xs text-muted">{label}</div>
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 px-6 py-10">
      {icon && <div className="grid size-10 place-items-center rounded-full bg-sunken text-muted [&_svg]:size-5">{icon}</div>}
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1 max-w-md text-sm text-muted">{body}</p>
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-sunken", className)} />;
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
