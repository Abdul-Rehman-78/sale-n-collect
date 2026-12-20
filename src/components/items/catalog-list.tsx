"use client";
import { useMemo, Fragment, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Pencil, Plus } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { Checkbox } from "@/components/ui/checkbox";
import { useDragSelect } from "@/components/collections/use-drag-select";
import { POP_OFF, POP_ON, POP_TRANSITION, ROW_SLIDE_CSS, rowSelectStyle } from "@/components/ui/row-select-motion";
import { Button } from "@/components/ui/button";
import { PlatformTableShell, PlatformMobileCardList, PLATFORM_TABLE_CELL, PLATFORM_TABLE_ROW } from "@/components/platform/platform-table";
import type { ItemInput } from "@/lib/items-workspace";
import type { Uom } from "@/types/database";
export type CatalogListRow = ItemInput & { id: string; status?: string; warning?: boolean; error?: string };
export type CatalogSort = { key: "name" | "uomId" | "hsCode" | "taxRate" | "saleRate" | "purchaseRate"; direction: "asc" | "desc" };
const number = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 8 });
const ITEM_TABLE_HEAD = "px-4 py-3 text-left text-xs font-semibold text-muted-foreground";
const WARN_CHIP = "inline-flex min-h-8 items-center gap-1.5 rounded-full bg-[var(--color-warning-tint)] px-3 text-xs font-semibold text-[var(--color-warning-ink)] transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function stockCell(row: CatalogListRow) {
  if (!row.qtyPricingEnabled) return <span className="text-muted-foreground">—</span>;
  const low = row.reorderLevel > 0 && row.qtyPricingQty <= row.reorderLevel;
  return <span className="inline-flex items-center justify-end gap-1.5">{number(row.qtyPricingQty)}{low ? <span className="rounded-md bg-[var(--color-warning-ink)]/10 px-1.5 py-0.5 text-[10px] font-bold text-[var(--color-warning-ink)]">LOW</span> : null}</span>;
}

