"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import { Input } from "./primitives";

export type ComboboxOption = { value: string; group: string; disabled?: boolean; note?: string };

/**
 * A text field that filters a grouped list. The caller owns the text and says which options match it. Disabled options
 * can be reached with the arrow keys, so that a screen reader reads out why, but not chosen.
 */
export function Combobox({ id, text, options, preferred, emptyText, onText, onChoose, onLeave, ...aria }: {
  id: string;
  text: string;
  options: ComboboxOption[];
  /** The option to highlight first. */
  preferred?: string;
  emptyText: string;
  onText(text: string): void;
  onChoose(value: string): void;
  onLeave?(): void;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
}) {
  const [open, setOpen] = React.useState(false);
  /** Set by the arrow keys; until then the preferred option is highlighted. */
  const [moved, setMoved] = React.useState<string | null>(null);
  const active = options.findIndex((o) => o.value === (moved ?? preferred));
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-option-${i}`;
  const groups = [...new Set(options.map((o) => o.group))];

  React.useEffect(() => {
    if (open && active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);

  function close() {
    setOpen(false);
    setMoved(null);
  }

  function choose(option: ComboboxOption) {
    if (option.disabled) return;
    onChoose(option.value);
    close();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      if (!options.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = active < 0 ? (step === 1 ? 0 : options.length - 1) : (active + step + options.length) % options.length;
      setMoved(options[next]!.value);
    } else if (e.key === "Enter" && open) {
      // Chooses an option; only the next Enter submits the form.
      e.preventDefault();
      if (options[active]) choose(options[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      close();
    }
  }

  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(e) => {
          onText(e.target.value);
          setMoved(null);
          setOpen(true);
        }}
        onFocus={(e) => e.target.select()}
        onMouseDown={(e) => {
          if (open) return;
          // Selects the text, so that typing replaces it. Left to itself, the browser would put the caret in it.
          e.preventDefault();
          e.currentTarget.focus();
          e.currentTarget.select();
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onBlur={() => {
          close();
          onLeave?.();
        }}
        {...aria}
      />
      {open && (
        // Keeps the focus in the field while the list is clicked or scrolled.
        <div onMouseDown={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-[var(--radius-control)] border border-line bg-surface py-1 shadow-lg">
          <div id={listId} role="listbox" aria-label="Subjects">
            {groups.map((group, g) => (
              <div key={group} role="group" aria-labelledby={`${id}-group-${g}`}>
                <div id={`${id}-group-${g}`} className="px-3 pt-2.5 pb-1 text-xs font-medium text-muted">{group}</div>
                {options.map((o, i) =>
                  o.group !== group ? null : (
                    <div
                      key={o.value}
                      id={optionId(i)}
                      role="option"
                      aria-selected={i === active}
                      aria-disabled={o.disabled || undefined}
                      onClick={() => choose(o)}
                      className={cn("flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-sm", o.disabled ? "cursor-not-allowed text-muted" : "cursor-pointer hover:bg-sunken", i === active && "bg-brand/10")}
                    >
                      <span>{o.value}</span>
                      {o.note && <span className="text-xs text-muted">{o.note}</span>}
                    </div>
                  ),
                )}
              </div>
            ))}
          </div>
          {!options.length && <p className="px-3 py-2 text-sm text-muted">{emptyText}</p>}
        </div>
      )}
      <span className="sr-only" aria-live="polite">{open ? (options.length ? `${options.length} found` : emptyText) : ""}</span>
    </div>
  );
}
