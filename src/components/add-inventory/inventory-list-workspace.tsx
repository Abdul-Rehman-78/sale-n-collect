"use client";

import { Kpi, KpiRow } from "@/components/ui/kpi";
import { useCallback, useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { toast } from "sonner";
import {
  Boxes,
  Check,
  ChevronDown,
  Pencil,
  Plus,
  RefreshCw,
  SearchX,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveCatalogItemStockBulk } from "@/actions/items-workspace";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { PlatformListToolbar, PLATFORM_DEFAULT_PAGE_SIZE } from "@/components/platform/platform-list-toolbar";
import { PlatformListFooter } from "@/components/platform/platform-list-footer";
import { StockFilterSegment, type StockFilterValue } from "@/components/platform/stock-filter-segment";
import { ItemTypeFilterSegment, type ItemTypeFilterValue } from "@/components/platform/item-type-filter-segment";
import {
  PlatformMobileCardList,
  PlatformTableShell,
  PLATFORM_TABLE_CELL,
  PLATFORM_TABLE_HEAD,
  PLATFORM_TABLE_ROW,
} from "@/components/platform/platform-table";
import { EnglishOnlyContent } from "@/components/language-provider";
import { formatInventoryNumber, type InventoryListRow } from "@/lib/inventory-list";
import type { Location, Uom } from "@/types/database";
import { ItemEditorPanel } from "@/components/items/item-editor-panel";

function formatStock(value: number | null) {
  return value == null ? "N/A" : formatInventoryNumber(value);
}

/** A price of zero means nobody has set it yet, so say so instead of showing 0. */
function formatPrice(value: number) {
  return value === 0 ? "Not set" : formatInventoryNumber(value);
}

/** Stock as a compact pill: a number when tracked, a muted "Not tracked" tag when not. */
function StockValue({ value }: { value: number | null }) {
  if (value == null) {
    return (
      <span className="inline-flex h-7 items-center whitespace-nowrap rounded-full bg-[var(--color-field)] px-2.5 text-xs font-medium text-muted-foreground">
        Not tracked
      </span>
    );
  }
  const tone =
    value === 0
      ? "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]"
      : "bg-[var(--color-success-tint)] text-[var(--color-success-ink)]";
  return (
    <span className={`inline-flex h-7 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-semibold tabular-nums ${tone}`}>
      {formatStock(value)}
    </span>
  );
}

function RowDetails({ row }: { row: InventoryListRow }) {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger suppressHydrationWarning className="group inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-[var(--color-field)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-[var(--color-field)] data-popup-open:text-foreground">
        Details
        <ChevronDown className="size-3.5 transition-transform group-data-popup-open:rotate-180" aria-hidden />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner side="bottom" align="end" sideOffset={6} collisionPadding={12} className="isolate z-50 outline-none">
          <PopoverPrimitive.Popup className="w-64 rounded-xl border border-[var(--color-border-subtle)] bg-popover p-3 text-popover-foreground shadow-lg outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95">
            <p className="mb-2 border-b border-[var(--color-border-subtle)] pb-2 text-xs font-semibold text-foreground">Item details</p>
            <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-xs">
              <dt className="text-muted-foreground">Barcode</dt>
              <dd className="break-all text-right font-medium text-foreground">{row.barcode || "N/A"}</dd>
              <dt className="text-muted-foreground">Location</dt>
              <dd className="break-words text-right font-medium text-foreground">{row.locationName || "N/A"}</dd>
              <dt className="text-muted-foreground">Reorder level</dt>
              <dd className="text-right font-medium tabular-nums text-foreground">{formatInventoryNumber(row.reorderLevel)}</dd>
            </dl>
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

function ItemActions({
  row,
  canEdit,
  onEdit,
  className = "",
}: {
  row: InventoryListRow;
  canEdit: boolean;
  onEdit: () => void;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-x-1 ${className}`}>
      <RowDetails row={row} />
      {canEdit ? (
        <Button type="button" variant="ghost" className="min-h-11 shrink-0 gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:text-foreground" onClick={onEdit}>
          <Pencil className="size-3.5" aria-hidden />
          Edit
        </Button>
      ) : null}
    </div>
  );
}

/** Inline stock input for the table. Blank means stock is not tracked for the item. */
function StockInput({ value, label, onChange, disabled }: { value: string; label: string; onChange: (value: string) => void; disabled?: boolean }) {
  return (
    <Input
      data-ltr
      type="number"
      inputMode="decimal"
      min={0}
      step="any"
      value={value}
      disabled={disabled}
      placeholder="Not tracked"
      aria-label={`Stock on hand for ${label}`}
      onChange={(event) => onChange(event.target.value)}
      className="ml-auto h-9 w-28 rounded-lg bg-card text-right text-sm tabular-nums"
      autoComplete="off"
    />
  );
}

type HealthFilter = "all" | "price" | "hs";

function marginLabel(row: InventoryListRow) {
  if (!row.saleRate || row.purchaseRate === 0) return "—";
  return `${Math.round(((row.saleRate - row.purchaseRate) / row.saleRate) * 100)}%`;
}

function Identity({
  row,
  canEdit,
  onEdit,
  showActions = true,
  toneClassName = "",
}: {
  row: InventoryListRow;
  canEdit: boolean;
  onEdit: () => void;
  showActions?: boolean;
  /** Optional text colour override, e.g. the desktop row highlight. */
  toneClassName?: string;
}) {
  return (
    <div className="min-w-0">
      <p className={`break-words text-sm font-semibold leading-snug text-foreground ${toneClassName}`}>{row.name}</p>
      <p className={`mt-1 break-all font-mono text-[11px] font-medium tracking-wide text-muted-foreground ${toneClassName}`}>
        {row.sku || "SKU not set"}
      </p>
      {showActions ? <ItemActions row={row} canEdit={canEdit} onEdit={onEdit} className="mt-1 flex-wrap" /> : null}
    </div>
  );
}

export function InventoryListWorkspace({
  initialRows,
  initialError,
  units = [],
  locations = [],
  canEdit = false,
  active = true,
}: {
  initialRows: InventoryListRow[] | null;
  initialError?: string;
  units?: Uom[];
  locations?: Location[];
  canEdit?: boolean;
  active?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [stock, setStock] = useState<StockFilterValue>("all");
  const [itemType, setItemType] = useState<ItemTypeFilterValue>("all");
  const [health, setHealth] = useState<HealthFilter>("all");
  const [pageSize, setPageSize] = useState(PLATFORM_DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const [refreshing, startRefresh] = useTransition();
  const [editingRow, setEditingRow] = useState<InventoryListRow | null>(null);
  const [returnFocus, setReturnFocus] = useState<HTMLElement | null>(null);
  const [stockEditing, setStockEditing] = useState(false);
  /** Typed stock text per item id. Only items the user touched are present. */
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [savingStock, startStockSave] = useTransition();
  const setMobileHeaderActions = useSetMobileHeaderActions();
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const rows = useMemo(() => {
    if (!initialRows) return [];
    return initialRows
      .filter((row) => itemType === "all" || row.itemType === itemType)
      .filter((row) => stock === "all" || (row.availableStock === null) === (stock === "untracked"))
      .filter((row) => health === "all" || (health === "price" ? row.purchaseRate === 0 : !row.hsCode))
      .filter((row) => !deferredQuery || [row.name, row.sku, row.barcode, row.hsCode]
        .some((value) => value.toLowerCase().includes(deferredQuery)))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) || a.id.localeCompare(b.id));
  }, [initialRows, deferredQuery, stock, itemType, health]);
  const typeCounts: Record<ItemTypeFilterValue, number> = {
    all: initialRows?.length ?? 0,
    product: initialRows?.filter((row) => row.itemType !== "service").length ?? 0,
    service: initialRows?.filter((row) => row.itemType === "service").length ?? 0,
  };
  const stats = useMemo(() => {
    const list = initialRows ?? [];
    return {
      total: list.length,
      tracked: list.filter((row) => row.availableStock !== null).length,
      noPrice: list.filter((row) => row.purchaseRate === 0).length,
      noHs: list.filter((row) => !row.hsCode).length,
    };
  }, [initialRows]);
  const size = Number(pageSize);
  const safePage = Math.min(page, Math.max(1, Math.ceil(rows.length / size)));
  const pageRows = rows.slice((safePage - 1) * size, safePage * size);
  const retry = useCallback(() => startRefresh(() => router.refresh()), [router]);
  const openEditor = useCallback((row: InventoryListRow) => {
    setReturnFocus(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setEditingRow(row);
  }, []);

  const stockText = (row: InventoryListRow) => (row.availableStock == null ? "" : String(row.availableStock));
  const stockValueFor = (row: InventoryListRow) => stockDrafts[row.id] ?? stockText(row);
  /** Only the drafts that differ from the saved stock, with the quantity to save (null = not tracked). */
  const stockChanges = useMemo(() => {
    const byId = new Map((initialRows ?? []).map((row) => [row.id, row]));
    const changes: { id: string; qty: number | null }[] = [];
    let invalid = false;
    for (const [id, text] of Object.entries(stockDrafts)) {
      const row = byId.get(id);
      if (!row) continue;
      const trimmed = text.trim();
      if (trimmed === stockText(row)) continue;
      if (trimmed === "") {
        changes.push({ id, qty: null });
        continue;
      }
      const qty = Number(trimmed);
      if (!Number.isFinite(qty) || qty < 0 || qty > 1_000_000_000) {
        invalid = true;
        continue;
      }
      changes.push({ id, qty });
    }
    return { changes, invalid, changedIds: new Set(changes.map((change) => change.id)) };
  }, [stockDrafts, initialRows]);

  function cancelStockEdit() {
    setStockDrafts({});
    setStockEditing(false);
  }

  function saveStockChanges() {
    if (stockChanges.invalid || stockChanges.changes.length === 0) return;
    const count = stockChanges.changes.length;
    startStockSave(async () => {
      const result = await saveCatalogItemStockBulk({ changes: stockChanges.changes });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success(`Stock saved for ${count} ${count === 1 ? "item" : "items"}.`);
      setStockDrafts({});
      setStockEditing(false);
      retry();
    });
  }

  const showStockEditor = canEdit && Boolean(initialRows && initialRows.length > 0);
  const saveLabel = `Save ${stockChanges.changes.length} ${stockChanges.changes.length === 1 ? "change" : "changes"}`;
  const stockSaveDisabled = savingStock || stockChanges.invalid || stockChanges.changes.length === 0;

  useEffect(() => {
    if (!setMobileHeaderActions) return;
    if (!active) {
      setMobileHeaderActions(null);
      return;
    }
    setMobileHeaderActions(
      <div className="flex items-center gap-2">
        {showStockEditor && !stockEditing ? (
          <Button type="button" variant="outline" size="icon" className="size-10 shrink-0 rounded-xl" onClick={() => setStockEditing(true)} aria-label="Edit stock" title="Edit stock">
            <Pencil className="size-4" aria-hidden />
          </Button>
        ) : null}
        {showStockEditor && stockEditing ? (
          <>
            <Button type="button" variant="outline" size="icon" className="size-10 shrink-0 rounded-xl" onClick={cancelStockEdit} disabled={savingStock} aria-label="Cancel stock edit" title="Cancel">
              <X className="size-4" aria-hidden />
            </Button>
            <Button type="button" size="icon" className="size-10 shrink-0 rounded-xl" onClick={saveStockChanges} disabled={stockSaveDisabled} aria-label={saveLabel} title={saveLabel}>
              <Check className="size-4" aria-hidden />
            </Button>
          </>
        ) : null}
        <Button type="button" variant="outline" size="icon" className="size-10 shrink-0 rounded-xl" onClick={retry} disabled={refreshing} aria-label="Refresh inventory" title="Refresh inventory">
          <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
        </Button>
      </div>
    );
    return () => setMobileHeaderActions(null);
  }, [setMobileHeaderActions, refreshing, retry, active, showStockEditor, stockEditing, savingStock, stockSaveDisabled, saveLabel]);

  return (
    <EnglishOnlyContent>
      <div className="erp-english-only-pane space-y-5 md:space-y-6" dir="ltr" lang="en">
        {active ? (
          <AppHeaderSlot>
            <div className="flex items-center gap-2">
              {showStockEditor && !stockEditing ? (
                <Button type="button" variant="outline" className="min-h-10 shrink-0 gap-2 rounded-xl px-3 text-xs" onClick={() => setStockEditing(true)}>
                  <Pencil className="size-3.5" aria-hidden />
                  Edit stock
                </Button>
              ) : null}
              {showStockEditor && stockEditing ? (
                <>
                  <Button type="button" variant="outline" className="min-h-10 shrink-0 gap-2 rounded-xl px-3 text-xs" onClick={cancelStockEdit} disabled={savingStock}>
                    <X className="size-3.5" aria-hidden />
                    Cancel
                  </Button>
                  <Button type="button" className="min-h-10 shrink-0 gap-2 rounded-xl px-3 text-xs" onClick={saveStockChanges} disabled={stockSaveDisabled}>
                    <Check className="size-3.5" aria-hidden />
                    {savingStock ? "Saving…" : saveLabel}
                  </Button>
                </>
              ) : null}
              <Button type="button" variant="outline" className="min-h-10 shrink-0 gap-2 rounded-xl px-3 text-xs" onClick={retry} disabled={refreshing} aria-label="Refresh inventory">
                <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
                {refreshing ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
          </AppHeaderSlot>
        ) : null}

        <section aria-label="Inventory items" className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card shadow-sm">
          <div className="space-y-4 p-4 md:p-5">
            {initialError ? (
              <div className="flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/5 p-4 md:p-5" role="alert">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                  <TriangleAlert className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground">Inventory could not be loaded.</p>
                  <p className="mt-1 break-words text-sm text-muted-foreground">{initialError}</p>
                  <Button type="button" variant="outline" className="mt-3 min-h-11 gap-2 rounded-xl" onClick={retry} disabled={refreshing}>
                    <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden />
                    Try again
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {initialRows ? (
                  <KpiRow at="md">
                    <Kpi label="Catalog items" value={stats.total.toLocaleString("en-PK")} caption="Pickable on every document" />
                    <Kpi label="Stock tracked" value={stats.tracked.toLocaleString("en-PK")} caption={`of ${stats.total.toLocaleString("en-PK")} items`} visual={{ kind: "progress", value: stats.total ? stats.tracked / stats.total : 0 }} />
                    <Kpi tone="warn" litWhen={stats.noPrice} label="No purchase price" value={stats.noPrice.toLocaleString("en-PK")} caption="Margins can’t be shown" visual={{ kind: "progress", value: stats.total ? stats.noPrice / stats.total : 0 }} link={stats.noPrice > 0 ? (health === "price" ? "Clear" : "Fix") : undefined} selected={health === "price"} onClick={stats.noPrice > 0 ? () => { setHealth(health === "price" ? "all" : "price"); setPage(1); } : undefined} />
                    <Kpi tone="warn" litWhen={stats.noHs} label="No HS code" value={stats.noHs.toLocaleString("en-PK")} caption="FBR needs one per line" visual={{ kind: "progress", value: stats.total ? stats.noHs / stats.total : 0 }} link={stats.noHs > 0 ? (health === "hs" ? "Clear" : "Fix") : undefined} selected={health === "hs"} onClick={stats.noHs > 0 ? () => { setHealth(health === "hs" ? "all" : "hs"); setPage(1); } : undefined} />
                  </KpiRow>
                ) : null}
                <PlatformListToolbar
                  className="max-md:grid max-md:grid-cols-2 max-md:items-center max-md:gap-x-2 max-md:gap-y-2 max-md:[&>:first-child]:col-span-2 max-md:[&>:first-child]:w-full max-md:[&>:nth-child(2)]:justify-self-start max-md:[&>:last-child]:col-start-2 max-md:[&>:last-child]:basis-auto max-md:[&>:last-child]:justify-self-end md:flex-wrap xl:flex-nowrap md:[&>:last-child]:flex-nowrap"
                  query={query}
                  onQueryChange={(value) => { setQuery(value); setPage(1); }}
                  pageSize={pageSize}
                  onPageSizeChange={(value) => { setPageSize(value); setPage(1); }}
                  placeholder="Search name, SKU, barcode, HS"
                  searchLabel="Search inventory"
                  controlClassName="h-11 min-h-11 md:h-11 md:min-h-11 rounded-full bg-[var(--color-field)]"
                >
                  {initialRows ? (
                    <>
                      <ItemTypeFilterSegment value={itemType} counts={typeCounts} onChange={(value) => { setItemType(value); setPage(1); }} />
                      <StockFilterSegment value={stock} onChange={(value) => { setStock(value); setPage(1); }} />
                    </>
                  ) : null}
                  {initialRows ? (
                    <span className="inline-flex min-h-8 items-center whitespace-nowrap rounded-lg bg-[var(--color-field)] px-2.5 text-xs font-medium tabular-nums text-[var(--color-ink-2)]">
                      {rows.length.toLocaleString("en-US")} {deferredQuery ? "matching" : "total"}
                    </span>
                  ) : null}
                </PlatformListToolbar>

                {stockEditing && stockChanges.invalid ? (
                  <p role="alert" className="text-sm font-medium text-destructive">Some stock quantities are not valid. Use 0 or more.</p>
                ) : null}

                {initialRows?.length === 0 ? (
                  <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)]/45 px-5 py-12 text-center">
                    <span className="flex size-12 items-center justify-center rounded-2xl bg-card text-muted-foreground shadow-sm">
                      <Boxes className="size-5" aria-hidden />
                    </span>
                    <p className="mt-4 text-base font-semibold text-foreground">No inventory items found</p>
                    <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">
                      Items saved from Add Inventory or catalog import will appear here.
                    </p>
                  </div>
                ) : rows.length === 0 ? (
                  <div className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)]/30 px-5 py-10 text-center">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-card text-muted-foreground shadow-sm">
                      <SearchX className="size-5" aria-hidden />
                    </span>
                    <p className="mt-3 text-sm font-semibold text-foreground">No items match your search.</p>
                    <p className="mt-1 text-xs text-muted-foreground">Try a name, SKU, barcode or HS code.</p>
                    <Button type="button" variant="ghost" className="mt-2 min-h-10 rounded-lg px-3 text-xs font-semibold" onClick={() => { setQuery(""); setPage(1); }}>
                      Clear search
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="hidden md:block">
                      <PlatformTableShell embedded minWidth={0} aria-label="Inventory items" tableClassName="table-fixed">
                        <colgroup>
                          <col style={{ width: "20%" }} />
                          <col style={{ width: "7%" }} />
                          <col style={{ width: "10%" }} />
                          <col style={{ width: "5%" }} />
                          <col style={{ width: "10%" }} />
                          <col style={{ width: "11%" }} />
                          <col style={{ width: "7%" }} />
                          <col style={{ width: "14%" }} />
                          <col style={{ width: "16%" }} />
                        </colgroup>
                        <thead className="bg-[var(--color-field)]/75">
                          <tr className="border-b border-[var(--color-border-subtle)]">
                            <th scope="col" className={PLATFORM_TABLE_HEAD}>Item</th>
                            <th scope="col" className={PLATFORM_TABLE_HEAD}>Unit</th>
                            <th scope="col" className={PLATFORM_TABLE_HEAD}>HS code</th>
                            <th scope="col" className={`${PLATFORM_TABLE_HEAD} text-right`}>Tax</th>
                            <th scope="col" className={`${PLATFORM_TABLE_HEAD} text-right`}><span className="whitespace-nowrap">Sale rate · PKR</span></th>
                            <th scope="col" className={`${PLATFORM_TABLE_HEAD} text-right`}><span className="whitespace-nowrap">Purchase · PKR</span></th>
                            <th scope="col" className={`${PLATFORM_TABLE_HEAD} text-right`}>Margin</th>
                            <th scope="col" className={`${PLATFORM_TABLE_HEAD} text-right`}><span className="whitespace-nowrap">Stock</span></th>
                            <th scope="col" className={`${PLATFORM_TABLE_HEAD} text-right`}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pageRows.map((row) => (
                            <tr key={row.id} className={`${PLATFORM_TABLE_ROW} ${stockChanges.changedIds.has(row.id) ? "bg-[var(--color-warning-tint)]/40" : ""}`}>
                              <td className={`${PLATFORM_TABLE_CELL} min-w-0 px-3 py-3.5`}>
                                <Identity row={row} canEdit={canEdit} onEdit={() => openEditor(row)} showActions={false} />
                              </td>
                              <td className={`${PLATFORM_TABLE_CELL} px-2 py-3 text-xs text-foreground`}><span className="break-words">{row.uomName || "N/A"}</span></td>
                              <td className={`${PLATFORM_TABLE_CELL} px-2 py-3 text-xs tabular-nums`}>
                                {row.hsCode ? (
                                  <span className="break-all font-medium text-foreground">{row.hsCode}</span>
                                ) : canEdit ? (
                                  <button type="button" onClick={() => openEditor(row)} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-[var(--color-warning-tint)] px-2.5 text-[11px] font-semibold text-[var(--color-warning-ink)] outline-none focus-visible:ring-2 focus-visible:ring-ring">Add HS code</button>
                                ) : <span className="text-muted-foreground">N/A</span>}
                              </td>
                              <td className={`${PLATFORM_TABLE_CELL} whitespace-nowrap px-2 py-3 text-right text-xs tabular-nums text-foreground`}>{formatInventoryNumber(row.taxRate)}%</td>
                              <td className={`${PLATFORM_TABLE_CELL} whitespace-nowrap px-2 py-3 text-right text-xs font-semibold tabular-nums text-foreground`}>{formatPrice(row.saleRate)}</td>
                              <td className={`${PLATFORM_TABLE_CELL} whitespace-nowrap px-2 py-3 text-right text-xs tabular-nums text-foreground`}>
                                {row.purchaseRate === 0 && canEdit ? (
                                  <button type="button" onClick={() => openEditor(row)} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 font-semibold text-[var(--color-warning-ink)] outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"><Plus className="size-3" aria-hidden />Set price</button>
                                ) : formatPrice(row.purchaseRate)}
                              </td>
                              <td className={`${PLATFORM_TABLE_CELL} whitespace-nowrap px-2 py-3 text-right text-xs tabular-nums text-muted-foreground`}>{marginLabel(row)}</td>
                              <td className="px-3 py-3 text-right align-middle">
                                {stockEditing ? (
                                  <StockInput value={stockValueFor(row)} label={row.name} onChange={(value) => setStockDrafts((drafts) => ({ ...drafts, [row.id]: value }))} disabled={savingStock} />
                                ) : (
                                  <StockValue value={row.availableStock} />
                                )}
                              </td>
                              <td className="px-3 py-3 align-middle">
                                <ItemActions
                                  row={row}
                                  canEdit={canEdit}
                                  onEdit={() => openEditor(row)}
                                  className="justify-end whitespace-nowrap [&_button]:min-h-9 [&_summary]:min-h-9"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </PlatformTableShell>
                    </div>

                    <PlatformMobileCardList className="md:hidden rounded-none border-0 bg-transparent">
                      {pageRows.map((row) => (
                        <article key={row.id} className="px-3 py-3">
                          <div className="flex min-w-0 items-start justify-between gap-2">
                            <div className="min-w-0 flex-1"><Identity row={row} canEdit={canEdit} onEdit={() => openEditor(row)} showActions={false} /></div>
                            {stockEditing ? (
                              <div className="w-32 shrink-0"><StockInput value={stockValueFor(row)} label={row.name} onChange={(value) => setStockDrafts((drafts) => ({ ...drafts, [row.id]: value }))} disabled={savingStock} /></div>
                            ) : (
                              <StockValue value={row.availableStock} />
                            )}
                          </div>
                          <ItemActions row={row} canEdit={canEdit} onEdit={() => openEditor(row)} className="mt-1 flex-nowrap" />
                          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-[var(--color-border-subtle)] pt-2.5 text-xs">
                            <div className="min-w-0">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Unit</p>
                              <p className="mt-1 break-words text-sm font-medium text-foreground">{row.uomName || "N/A"}</p>
                            </div>
                            <div className="min-w-0">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">HS code · Tax</p>
                              <p className="mt-1 break-words text-sm tabular-nums text-foreground">{row.hsCode || "N/A"} · {formatInventoryNumber(row.taxRate)}%</p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Sale rate · PKR</p>
                              <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">{formatPrice(row.saleRate)}</p>
                            </div>
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Purchase rate · PKR</p>
                              <p className="mt-1 text-sm tabular-nums text-foreground">{formatPrice(row.purchaseRate)}</p>
                            </div>
                          </div>
                        </article>
                      ))}
                    </PlatformMobileCardList>

                    <div className="border-t border-[var(--color-border-subtle)] pt-4 max-md:[&_button]:size-11 max-md:[&_button]:rounded-xl">
                      <PlatformListFooter page={safePage} pageSize={size} total={rows.length} onPage={setPage} />
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </section>
        {editingRow ? (
          <ItemEditorPanel
            open
            initial={editingRow.editInput}
            itemId={editingRow.id}
            units={units}
            locations={locations}
            canEdit={canEdit}
            returnFocus={returnFocus}
            onClose={() => setEditingRow(null)}
            onSaved={retry}
          />
        ) : null}
      </div>
    </EnglishOnlyContent>
  );
}