export function CatalogList({ rows, units, selected, selectable, onSelect, onSelectPage, onOpen, onStock, sort, onSort, selectionBar, embedded = false }: {
  embedded?: boolean;
  rows: CatalogListRow[]; units: Uom[]; selected: Set<string>; selectable: boolean;
  onSelect: (id: string, checked: boolean) => void; onSelectPage: (checked: boolean) => void; onOpen: (id: string) => void;
  /** Opens the add / remove / set stock dialog for one item. */
  onStock?: (id: string) => void;
  sort: CatalogSort; onSort: (key: CatalogSort["key"]) => void;
  /** Replaces the column header while rows are selected, so there is one bulk bar and it never covers rows. */
  selectionBar?: ReactNode;
}) {
  const unitNames = useMemo(() => new Map(units.map(unit => [unit.id, unit.name])), [units]);
  const allSelected = rows.length > 0 && rows.every(row => selected.has(row.id));
  const someSelected = rows.some(row => selected.has(row.id));
  const reduceMotion = useReducedMotion();
  const orderedIds = useMemo(() => rows.map(row => row.id), [rows]);
  const dragSelect = useDragSelect({
    orderedIds,
    isSelected: id => selected.has(id),
    onApply: updates => updates.forEach(([id, on]) => onSelect(id, on)),
    enabled: selectable,
  });
  const selectedBand = rowSelectStyle("color-mix(in srgb, var(--color-violet-soft) 20%, transparent)");
  const columns = selectable ? 9 : 8;
  function heading(key: CatalogSort["key"], label: string, numeric = false) {
    return <th scope="col" className={`${ITEM_TABLE_HEAD} ${numeric ? "text-right" : ""}`} aria-sort={sort.key === key ? sort.direction === "asc" ? "ascending" : "descending" : "none"}><button type="button" onClick={() => onSort(key)} className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-sm text-inherit hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${numeric ? "justify-end" : ""}`}>{label}{sort.key === key ? sort.direction === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}</button></th>;
  }
  function identity(row: CatalogListRow) {
    const unnamed = row.name.trim().length < 2;
    return <div className="min-w-0"><button type="button" onClick={() => onOpen(row.id)} className="flex min-h-11 w-full cursor-pointer flex-col justify-center gap-0.5 break-words text-left text-sm font-semibold leading-snug text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="flex flex-wrap items-center gap-2">{row.name}{unnamed ? <span className="rounded-full bg-[var(--color-warning-tint)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-warning-ink)]">Needs a name</span> : null}</span><span className="text-xs font-normal text-muted-foreground">{row.sku || "SKU auto-generated"}</span></button>{row.status ? <p className={`mt-1 text-xs ${row.warning ? "text-[var(--color-warning-ink)]" : "text-muted-foreground"}`}>{row.status}</p> : null}{row.error ? <p className="mt-1 max-w-xs text-xs text-destructive">{row.error}</p> : null}</div>;
  }
  const hsCell = (row: CatalogListRow) => row.hsCode ? <span className="tabular-nums">{row.hsCode}</span> : <button type="button" onClick={() => onOpen(row.id)} className={WARN_CHIP}><Plus className="size-3.5" aria-hidden />Add HS code</button>;
  const saleCell = (row: CatalogListRow) => row.saleRate > 0 ? number(row.saleRate) : <span className="font-semibold text-[var(--color-warning-ink)]">Set price</span>;
  const purchaseCell = (row: CatalogListRow) => row.purchaseRate > 0 ? number(row.purchaseRate) : <span className="text-muted-foreground">—</span>;
  return <>
    <style>{ROW_SLIDE_CSS}</style>
    <div className="hidden md:block"><PlatformTableShell embedded={embedded} minWidth={960} aria-label="Product catalog" tableClassName="table-auto">
      <thead className="bg-[var(--color-field)]/60">{selectionBar ? <tr><th scope="colgroup" colSpan={columns} className="p-0 text-left font-normal">{selectionBar}</th></tr> : <tr>{selectable ? <th scope="col" className={`${ITEM_TABLE_HEAD} w-12`}><Checkbox aria-label="Select items on this page" checked={allSelected} indeterminate={someSelected && !allSelected} onCheckedChange={checked => onSelectPage(Boolean(checked))} /></th> : null}{heading("name", "Item")}{heading("hsCode", "HS code")}{heading("uomId", "Unit")}{heading("taxRate", "Tax", true)}{heading("saleRate", "Sale rate (PKR)", true)}{heading("purchaseRate", "Purchase rate", true)}<th scope="col" className={`${ITEM_TABLE_HEAD} text-right`}>Stock</th><th className={`${ITEM_TABLE_HEAD} w-12`} scope="col"><span className="sr-only">Edit item</span></th></tr>}</thead>
      <tbody>{rows.map(row => <tr key={row.id} data-row-id={row.id} style={selected.has(row.id) ? selectedBand : undefined} className={PLATFORM_TABLE_ROW}>
        {selectable ? <td className={PLATFORM_TABLE_CELL} {...dragSelect.bindCheckboxCell(row.id)}><motion.span className="inline-flex" initial={false} animate={selected.has(row.id) ? POP_ON : POP_OFF} transition={reduceMotion ? { duration: 0 } : POP_TRANSITION}><Checkbox aria-label={`Select ${row.name}`} checked={selected.has(row.id)} onCheckedChange={checked => { if (dragSelect.consumeClick()) return; onSelect(row.id, Boolean(checked)); }} /></motion.span></td> : null}
        <td className={`${PLATFORM_TABLE_CELL} min-w-48 max-w-sm`}>{identity(row)}</td>
        <td className={`${PLATFORM_TABLE_CELL} whitespace-nowrap`}>{hsCell(row)}</td>
        <td className={`${PLATFORM_TABLE_CELL} whitespace-nowrap`}>{unitNames.get(row.uomId) ?? <span className="text-xs font-semibold text-[var(--color-warning-ink)]">Set unit</span>}</td>
        <td className={`${PLATFORM_TABLE_CELL} text-right tabular-nums`}>{number(row.taxRate)}%</td>
        <td className={`${PLATFORM_TABLE_CELL} whitespace-nowrap text-right font-semibold tabular-nums`}>{saleCell(row)}</td>
        <td className={`${PLATFORM_TABLE_CELL} whitespace-nowrap text-right tabular-nums`}>{purchaseCell(row)}</td>
        <td className={`${PLATFORM_TABLE_CELL} whitespace-nowrap text-right tabular-nums`}><span className="inline-flex items-center justify-end gap-2">{stockCell(row)}{onStock ? <Button size="sm" variant="outline" className="min-h-9 rounded-xl px-3 text-xs" aria-label={`Adjust stock for ${row.name}`} onClick={() => onStock(row.id)}>Stock</Button> : null}</span></td>
        <td className={PLATFORM_TABLE_CELL}><Button size="icon" variant="ghost" className="size-11 rounded-xl text-muted-foreground" aria-label={`Edit ${row.name}`} onClick={() => onOpen(row.id)}><Pencil className="size-4" /></Button></td>
      </tr>)}</tbody>
    </PlatformTableShell></div>
    <PlatformMobileCardList className={embedded ? "rounded-none border-0 bg-transparent" : undefined}>
      {selectionBar ? <div className="p-0">{selectionBar}</div> : null}
      {rows.map(row => <Fragment key={row.id}><div className={`p-4 ${selected.has(row.id) ? "bg-[var(--color-violet-soft)]/20" : ""}`}><div className="flex items-start gap-3">{selectable ? <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center"><Checkbox aria-label={`Select ${row.name}`} checked={selected.has(row.id)} onCheckedChange={checked => onSelect(row.id, Boolean(checked))} /></label> : null}<div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3">{identity(row)}<div className="shrink-0 text-right"><p className="text-sm font-bold tabular-nums">{row.saleRate > 0 ? `Rs ${number(row.saleRate)}` : <span className="text-[var(--color-warning-ink)]">Set price</span>}</p>{row.qtyPricingEnabled ? <p className="text-xs text-muted-foreground tabular-nums">{number(row.qtyPricingQty)} in stock</p> : null}</div></div><div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">{row.hsCode ? <span className="tabular-nums">HS {row.hsCode}</span> : hsCell(row)}<span>{unitNames.get(row.uomId) ?? "Unit not set"}</span><span>{number(row.taxRate)}% tax</span>{onStock ? <Button size="sm" variant="outline" className="min-h-9 rounded-xl px-3 text-xs" aria-label={`Adjust stock for ${row.name}`} onClick={() => onStock(row.id)}>Stock</Button> : null}</div></div></div></div></Fragment>)}
    </PlatformMobileCardList>
  </>;
}
