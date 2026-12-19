"use client";

import { cn } from "@/lib/utils";

export type ItemTypeFilterValue = "all" | "product" | "service";

/**
 * Compact, centered segmented control that filters items by type (product or service).
 * Matches StockFilterSegment so the toolbars on both pages look the same.
 */
export function ItemTypeFilterSegment({
  value,
  onChange,
  counts,
  className,
}: {
  value: ItemTypeFilterValue;
  onChange: (value: ItemTypeFilterValue) => void;
  counts: Record<ItemTypeFilterValue, number>;
  className?: string;
}) {
  const options: { value: ItemTypeFilterValue; label: string }[] = [
    { value: "all", label: "All types" },
    { value: "product", label: "Products" },
    { value: "service", label: "Services" },
  ];
  const visible = options.filter((option) => option.value !== "service" || counts.service > 0 || value === "service");
  return (
    <div
      role="radiogroup"
      aria-label="Item type"
      className={cn("inline-flex h-11 shrink-0 items-center rounded-full bg-[var(--color-field)] p-0.5", className)}
    >
      {visible.map((option) => (
        <button
          key={option.value}
          type="button"
          // suppressHydrationWarning: form-filler extensions add attributes such as fdprocessedid before hydration.
          suppressHydrationWarning
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium whitespace-nowrap transition-colors",
            value === option.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
          <span className="tabular-nums text-muted-foreground">{counts[option.value]}</span>
        </button>
      ))}
    </div>
  );
}
