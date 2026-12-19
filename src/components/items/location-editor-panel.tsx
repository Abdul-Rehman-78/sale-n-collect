"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveInventoryLocation } from "@/actions/items-workspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Location } from "@/types/database";
import { WorkspacePanel, ITEM_ACTION, ITEM_CONTROL, SavingLabel } from "./workspace-panel";

export function LocationEditorPanel({ open, location, canEdit, onClose, onSaved, returnFocus }: { open: boolean; location?: Location; canEdit: boolean; onClose: () => void; onSaved?: () => void; returnFocus?: HTMLElement | null }) {
  const [name, setName] = useState(location?.name ?? ""); const [error, setError] = useState(""); const [pending, start] = useTransition();
  function save() {
    if (!name.trim()) { setError("Enter a location name."); return; }
    start(async () => {
      try {
        const result = await saveInventoryLocation({ id: location?.id, name });
        if (!result.ok) { setError(result.message); return; }
        toast.success(location ? "Location updated." : "Location added."); onSaved?.(); onClose();
      } catch (e) { setError(e instanceof Error ? e.message : "Could not save location."); }
    });
  }
  return <WorkspacePanel open={open} returnFocus={returnFocus} title={location ? canEdit ? "Edit location" : "Location details" : "Add location"} description="Inventory location name" dirty={name !== (location?.name ?? "")} pending={pending} onClose={onClose} footer={close => <div className="flex justify-end gap-2"><Button variant="outline" className={ITEM_ACTION} disabled={pending} onClick={close}>{canEdit ? "Cancel" : "Close"}</Button>{canEdit ? <Button type="submit" form="location-form" className={`${ITEM_ACTION} gap-2`} disabled={pending}><SavingLabel pending={pending}>{location ? "Save changes" : "Add location"}</SavingLabel></Button> : null}</div>}>
    <form id="location-form" onSubmit={event => { event.preventDefault(); if (canEdit && !pending) save(); }} className="space-y-5">
      <div className="space-y-2"><label htmlFor="inventory-location-name" className="text-sm font-medium">Location name</label><Input id="inventory-location-name" autoFocus value={name} onChange={event => { setName(event.target.value); setError(""); }} placeholder="e.g. Main warehouse" maxLength={120} disabled={!canEdit || pending} aria-invalid={Boolean(error)} aria-describedby={error ? "location-error" : undefined} className={ITEM_CONTROL} /></div>
      {location?.isDefault ? <p className="text-sm text-muted-foreground">Default inventory location</p> : null}
      {error ? <p role="alert" id="location-error" className="text-sm text-destructive">{error}</p> : null}
    </form>
  </WorkspacePanel>;
}
