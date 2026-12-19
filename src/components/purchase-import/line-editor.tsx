"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { ItemLineCombobox } from "@/components/item-line-combobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CUSTOM_ITEM_ID } from "@/lib/documents";
import { importMoney } from "./format";
import { catalogSuggestionsForLine } from "@/lib/purchase-import/review-suggestions";
import type { ExtractedPurchaseDocument, Item, PurchaseImportReviewLine } from "@/types/database";
import type { CatalogItemRecord } from "@/lib/catalog-item-utils";
import { ImportNumberInput, ImportQuantityInput } from "./number-input";

export function ImportLineEditor({ lines, lineKeys, items, source, documentType, disabled, onChange, onSelectItem, onItemCreated, onAdd, onRemove }: {
  lines: PurchaseImportReviewLine[]; lineKeys: string[]; items: Item[]; source: ExtractedPurchaseDocument | null; documentType: string; disabled: boolean;
  onChange: (index: number, patch: Partial<PurchaseImportReviewLine>) => void;
  onSelectItem: (index: number, itemId: string) => void; onItemCreated: (index: number, item: CatalogItemRecord) => void;
  onAdd: () => void; onRemove: (index: number) => void;
}) {
  return <section id="import-lines" className="@container/import-lines scroll-mt-4 overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card" aria-labelledby="lines-heading">
    <div className="flex items-center justify-between gap-3 px-5 py-4"><h2 id="lines-heading" className="text-base font-medium">Line items <span className="ml-1 text-sm font-normal text-muted-foreground">{lines.length}</span></h2>{!disabled ? <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={onAdd}><Plus className="size-4" />Add line</Button> : null}</div>
    {!lines.length ? <div className="px-5 py-8 text-center"><p className="text-sm text-muted-foreground">No line items yet. Add a line to complete this review.</p>{!disabled ? <Button type="button" variant="outline" className="mt-3" onClick={onAdd}><Plus className="size-4" />Add first line</Button> : null}</div> : null}
    {lines.map((line, index) => {
      const original = line.sourceLineIndex == null ? undefined : source?.lines[line.sourceLineIndex];
      const suggestions = catalogSuggestionsForLine(original || line, items);
      const label = line.itemCode ? `${line.itemCode} · ${line.description}` : line.description;
      return <fieldset disabled={disabled} key={lineKeys[index]} id={`import-line-${index}`} className="min-w-0 scroll-mt-4 border-t border-[var(--color-border-subtle)] px-5 py-4">
        <legend className="sr-only">Line {index + 1}</legend>
        <div className="import-line-grid">
          <div className="import-line-description min-w-0"><div className="mb-2 flex min-h-8 items-center justify-between gap-3"><span className="text-xs font-medium text-muted-foreground">Line {index + 1} · Item / description</span>{!disabled ? <Button type="button" size="icon" variant="ghost" className="size-10 -mr-2 text-muted-foreground hover:text-destructive" aria-label={`Remove line ${index + 1}`} onClick={() => onRemove(index)}><Trash2 className="size-4" /></Button> : null}</div><ItemLineCombobox value={label} items={items} disabled={disabled} multiline aria-label={`Line ${index + 1} description`} placeholder="Type or select an item" enableQuickAdd={!disabled} documentContext={{ type: documentType }} defaultTaxRate={line.taxRate} defaultHsCode={line.hsCode} defaultSaleRate={line.rate} onItemCreated={(item) => onItemCreated(index, item)} onSelectItem={(itemId) => onSelectItem(index, itemId)} onDescriptionChange={(value) => {
            const split = value.indexOf(" · ");
            onChange(index, { itemId: CUSTOM_ITEM_ID, itemCode: split < 0 ? "" : value.slice(0, split).trim(), description: split < 0 ? value : value.slice(split + 3) });
          }} /></div>
          <label className="min-w-0"><span className="import-line-label mb-1 block text-xs text-muted-foreground">Qty</span><ImportQuantityInput value={line.qty} onChange={(qty) => onChange(index, { qty })} label={`quantity line ${index + 1}`} disabled={disabled} /></label>
          <label className="min-w-0"><span className="import-line-label mb-1 block text-xs text-muted-foreground">Rate</span><ImportNumberInput value={line.rate} onChange={(rate) => onChange(index, { rate })} label={`Rate line ${index + 1}`} disabled={disabled} /></label>
          <label className="min-w-0"><span className="import-line-label mb-1 block text-xs text-muted-foreground">Tax %</span><ImportNumberInput value={line.taxRate} onChange={(taxRate) => onChange(index, { taxRate })} label={`Tax percentage line ${index + 1}`} disabled={disabled} /></label>
          <div className="flex min-w-0 flex-col justify-center text-right"><span className="import-line-label mb-1 text-xs text-muted-foreground">Value ex ST</span><output className="break-words text-sm font-medium tabular-nums">{importMoney(line.qty * line.rate)}</output></div>
        </div>
        {!disabled && !line.itemId && suggestions.length ? <div className="mt-2 flex flex-wrap gap-1">{suggestions.map((match) => <button key={match.id} type="button" onClick={() => onSelectItem(index, match.id)} className="min-h-10 rounded-xl bg-[var(--color-violet-soft)]/30 px-3 py-2 text-xs hover:font-semibold">Match {match.sku} · {match.reason}</button>)}</div> : null}
        <details className="group mt-2"><summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><ChevronDown className="size-3.5 transition-transform group-open:rotate-180 motion-reduce:transition-none" />HS code, UOM and source details</summary><div className="grid gap-3 rounded-xl bg-[var(--color-field)] p-3 sm:grid-cols-2">
          <label className="text-xs text-muted-foreground">HS code<Input className="mt-1 h-10 rounded-xl" aria-label={`HS code line ${index + 1}`} inputMode="decimal" value={line.hsCode} onChange={(event) => onChange(index, { hsCode: event.target.value })} /></label>
          <label className="text-xs text-muted-foreground">UOM<Input className="mt-1 h-10 rounded-xl" aria-label={`UOM line ${index + 1}`} value={line.uomCode} onChange={(event) => onChange(index, { uomCode: event.target.value })} /></label>
          {original ? <div className="text-xs sm:col-span-2"><p className="mb-1 text-muted-foreground">Original line on PDF</p><p>{original.itemCode ? `${original.itemCode} · ` : ""}{original.description}</p><p className="mt-1 text-muted-foreground">Qty {original.qty.toLocaleString("en-PK")} · Rate {importMoney(original.rate)}{original.amount != null ? ` · Amount ${importMoney(original.amount)}` : ""}</p></div> : null}
        </div></details>
      </fieldset>;
    })}
  </section>;
}
