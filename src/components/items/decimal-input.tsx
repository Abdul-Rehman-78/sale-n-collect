"use client";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { ITEM_CONTROL } from "./workspace-panel";
const format = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 12 });
/** Keep the edit text intact until blur, including trailing decimal points and fractional prices. */
export function CatalogDecimalInput({ id, label, value, onChange, disabled, invalid, describedBy, blankWhenZero, onPaste, column, maxLength, className }: {
  id: string; label: string; value: number; onChange: (value: number) => void; disabled?: boolean; invalid?: boolean; describedBy?: string;
  /** Show an empty field instead of "0" until the user enters a value. */
  blankWhenZero?: boolean;
  /** Limit the typed length, e.g. 2 for a tax percentage. */
  maxLength?: number;
  /** Extra classes merged onto the field, e.g. a fixed width. */
  className?: string;
  onPaste?: React.ComponentProps<typeof Input>["onPaste"];
  /** Marks this field for desktop left/right column movement on Add Inventory. */
  column?: "rate" | "qty";
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const display =
    draft ?? (blankWhenZero && value === 0 ? "" : format(value));
  return <Input id={id} aria-label={label} aria-invalid={invalid} aria-describedby={describedBy} data-add-inv-col={column} disabled={disabled} type="text" inputMode="decimal" autoComplete="off" className={`${ITEM_CONTROL} tabular-nums ${className ?? ""}`} maxLength={maxLength} value={display}
    onChange={event => {
      const raw = event.target.value.replace(/,/g, "");
      if (!/^\d*\.?\d*$/.test(raw)) return;
      setDraft(event.target.value); const number = Number(raw); if (Number.isFinite(number)) onChange(number);
    }} onBlur={() => setDraft(null)} onPaste={onPaste} />;
}
