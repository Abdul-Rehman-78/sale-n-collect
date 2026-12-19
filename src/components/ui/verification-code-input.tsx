"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function VerificationCodeInput({
  id,
  name,
  value,
  disabled,
  autoFocus = true,
  invalid = false,
  onChange,
}: {
  id: string;
  name?: string;
  value: string;
  disabled?: boolean;
  autoFocus?: boolean;
  invalid?: boolean;
  onChange: (value: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  return (
    <div className="relative" data-slot="verification-code-input">
      <div className="grid grid-cols-6 gap-2" aria-hidden>
        {Array.from({ length: 6 }, (_, index) => {
          const active = focused && value.length === index;
          const filled = Boolean(value[index]);
          return (
            <div
              key={index}
              data-slot="verification-code-cell"
              data-active={active ? "true" : undefined}
              className={cn(
                "flex h-[52px] items-center justify-center rounded-xl border text-lg font-semibold tabular-nums text-[var(--color-ink)]",
                "bg-[var(--color-field)] shadow-[inset_0_0_0_1px_rgb(19_19_19/0.04)]",
                invalid
                  ? "border-destructive shadow-[0_0_0_3px_rgb(179_38_42/0.08)]"
                  : active
                    ? "border-[var(--color-forest)] shadow-[0_0_0_3px_#274b3f1a]"
                    : filled
                      ? "border-[var(--color-ink)]/25"
                      : "border-[var(--border)]",
              )}
            >
              {value[index] ?? ""}
            </div>
          );
        })}
      </div>
      <input
        ref={inputRef}
        id={id}
        name={name}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={value}
        disabled={disabled}
        aria-invalid={invalid}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
        className="absolute inset-0 cursor-text opacity-0 disabled:cursor-not-allowed"
      />
    </div>
  );
}
