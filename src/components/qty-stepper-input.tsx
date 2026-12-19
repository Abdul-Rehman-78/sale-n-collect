"use client";

import { cn } from "@/lib/utils";

/** Quantity field without +/- controls: type the number directly. */
export function QtyStepperInput({
  value,
  onChange,
  min = 0,
  compact = false,
  className,
  "aria-label": ariaLabel,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  compact?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-7 overflow-hidden rounded-lg border border-[var(--color-control-border)] bg-transparent",
        className
      )}
    >
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => {
          const next = Number(e.target.value);
          if (!Number.isNaN(next)) onChange(Math.max(min, next));
        }}
        className={cn(
          "min-w-0 flex-1 border-0 bg-transparent text-left text-xs tabular-nums outline-none",
          compact ? "px-1" : "px-1.5"
        )}
        aria-label={ariaLabel}
        autoComplete="off"
      />
    </div>
  );
}
