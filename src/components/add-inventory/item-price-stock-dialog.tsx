"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateItemPricesAndStock } from "@/actions/items-workspace";
import { ErpFormDialog, ErpFormField, ERP_FORM_FIELD } from "@/components/ui/erp-form-dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type PriceStockTarget = {
  id: string;
  name: string;
  saleRate: number;
  purchaseRate: number;
  stockTracked: boolean;
  stockQty: number;
};

const number = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 8 });

/** Edits only the sale rate, purchase rate, and stock of one item. */
export function ItemPriceStockDialog({ item, onClose, onDone }: {
  item: PriceStockTarget | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [saleRate, setSaleRate] = useState("");
  const [purchaseRate, setPurchaseRate] = useState("");
  const [stockTracked, setStockTracked] = useState(false);
  const [stockQty, setStockQty] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [openedFor, setOpenedFor] = useState<string | null>(null);

  // Load the current values each time a different item is opened.
  if (item && openedFor !== item.id) {
    setOpenedFor(item.id);
    setSaleRate(item.saleRate ? String(item.saleRate) : "");
    setPurchaseRate(item.purchaseRate ? String(item.purchaseRate) : "");
    setStockTracked(item.stockTracked);
    setStockQty(item.stockTracked ? String(item.stockQty) : "");
    setError("");
  }
  if (!item && openedFor !== null) setOpenedFor(null);

  const parseRate = (value: string) => (value.trim() === "" ? 0 : Number(value));
  const rateValid = (value: string) => value.trim() === "" || (Number.isFinite(Number(value)) && Number(value) >= 0);
  const stockValid = !stockTracked || (stockQty.trim() !== "" && Number.isFinite(Number(stockQty)) && Number(stockQty) >= 0);
  const valid = rateValid(saleRate) && rateValid(purchaseRate) && stockValid;

  function submit() {
    if (!item || !valid) return;
    start(async () => {
      const result = await updateItemPricesAndStock({
        id: item.id,
        saleRate: parseRate(saleRate),
        purchaseRate: parseRate(purchaseRate),
        stockTracked,
        stockQty: stockTracked ? Number(stockQty) : 0,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success("Prices and stock saved.");
      onDone();
      onClose();
    });
  }

  return (
    <ErpFormDialog
      open={Boolean(item)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={item ? `Prices & stock: ${item.name}` : "Prices & stock"}
      aside={
        <div className="flex flex-col gap-2">
          <p className="break-words text-base font-semibold leading-tight">{item?.name}</p>
          <p className="text-[13px] text-white/80">Only prices and stock change here.</p>
        </div>
      }
      cancelLabel="Cancel"
      submitLabel="Save"
      busyLabel="Saving…"
      busy={pending}
      submitDisabled={!valid}
      onSubmit={submit}
    >
      <div className="space-y-5">
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ErpFormField label="Sale rate · PKR" htmlFor="pstock-sale">
            <Input
              id="pstock-sale"
              data-ltr
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={saleRate}
              disabled={pending}
              onChange={(event) => { setSaleRate(event.target.value); setError(""); }}
              placeholder="0"
              className={cn(ERP_FORM_FIELD, "invoice-amount-ltr ltr-isolate tabular-nums text-start")}
              autoComplete="off"
            />
          </ErpFormField>
          <ErpFormField label="Purchase rate · PKR" htmlFor="pstock-purchase">
            <Input
              id="pstock-purchase"
              data-ltr
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={purchaseRate}
              disabled={pending}
              onChange={(event) => { setPurchaseRate(event.target.value); setError(""); }}
              placeholder="0"
              className={cn(ERP_FORM_FIELD, "invoice-amount-ltr ltr-isolate tabular-nums text-start")}
              autoComplete="off"
            />
          </ErpFormField>
        </div>

        <div className="space-y-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              className="size-4 accent-[#1F5B45]"
              checked={stockTracked}
              disabled={pending}
              onChange={(event) => { setStockTracked(event.target.checked); setError(""); }}
            />
            Track stock for this item
          </label>
          {stockTracked ? (
            <ErpFormField label="Stock on hand" htmlFor="pstock-qty" error={!stockValid ? "Enter a quantity of 0 or more." : undefined}>
              <Input
                id="pstock-qty"
                data-ltr
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={stockQty}
                disabled={pending}
                onChange={(event) => { setStockQty(event.target.value); setError(""); }}
                placeholder="0"
                className={cn(ERP_FORM_FIELD, "invoice-amount-ltr ltr-isolate tabular-nums text-start")}
                autoComplete="off"
              />
            </ErpFormField>
          ) : null}
          {stockTracked && stockValid ? (
            <p className="text-sm text-muted-foreground">
              Stock will be <span className="font-semibold text-foreground tabular-nums">{number(Number(stockQty || 0))}</span>
            </p>
          ) : null}
        </div>
      </div>
    </ErpFormDialog>
  );
}
