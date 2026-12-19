"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { normalizeImportNumberText } from "@/lib/purchase-import/number-text";
import { cn } from "@/lib/utils";

const format = (value: number) => value.toLocaleString("en-PK", { maximumFractionDigits: 8 });

export function ImportNumberInput({ value, onChange, label, id, className, disabled = false }: {
  value: number; onChange: (value: number) => void; label: string; id?: string; className?: string; disabled?: boolean;
}) {
  const [text, setText] = useState(format(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(format(value)); }, [value]);
  return <Input id={id} aria-label={label} inputMode="decimal" autoComplete="off" disabled={disabled} className={cn("h-10 min-w-0 rounded-xl px-2.5 text-sm tabular-nums", className)} value={text}
    onFocus={() => { focused.current = true; }}
    onChange={(event) => {
      const shown = normalizeImportNumberText(event.target.value);
      const raw = shown.replace(/,/g, "");
      if (!/^\d*\.?\d*$/.test(raw)) return;
      setText(shown);
      const next = Number(raw);
      if (Number.isFinite(next)) onChange(next);
    }}
    onBlur={() => { focused.current = false; setText(format(value)); }} />;
}

/** Quantity field without +/- controls: type the number directly. */
export function ImportQuantityInput({ value, onChange, label, disabled }: { value: number; onChange: (value: number) => void; label: string; disabled?: boolean }) {
  return <ImportNumberInput value={value} onChange={onChange} label={label} disabled={disabled} className="px-1.5 text-center" />;
}
