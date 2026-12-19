"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { bulkPatchCatalogItems } from "@/actions/items-workspace";
import type { Uom } from "@/types/database";
import { ITEM_ACTION, ITEM_CONTROL, SavingLabel } from "./workspace-panel";

export type BulkSetField = "hsCode" | "uomId";

/** Set one HS code or one unit on every selected item. */
export function BulkSetDialog({ field, ids, units, onClose, onDone }: { field: BulkSetField; ids: string[]; units: Uom[]; onClose: () => void; onDone: () => void }) {
  const [value, setValue] = useState(field === "uomId" ? units[0]?.id ?? "" : "");
  const [error, setError] = useState(""); const [pending, start] = useTransition();
  const label = field === "hsCode" ? "HS code" : "Unit of measure";
  function apply() {
    const trimmed = value.trim();
    if (!trimmed) { setError(field === "hsCode" ? "Enter an HS code like 8528.5200." : "Choose a unit."); return; }
    start(async () => {
      const result = await bulkPatchCatalogItems(ids.map(id => ({ id, [field]: trimmed })));
      if (!result.ok) { setError(result.message); return; }
      toast.success(`${result.data.count} item${result.data.count === 1 ? "" : "s"} updated.`); onDone(); onClose();
    });
  }
  return <Dialog open onOpenChange={next => { if (!next && !pending) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogTitle className="text-lg font-semibold">Set {label.toLowerCase()}</DialogTitle>
      <DialogDescription>Applies to {ids.length.toLocaleString()} selected {ids.length === 1 ? "item" : "items"}. Existing invoices are not changed.</DialogDescription>
      <div className="space-y-2 pt-2">
        <label htmlFor="bulk-set-value" className="block text-sm font-medium">{label}</label>
        {field === "hsCode"
          ? <Input id="bulk-set-value" autoFocus inputMode="decimal" placeholder="e.g. 8528.5200" value={value} disabled={pending} className={ITEM_CONTROL} aria-invalid={Boolean(error)} onChange={event => { setValue(event.target.value); setError(""); }} />
          : <ErpDropdown id="bulk-set-value" value={value} aria-label="Unit of measure" options={units.map(unit => ({ value: unit.id, label: `${unit.name} (${unit.code})` }))} onChange={next => { setValue(next); setError(""); }} disabled={pending} className={`${ITEM_CONTROL} w-full`} matchTriggerWidth />}
        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
      </div>
      <div className="flex justify-end gap-2 pt-4">
        <Button type="button" variant="outline" className={ITEM_ACTION} disabled={pending} onClick={onClose}>Cancel</Button>
        <Button type="button" className={`${ITEM_ACTION} gap-2`} disabled={pending} onClick={apply}><SavingLabel pending={pending}>Apply</SavingLabel></Button>
      </div>
    </DialogContent>
  </Dialog>;
}
