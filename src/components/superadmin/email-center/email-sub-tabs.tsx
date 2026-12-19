"use client";

import { useRef, type KeyboardEvent } from "react";
import { nextSegmentIndex } from "@/components/email-center/ui";
import { cn } from "@/lib/utils";

export type EmailSubTabOption = {
  value: string;
  label: string;
};

export type EmailSubTabsProps = {
  value: string;
  options: EmailSubTabOption[];
  onChange: (value: string) => void;
  /** Accessible name for the tablist. */
  ariaLabel: string;
  className?: string;
};

/**
 * Secondary tabs for one organization's sections. Underline style and smaller than the
 * primary segmented control, so the two levels read as different. ARIA tablist with arrow
 * keys, Home and End. Each tab is at least 44px tall on phones.
 */
export function EmailSubTabs({ value, options, onChange, ariaLabel, className }: EmailSubTabsProps) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const tabStopIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const disabled = options.map(() => false);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = nextSegmentIndex({ current: index, key: event.key, disabled, count: options.length });
    if (next === null) return;
    event.preventDefault();
    const target = options[next];
    if (target && target.value !== value) onChange(target.value);
    buttons.current[next]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn("flex min-w-0 max-w-full items-center gap-1 border-b border-[var(--color-border-subtle)]", className)}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`email-subtab-${option.value}`}
            aria-selected={active}
            tabIndex={index === tabStopIndex ? 0 : -1}
            onClick={() => {
              if (!active) onChange(option.value);
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "-mb-px inline-flex h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-9",
              active
                ? "border-[var(--color-ink-solid)] text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
