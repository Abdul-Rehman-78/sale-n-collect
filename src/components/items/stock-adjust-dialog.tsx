"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { adjustCatalogItemStock } from "@/actions/items-workspace";
import { ErpFormDialog, ErpFormField, ERP_FORM_FIELD } from "@/components/ui/erp-form-dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Mode = "add" | "remove" | "set";
const MODES: { value: Mode; label: string }[] = [
  { value: "add", label: "Add stock" },
  { value: "remove", label: "Remove stock" },
  { value: "set", label: "Set count" },
];

const number = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 8 });

export function StockAdjustDialog({ item, onClose, onDone }: {
  item: { id: string; name: string; qty: number } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<Mode>("add");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const quantity = Number(amount);
  const valid = amount.trim() !== "" && Number.isFinite(quantity) && quantity >= 0;
  const current = item?.qty ?? 0;
  const next = !valid ? current : mode === "add" ? current + quantity : mode === "remove" ? current - quantity : quantity;
  const tooMany = valid && next < 0;

  function reset() {
    setMode("add");
    setAmount("");
    setError("");
  }

  function submit() {
    if (!item || !valid || tooMany) return;
    start(async () => {
      const result = await adjustCatalogItemStock({ id: item.id, mode, quantity });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success(`Stock updated to ${number(result.data.qty)}.`);
      onDone();
      reset();
      onClose();
    });
  }

  return (
    <ErpFormDialog
      open={Boolean(item)}
      onOpenChange={(open) => {
        if (!open) {
          reset();
          onClose();
        }
      }}
      title={item ? `Stock: ${item.name}` : "Stock"}
      aside={
        <div className="flex flex-col gap-2">
          <p className="break-words text-base font-semibold leading-tight">{item?.name}</p>
          <p className="text-[30px] font-semibold tracking-tight tabular-nums" dir="ltr">{number(current)}</p>
          <p className="text-[13px] text-white/80">in stock now</p>
        </div>
      }
      cancelLabel="Cancel"
      submitLabel="Save stock"
      busyLabel="Saving…"
      busy={pending}
      submitDisabled={!valid || tooMany}
      onSubmit={submit}
    >
      <div className="space-y-5">
        <div role="radiogroup" aria-label="Stock change" className="grid grid-cols-3 gap-1 rounded-[14px] bg-[var(--color-field)] p-1">
          {MODES.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={mode === option.value}
              disabled={pending}
              onClick={() => {
                setMode(option.value);
                setError("");
              }}
              className={cn(
                "min-h-10 rounded-[11px] px-2 text-sm font-semibold transition-all disabled:opacity-50",
                mode === option.value ? "bg-card text-[#1F5B45] shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>

        <p className="text-sm text-muted-foreground">
          In stock now: <span className="font-semibold text-foreground tabular-nums">{number(current)}</span>
        </p>

        <ErpFormField label={mode === "set" ? "New count" : mode === "add" ? "Quantity to add" : "Quantity to remove"} htmlFor="stock-amount" error={error || (tooMany ? `Only ${number(current)} in stock.` : undefined)}>
          <Input
            id="stock-amount"
            data-ltr
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={amount}
            disabled={pending}
            onChange={(event) => {
              setAmount(event.target.value);
              setError("");
            }}
            placeholder="0"
            className={cn(ERP_FORM_FIELD, "invoice-amount-ltr ltr-isolate tabular-nums text-start")}
            autoComplete="off"
          />
        </ErpFormField>

        {valid && !tooMany ? (
          <p className="text-sm text-muted-foreground">
            Stock will be <span className="font-semibold text-foreground tabular-nums">{number(next)}</span>
          </p>
        ) : null}
      </div>
    </ErpFormDialog>
  );
}
