"use client";

import { useRef, type KeyboardEvent } from "react";
import { ERP_SEGMENT_STRIP, erpSegmentButtonClass } from "@/lib/erp-pill-styles";
import { cn } from "@/lib/utils";
import { nextSegmentIndex, type SegmentDirection } from "./segment-keyboard";

export type EmailSegmentOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type EmailSegmentedControlProps = {
  value: string;
  options: EmailSegmentOption[];
  onChange: (value: string) => void;
  /** Accessible name for the tablist. */
  ariaLabel: string;
  size?: "default";
  /** Reading direction, used to swap ArrowLeft and ArrowRight in RTL locales. */
  dir?: SegmentDirection;
  className?: string;
};

/**
 * Segmented tabs (ARIA tablist). Arrow keys, Home and End move and select.
 * Every tab is at least 44px tall. Wraps onto a second line when it does not fit, so every tab stays visible.
 */
export function EmailSegmentedControl({
  value,
  options,
  onChange,
  ariaLabel,
  dir = "ltr",
  className,
}: EmailSegmentedControlProps) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const disabled = options.map((option) => Boolean(option.disabled));

  // The selected tab is the single tab stop. When nothing matches, the first enabled tab is.
  const tabStopIndex =
    selectedIndex >= 0 && !disabled[selectedIndex]
      ? selectedIndex
      : Math.max(0, disabled.findIndex((isDisabled) => !isDisabled));

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = nextSegmentIndex({
      current: index,
      key: event.key,
      disabled,
      count: options.length,
      dir,
    });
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
      dir={dir}
      className={cn(
        ERP_SEGMENT_STRIP,
        "max-w-full flex-wrap",
        className
      )}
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
            id={`email-segment-${option.value}`}
            aria-selected={active}
            tabIndex={index === tabStopIndex ? 0 : -1}
            disabled={option.disabled}
            onClick={() => {
              if (!active) onChange(option.value);
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={erpSegmentButtonClass(active, "shrink-0 whitespace-nowrap disabled:opacity-50")}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
