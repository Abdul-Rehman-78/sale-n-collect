"use client";

import { useEffect, useState } from "react";
import { formatDigitsWithCommas, formatNumber, parseFormattedNumber } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { limitIntegerDigits } from "@/lib/document-number-limits";

function formatFormattedNumber(value: number, showZero: boolean) {
  if (showZero && value === 0) return "0";
  return formatNumber(value);
}

export function FormattedNumberInput({
  id,
  value,
  onChange,
  className,
  maxDigits = 0,
  placeholder,
  showZero = false,
  allowDecimals = false,
  "aria-label": ariaLabel,
  "data-ltr": dataLtr,
}: {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  className?: string;
  maxDigits?: number;
  placeholder?: string;
  showZero?: boolean;
  /** Accept a decimal point (up to 2 places), e.g. for rates and prices. */
  allowDecimals?: boolean;
  "aria-label"?: string;
  "data-ltr"?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(() => formatFormattedNumber(value, showZero));

  useEffect(() => {
    if (!focused) {
      setText(formatFormattedNumber(value, showZero));
    }
  }, [value, showZero, focused]);

  return (
    <Input
      id={id}
      data-ltr={dataLtr}
      type="text"
      inputMode={allowDecimals ? "decimal" : "numeric"}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={cn("tabular-nums", className)}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        let digits: string;
        if (allowDecimals) {
          const cleaned = e.target.value.replace(/[^\d.]/g, "");
          const dot = cleaned.indexOf(".");
          const whole = (dot === -1 ? cleaned : cleaned.slice(0, dot)).replace(/\D/g, "");
          const limitedWhole = maxDigits > 0 ? limitIntegerDigits(whole, maxDigits) : whole;
          digits = dot === -1 ? limitedWhole : `${limitedWhole || "0"}.${cleaned.slice(dot + 1).replace(/\D/g, "").slice(0, 2)}`;
        } else {
          digits = maxDigits > 0
            ? limitIntegerDigits(e.target.value, maxDigits)
            : e.target.value.replace(/\D/g, "");
        }
        const formatted = formatDigitsWithCommas(digits);
        setText(formatted);
        onChange(parseFormattedNumber(formatted));
      }}
      onBlur={() => {
        const parsed = parseFormattedNumber(text);
        setFocused(false);
        onChange(parsed);
        setText(formatFormattedNumber(parsed, showZero));
      }}
    />
  );
}
