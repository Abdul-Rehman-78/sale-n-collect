"use client";

import { erpSegmentButtonClass, ERP_SEGMENT_STRIP } from "@/lib/erp-pill-styles";
import { cn } from "@/lib/utils";

export type PeriodPillOption<T extends string> = { value: T; label: string };

/**
 * Rounded segmented pill used in the app header for period switching.
 * Shared by the dashboard (Daily / Weekly / Monthly) and Insights (Month / Quarter / YTD / Custom)
 * so both render with identical styling.
 */
export function PeriodPillToggle<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  buttonClassName,
}: {
  options: PeriodPillOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  buttonClassName?: string;
}) {
  return (
    <div
      className={cn(
        ERP_SEGMENT_STRIP,
        "relative inline-grid shrink-0 max-md:mx-auto",
        className
      )}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((item) => {
        const active = value === item.value;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.value)}
            className={erpSegmentButtonClass(active, cn("w-full sm:px-4 md:text-sm", buttonClassName))}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
