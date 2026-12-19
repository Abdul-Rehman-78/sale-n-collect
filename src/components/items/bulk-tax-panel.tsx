"use client";
import { useState, useTransition } from "react";
import { ArrowRight } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { previewBulkTaxUpdate, applyBulkTaxUpdate, type BulkTaxPreview } from "@/actions/items-workspace";
import { Button } from "@/components/ui/button";
import { WorkspacePanel, ITEM_ACTION } from "./workspace-panel";
import { CatalogDecimalInput } from "./decimal-input";

export function BulkTaxPanel({ open, selectedIds, canApply, onClose, onSaved, returnFocus }: { open: boolean; selectedIds: string[]; canApply: boolean; onClose: () => void; onSaved?: () => void; returnFocus?: HTMLElement | null }) {
  const [scope, setScope] = useState<"selected" | "all">(selectedIds.length ? "selected" : "all");
  const [taxRate, setTaxRate] = useState(18); const [preview, setPreview] = useState<BulkTaxPreview | null>(null); const [error, setError] = useState("");
  const [pending, start] = useTransition();
  function prepare() {
    start(async () => {
      try { const result = await previewBulkTaxUpdate({ scope, ids: selectedIds, taxRate }); if (!result.ok) { setError(result.message); return; } setPreview(result.data); setError(""); }
      catch (e) { setError(e instanceof Error ? e.message : "Could not preview update."); }
    });
  }
  function apply() {
    if (!preview) return;
    start(async () => {
      try { const result = await applyBulkTaxUpdate(preview.token); if (!result.ok) { setError(result.message); return; } toast.success(`Tax updated on ${result.data.count.toLocaleString()} item(s).`); onSaved?.(); onClose(); }
      catch (e) { setError(e instanceof Error ? e.message : "Could not update tax."); }
    });
  }
  return <WorkspacePanel open={open} returnFocus={returnFocus} title="Bulk tax update" description="Preview and update catalog tax percentages" pending={pending} onClose={onClose} footer={close => <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" className={ITEM_ACTION} disabled={pending} onClick={preview ? () => { setPreview(null); setError(""); } : close}>{preview ? "Back" : "Cancel"}</Button><Button className={`${ITEM_ACTION} gap-2`} disabled={pending || Boolean(preview && !canApply)} onClick={preview ? apply : prepare}>{pending ? <Spinner className="size-4" /> : null}{pending ? "Please wait…" : preview ? "Apply tax update" : "Preview update"}</Button></div>}>
    <div className="space-y-6">
      {!canApply ? <p className="rounded-xl bg-[var(--color-field)] p-3 text-sm text-muted-foreground">You have read-only access to bulk tax updates.</p> : null}
      {preview ? <>
        <div className="rounded-2xl bg-accent p-5 text-accent-foreground"><p className="text-xs font-medium uppercase tracking-wide">Ready to apply</p><p className="mt-2 text-3xl font-semibold tabular-nums">{preview.taxRate}%</p><p className="mt-2 text-sm">New tax percentage for <strong>{preview.count.toLocaleString()} catalog items</strong></p></div>
        <div><h3 className="mb-3 text-sm font-semibold">Changes</h3><div className="divide-y divide-[var(--color-border-subtle)]">{preview.currentRates.map(rate => <div key={rate.taxRate} className="flex items-center justify-between gap-4 py-3 text-sm"><span className="text-muted-foreground">{rate.count.toLocaleString()} item(s)</span><span className="flex items-center gap-3 font-medium tabular-nums">{rate.taxRate}% <ArrowRight className="size-4 text-muted-foreground" /> {preview.taxRate}%</span></div>)}</div></div>
        <p className="text-xs leading-relaxed text-muted-foreground">Applies to the items counted in this preview. Existing invoice amounts stay as issued.</p>
      </> : <>
        <fieldset className="space-y-3"><legend className="mb-3 text-sm font-semibold">Update scope</legend>{(["selected", "all"] as const).map(value => <label key={value} className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border p-4 ${scope === value ? "border-[var(--color-violet-deep)] bg-[var(--color-violet-soft)]/30" : "border-[var(--color-border-subtle)]"} ${value === "selected" && !selectedIds.length ? "opacity-50" : ""}`}><input type="radio" name="tax-scope" value={value} checked={scope === value} disabled={pending || value === "selected" && !selectedIds.length} onChange={() => { setScope(value); setError(""); }} className="mt-0.5 size-4 accent-[var(--color-ink)]" /><span><span className="block text-sm font-medium">{value === "selected" ? `Selected items (${selectedIds.length})` : "Entire catalog"}</span><span className="mt-1 block text-xs text-muted-foreground">{value === "selected" ? "Only items selected in the catalog." : "Includes items outside the current filters."}</span></span></label>)}</fieldset>
        <div className="space-y-2"><label htmlFor="bulk-tax-rate" className="text-sm font-medium">New tax percentage</label><CatalogDecimalInput id="bulk-tax-rate" label="New tax percentage" value={taxRate} onChange={value => { setTaxRate(value); setError(""); }} disabled={pending || !canApply} invalid={Boolean(error)} /></div>
      </>}
      {error ? <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
    </div>
  </WorkspacePanel>;
}
