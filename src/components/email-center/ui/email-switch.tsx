"use client";

import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

export type EmailSwitchProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Required: switches are icon-only, so every one needs an accessible name. */
  "aria-label": string;
  disabled?: boolean;
  /** Shows a spinner on the knob while the change is saving. The switch cannot be clicked meanwhile. */
  pending?: boolean;
  id?: string;
  name?: string;
  className?: string;
};

/**
 * On/off control (forest when on). The button is the 44px touch target below md;
 * the visible track stays h-7 w-12 on every breakpoint. Space and Enter toggle
 * through the native button.
 */
export function EmailSwitch({
  checked,
  onCheckedChange,
  disabled = false,
  pending = false,
  id,
  name,
  className,
  ...rest
}: EmailSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      name={name}
      aria-checked={checked}
      aria-label={rest["aria-label"]}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full md:min-h-0 md:min-w-0",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-block h-7 w-12 shrink-0 rounded-full transition-colors motion-reduce:transition-none",
          checked ? "bg-[var(--color-forest)]" : "bg-[var(--color-ink-3)]"
        )}
      >
        <span
          className={cn(
            "absolute top-1 flex size-5 items-center justify-center rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none",
            checked ? "start-6" : "start-1"
          )}
        >
          {pending ? <Loader2 className="size-3.5 animate-spin text-[var(--color-ink-3)]" aria-hidden /> : null}
        </span>
      </span>
    </button>
  );
}
