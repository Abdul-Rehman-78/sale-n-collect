"use client";

import { cn } from "@/lib/utils";

export type StockFilterValue = "all" | "tracked" | "untracked";

const OPTIONS: { value: StockFilterValue; label: string }[] = [
  { value: "all", label: "Any stock" },
  { value: "tracked", label: "Tracked" },
  { value: "untracked", label: "Not tracked" },
];

/**
 * Compact, centered segmented control that filters items by whether their stock is tracked.
 * Used on the Add/Edit Inventory and Items/Products pages so both toolbars match.
 */
export function StockFilterSegment({
  value,
  onChange,
  className,
}: {
  value: StockFilterValue;
  onChange: (value: StockFilterValue) => void;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Stock tracking"
      className={cn("inline-flex h-9 shrink-0 items-center rounded-full bg-[var(--color-field)] p-0.5", className)}
    >
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          // suppressHydrationWarning: form-filler extensions add attributes such as fdprocessedid before hydration.
          suppressHydrationWarning
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "inline-flex h-8 items-center justify-center rounded-full px-3 text-xs font-medium whitespace-nowrap transition-colors",
            value === option.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
