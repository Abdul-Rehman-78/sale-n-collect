"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronDown, Package, Plus } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { translateDisplayName } from "@/actions/name-translation";
import { saveCatalogItem, savePendingCatalogItem } from "@/actions/items-workspace";
import { useI18n } from "@/components/language-provider";
import { lookupHsCodeForItemName } from "@/actions/fbr-hs-lookup";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { GeminiMark } from "@/components/ui/gemini-mark";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { validateItemInput, type ItemInput, type ItemFields, type PendingCatalogItem } from "@/lib/items-workspace";
import type { Uom, Location } from "@/types/database";
import { WorkspacePanel, ITEM_ACTION, ITEM_CONTROL, SavingLabel } from "./workspace-panel";
import { CatalogDecimalInput } from "./decimal-input";
import { Checkbox } from "@/components/ui/checkbox";

const fmtPkr = (value: number) => (Number.isFinite(value) ? value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—");

export function ItemEditorPanel({ open, initial, itemId, queuedItem, units, locations, canEdit, onClose, onSaved, returnFocus, inventoryMode = false }: {
  open: boolean; initial: ItemInput; itemId?: string; queuedItem?: PendingCatalogItem; units: Uom[]; locations: Location[]; canEdit: boolean; onClose: () => void; onSaved?: () => void; returnFocus?: HTMLElement | null; inventoryMode?: boolean;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState(initial); const [fields, setFields] = useState<ItemFields>({});
  const [error, setError] = useState(""); const [pending, start] = useTransition(); const [translatePending, startTranslate] = useTransition(); const [optional, setOptional] = useState(false); const [urduOpen, setUrduOpen] = useState(Boolean(initial.nameUr)); const [customTax, setCustomTax] = useState(![0, 5, 10, 18].includes(initial.taxRate));
  const [hsLoading, setHsLoading] = useState(false); const [hsSuggestion, setHsSuggestion] = useState("");
  const hsManual = useRef(Boolean(initial.hsCode)); const lookupVersion = useRef(0);
  const dirty = JSON.stringify(initial) !== JSON.stringify(values);
  const disabled = !canEdit || pending;
  function update<K extends keyof ItemInput>(key: K, value: ItemInput[K]) { setValues(previous => ({ ...previous, [key]: value })); setFields(previous => ({ ...previous, [key]: undefined })); setError(""); }
  useEffect(() => {
    const version = ++lookupVersion.current;
    if (!open || !canEdit || values.name.trim().length < 3) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setHsLoading(true);
      try {
        const result = await lookupHsCodeForItemName(values.name);
        if (cancelled || version !== lookupVersion.current) return;
        const hsCode = result?.hsCode ?? ""; setHsSuggestion(hsCode);
        if (hsCode && !hsManual.current) setValues(previous => ({ ...previous, hsCode }));
      } catch { /* HS is optional; manual entry remains available. */ }
      finally { if (!cancelled && version === lookupVersion.current) setHsLoading(false); }
    }, 450);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [values.name, open, canEdit]);
  const title = queuedItem ? "Review invoice item" : itemId ? canEdit ? "Edit item" : "Item details" : "Add item";
  const fieldId = (key: keyof ItemInput) => `catalog-${key}`;
  function text(key: "name" | "sku" | "barcode" | "hsCode", label: string, placeholder?: string, hsAmber = false) {
    return <div className="space-y-2"><label htmlFor={fieldId(key)} className="block pb-0.5 text-sm font-medium">{label}</label><Input autoFocus={key === "name"} id={fieldId(key)} value={values[key]} placeholder={placeholder} disabled={disabled} aria-invalid={Boolean(fields[key])} aria-describedby={fields[key] ? `${fieldId(key)}-error` : undefined} className={`${ITEM_CONTROL} ${hsAmber ? "border border-[var(--color-warning-ink)]" : ""}`} onChange={event => { if (key === "hsCode") hsManual.current = true; if (key === "name") { setHsLoading(false); setHsSuggestion(""); } update(key, event.target.value); }} />{fieldError(key)}</div>;
  }
  function fieldError(key: keyof ItemInput) { return fields[key] ? <p id={`${fieldId(key)}-error`} className="text-xs text-destructive">{fields[key]}</p> : null; }
  function decimal(key: "saleRate" | "taxRate" | "purchaseRate" | "reorderLevel", label: string) {
    return <div className="space-y-2"><label htmlFor={fieldId(key)} className="block pb-0.5 text-sm font-medium">{label}</label>{key === "saleRate" ? <CatalogDecimalInput id={fieldId(key)} label={label} value={values[key]} onChange={value => update(key, value)} disabled={disabled} invalid={Boolean(fields[key])} describedBy={fields[key] ? `${fieldId(key)}-error` : undefined} className={`${ITEM_CONTROL} w-full text-right font-semibold tabular-nums`} /> : key === "purchaseRate" ? <CatalogDecimalInput id={fieldId(key)} label={label} value={values[key]} onChange={value => update(key, value)} disabled={disabled} invalid={Boolean(fields[key])} describedBy={fields[key] ? `${fieldId(key)}-error` : undefined} className={`${ITEM_CONTROL} w-full text-right font-semibold tabular-nums`} /> : <CatalogDecimalInput id={fieldId(key)} label={label} value={values[key]} onChange={value => update(key, value)} disabled={disabled} invalid={Boolean(fields[key])} describedBy={fields[key] ? `${fieldId(key)}-error` : undefined} />}{fieldError(key)}</div>;
  }
  function handleTranslateUrdu() {
    const source = values.name.trim();
    if (!source) return;
    startTranslate(async () => {
      const result = await translateDisplayName({ sourceText: source, entityKind: "item" });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      update("nameUr", result.text);
    });
  }

  function submit() {
    const result = validateItemInput(values);
    if (!result.ok) { setFields(result.fields); if (Object.keys(result.fields).some(key => ["barcode", "reorderLevel", "locationId"].includes(key))) setOptional(true); return; }
    start(async () => {
      try {
        const saved = queuedItem ? await savePendingCatalogItem(queuedItem.id, queuedItem.revision, result.values) : await saveCatalogItem(result.values, itemId);
        if (!saved.ok) { setFields(saved.fields ?? {}); setError(saved.message); if (saved.fields?.barcode || saved.fields?.locationId) setOptional(true); return; }
        toast.success(queuedItem ? "Review saved. Select this item to add it to the catalog." : itemId ? "Item updated." : "Item added."); onSaved?.(); onClose();
      } catch (e) { setError(e instanceof Error ? e.message : "Could not save item."); }
    });
  }
  const SECTION = "text-xs font-bold uppercase tracking-wider text-muted-foreground";
  const margin = values.saleRate - values.purchaseRate; const marginPct = values.saleRate > 0 ? (margin / values.saleRate) * 100 : 0;
  const noMargin = values.purchaseRate > 0 && margin <= 0;
  const hsMissing = !values.hsCode.trim();
  return <WorkspacePanel open={open} returnFocus={returnFocus} title={itemId && values.name.trim() ? values.name.trim() : title} icon={<Package className="size-5" aria-hidden />} subtitle={<>{title}{values.sku ? ` · ${values.sku}` : ""}{hsMissing ? <span className="rounded-full bg-[var(--color-warning-ink)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--color-warning-ink)]">HS code missing</span> : null}</>} description="Item identity, pricing, tax and inventory details" dirty={dirty} pending={pending} centered={inventoryMode} compact={inventoryMode} onClose={onClose} footer={close => <div className="flex items-center justify-end gap-3">{canEdit && dirty ? <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-2 rounded-full bg-amber-500" aria-hidden />Unsaved changes</span> : null}<Button variant="outline" type="button" className={ITEM_ACTION} disabled={pending} onClick={close}>{canEdit ? "Cancel" : "Close"}</Button>{canEdit ? <Button type="submit" form="catalog-item-form" className={`${ITEM_ACTION} gap-2`} disabled={pending}><SavingLabel pending={pending}>{queuedItem ? "Save review" : itemId ? "Save changes" : "Add item"}</SavingLabel></Button> : null}</div>}>
    <form id="catalog-item-form" onSubmit={event => { event.preventDefault(); if (canEdit && !pending) submit(); }} className="space-y-5">
      {queuedItem ? <p className="rounded-xl bg-accent px-4 py-3 text-sm text-accent-foreground">Review the details, then add this item from the pending list.</p> : null}
      <section className="space-y-3" aria-labelledby="item-sec-basics">
        <h3 id="item-sec-basics" className={SECTION}>Basics</h3>
        {text("name", "Item name", "e.g. Stainless steel pipe")}
        <div className="grid grid-cols-2 items-start gap-3">
          <div className="min-w-0 space-y-2"><span className="block pb-0.5 text-sm font-medium">Type</span><div role="radiogroup" aria-label="Item type" className="grid grid-cols-2 gap-1 rounded-[14px] bg-[var(--color-field)] p-1">{(["product", "service"] as const).map(kind => <button key={kind} type="button" role="radio" aria-checked={values.itemType === kind} disabled={disabled} onClick={() => update("itemType", kind)} className={`min-h-9 rounded-[11px] px-2 text-sm font-semibold transition-all disabled:opacity-50 ${values.itemType === kind ? "bg-card text-[#1F5B45] shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{kind === "product" ? "Product" : "Service"}</button>)}</div></div>
          <div className="min-w-0">{text("sku", "Item code", itemId ? undefined : "Auto-generated")}</div>
        </div>
        {urduOpen ? <div className="space-y-2">
          <label htmlFor={fieldId("nameUr")} className="block pb-0.5 text-sm font-medium">{t("master.nameUr")}</label>
          <div className="flex gap-2">
            <Input id={fieldId("nameUr")} dir="auto" value={values.nameUr ?? ""} disabled={disabled} aria-invalid={Boolean(fields.nameUr)} aria-describedby={fields.nameUr ? `${fieldId("nameUr")}-error` : undefined} className={`${ITEM_CONTROL} min-w-0 flex-1`} onChange={event => update("nameUr", event.target.value)} />
            <Button type="button" variant="outline" className={`${ITEM_ACTION} shrink-0 gap-1.5`} disabled={disabled || !values.name.trim() || translatePending} onClick={handleTranslateUrdu}>{translatePending ? <Spinner className="size-4" aria-hidden /> : null}{t("master.translateUrdu")}</Button>
          </div>
          {fieldError("nameUr")}
        </div> : <button type="button" disabled={disabled} onClick={() => setUrduOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#1F5B45] disabled:opacity-50"><Plus className="size-4" aria-hidden />Add Urdu name (optional)</button>}
      </section>
      <section className="space-y-3 border-t border-[var(--color-border-subtle)] pt-4" aria-labelledby="item-sec-fbr">
        <h3 id="item-sec-fbr" className={SECTION}>FBR and tax</h3>
        <div className="grid grid-cols-2 items-start gap-3">
          <div className="min-w-0">{text("hsCode", "HS code", "e.g. 8528.5200", hsMissing)}</div>
          <div className="min-w-0 space-y-2"><label htmlFor="catalog-uomId" className="block pb-0.5 text-sm font-medium">Unit of measure</label><ErpDropdown id="catalog-uomId" value={values.uomId} aria-label="Unit of measure" aria-invalid={Boolean(fields.uomId)} aria-describedby={fields.uomId ? "catalog-uomId-error" : undefined} options={units.map(unit => ({ value: unit.id, label: `${unit.name} (${unit.code})` }))} onChange={value => update("uomId", value)} placeholder="Choose a unit" disabled={disabled} className={`${ITEM_CONTROL} w-full`} matchTriggerWidth />{fieldError("uomId")}</div>
        </div>
        {hsLoading ? <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Spinner className="size-3" />Finding an HS code…</p> : hsSuggestion && hsSuggestion !== values.hsCode ? <div className="flex items-center gap-3 rounded-2xl border border-[#E1E1F0] bg-card bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.14),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.10),transparent_60%)] px-3.5 py-2.5 dark:border-border/80 dark:bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.18),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.12),transparent_60%)]"><GeminiMark className="size-5 shrink-0" /><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-foreground">Suggested: {hsSuggestion}</p><p className="text-xs text-muted-foreground">Matched from the item name using the FBR HS reference.</p></div><Button type="button" className="min-h-10 rounded-xl px-3 text-xs" disabled={disabled} onClick={() => { hsManual.current = true; update("hsCode", hsSuggestion); }}>Use code</Button></div> : null}
        {!units.length ? <p className="text-xs text-destructive">No units are configured for this company. Ask an administrator to add one.</p> : null}
        <div className="space-y-2">
          <label htmlFor={fieldId("taxRate")} className="block pb-0.5 text-sm font-medium">Sales tax rate</label>
          <div role="group" aria-label="Sales tax rate" className="grid grid-cols-5 gap-2">{[0, 5, 10, 18].map(rate => { const on = !customTax && values.taxRate === rate; return <button key={rate} type="button" aria-pressed={on} disabled={disabled} onClick={() => { setCustomTax(false); update("taxRate", rate); }} className={`min-h-10 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-50 ${on ? "border-[#1F5B45] bg-[#EAF3EE] text-[#123B2B] dark:bg-[var(--color-field)] dark:text-foreground" : "border-[var(--color-border-subtle)] text-foreground hover:bg-[var(--color-field)]"}`}>{rate}%</button>; })}<button type="button" aria-pressed={customTax} disabled={disabled} onClick={() => setCustomTax(true)} className={`min-h-10 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-50 ${customTax ? "border-[#1F5B45] bg-[#EAF3EE] text-[#123B2B] dark:bg-[var(--color-field)] dark:text-foreground" : "border-[var(--color-border-subtle)] text-foreground hover:bg-[var(--color-field)]"}`}>Custom</button></div>
          {customTax ? <CatalogDecimalInput id={fieldId("taxRate")} label="Custom tax %" value={values.taxRate} onChange={value => update("taxRate", value)} disabled={disabled} invalid={Boolean(fields.taxRate)} describedBy={fields.taxRate ? `${fieldId("taxRate")}-error` : undefined} maxLength={3} className={`${ITEM_CONTROL} w-full text-right tabular-nums`} /> : null}
          {fieldError("taxRate")}
        </div>
      </section>
      <section className="space-y-3 border-t border-[var(--color-border-subtle)] pt-4" aria-labelledby="item-sec-pricing">
        <h3 id="item-sec-pricing" className={SECTION}>Pricing</h3>
        <div className="grid grid-cols-2 items-start gap-3"><div className="min-w-0">{decimal("saleRate", "Sale rate (PKR)")}</div><div className="min-w-0">{decimal("purchaseRate", "Purchase rate (PKR)")}</div></div>
        <div role="group" aria-label="Price preview" aria-live="polite" className="grid gap-2 rounded-2xl bg-[#EEF4F0] px-4 py-3 text-sm tabular-nums text-[#3A3832] dark:bg-[var(--color-field)] dark:text-foreground">
          <div className="flex justify-between gap-3"><span>Sale rate</span><span>Rs {fmtPkr(values.saleRate)}</span></div>
          <div className="flex justify-between gap-3"><span>Sales tax ({values.taxRate}%)</span><span>Rs {fmtPkr(values.saleRate * values.taxRate / 100)}</span></div>
          <div className="flex justify-between gap-3 border-t border-dashed border-[#B9CCC1] pt-2 text-base font-bold text-[#173F30] dark:text-foreground"><span>Customer pays</span><span>Rs {fmtPkr(values.saleRate * (1 + values.taxRate / 100))}</span></div>
          {values.purchaseRate > 0 ? <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs"><span className="text-muted-foreground">Margin per unit: Rs {fmtPkr(margin)} ({marginPct.toFixed(1)}%)</span>{noMargin ? <span className="rounded-full bg-[var(--color-warning-ink)]/10 px-2.5 py-1 font-semibold text-[var(--color-warning-ink)]">{margin === 0 ? "Purchase rate equals sale rate" : "Selling below purchase rate"}</span> : null}</div> : null}
        </div>
      </section>
      {values.itemType === "product" ? <section className="space-y-3 border-t border-[var(--color-border-subtle)] pt-4" aria-labelledby="item-sec-stock">
        <h3 id="item-sec-stock" className={SECTION}>Stock</h3>
        <label className="flex min-h-11 cursor-pointer items-start gap-3"><Checkbox checked={values.qtyPricingEnabled} disabled={disabled} onCheckedChange={checked => update("qtyPricingEnabled", Boolean(checked))} className="mt-0.5" /><span><span className="block text-sm font-medium">Track stock for this item</span><span className="block text-xs text-muted-foreground">Invoices show how many are left. Stock is not deducted on posting yet.</span></span></label>
        {values.qtyPricingEnabled ? <div className="max-w-xs space-y-2"><label htmlFor="catalog-qtyPricingQty" className="block pb-0.5 text-sm font-medium">Quantity on hand</label><CatalogDecimalInput id="catalog-qtyPricingQty" label="Quantity on hand" value={values.qtyPricingQty} onChange={value => update("qtyPricingQty", value)} disabled={disabled} invalid={Boolean(fields.qtyPricingQty)} describedBy={fields.qtyPricingQty ? "catalog-qtyPricingQty-error" : undefined} />{fieldError("qtyPricingQty")}</div> : null}
      </section> : null}
      <section className="border-t border-[var(--color-border-subtle)] pt-4">
        <button type="button" aria-expanded={optional} aria-controls="catalog-optional-fields" onClick={() => setOptional(value => !value)} className="flex min-h-11 w-full cursor-pointer items-center justify-between text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">More details <ChevronDown className={`size-4 transition-transform motion-reduce:transition-none ${optional ? "rotate-180" : ""}`} /></button>
        {optional ? <div id="catalog-optional-fields" className="mt-4 space-y-5"><div className="grid grid-cols-2 items-start gap-3"><div className="min-w-0">{text("barcode", "Barcode")}</div><div className="min-w-0">{decimal("reorderLevel", "Reorder level")}</div></div><div className="min-w-0 space-y-2"><label htmlFor="catalog-locationId" className="text-sm font-medium">Location</label><ErpDropdown id="catalog-locationId" value={values.locationId ?? ""} aria-label="Item location" options={[{ value: "", label: "Unassigned" }, ...locations.map(location => ({ value: location.id, label: location.name }))]} onChange={value => update("locationId", value || null)} disabled={disabled} className={ITEM_CONTROL} matchTriggerWidth />{fieldError("locationId")}</div></div> : null}
      </section>
      {error ? <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
    </form>
  </WorkspacePanel>;
}
