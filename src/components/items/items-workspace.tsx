"use client";

import "./items-workspace.css";

import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { deleteItems } from "@/actions/items";
import { Plus, ArrowDownToLine, ArrowUpFromLine, ListFilter, Package, MapPin, Inbox, X, Check, AlertCircle, ChevronRight, Trash2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { AppLink } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";
import { toast } from "sonner";
import { addPendingCatalogItems, type QueueAddResult } from "@/actions/items-workspace";
import { setInvoiceCatalogSyncPausedAction } from "@/actions/items";
import { PlatformListToolbar, PLATFORM_PAGE_SIZE_OPTIONS } from "@/components/platform/platform-list-toolbar";
import { PlatformListFooter } from "@/components/platform/platform-list-footer";
import { PlatformTableShell, PlatformMobileCardList, PLATFORM_TABLE_HEAD, PLATFORM_TABLE_CELL, PLATFORM_TABLE_ROW } from "@/components/platform/platform-table";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { StockFilterSegment, type StockFilterValue } from "@/components/platform/stock-filter-segment";
import { ItemTypeFilterSegment, type ItemTypeFilterValue } from "@/components/platform/item-type-filter-segment";
import { Button, buttonVariants } from "@/components/ui/button";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { ERP_TOOLBAR_CONTROL } from "@/lib/erp-pill-styles";
import { cn } from "@/lib/utils";
import { catalogCsv, defaultItemInput, filterCatalogItems, itemInputFromRecord, matchPendingItem, pendingItemInput, itemNeedsDetails, type ItemsWorkspaceData, type ItemInput, type PendingCatalogItem, type WorkspaceTab } from "@/lib/items-workspace";
import type { Location } from "@/types/database";
import { CatalogList, type CatalogListRow, type CatalogSort } from "./catalog-list";
import { StockAdjustDialog } from "./stock-adjust-dialog";
import { ItemEditorPanel } from "./item-editor-panel";
import { LocationEditorPanel } from "./location-editor-panel";
import { BulkTaxPanel } from "./bulk-tax-panel";
import { ITEM_ACTION } from "./workspace-panel";
import { GeminiMark } from "@/components/ui/gemini-mark";
import { FixHsDialog } from "./fix-hs-dialog";
import { BulkSetDialog, type BulkSetField } from "./bulk-set-dialog";

type Panel = { key: number; returnFocus: HTMLElement | null } & ({ kind: "item"; initial: ItemInput; itemId?: string; queuedItem?: PendingCatalogItem; canEdit: boolean } | { kind: "location"; location?: Location; canEdit: boolean } | { kind: "bulk"; ids: string[] });
export function ItemsWorkspace({
  data,
  initialBulkTool = false,
  initialItemId,
}: {
  data: ItemsWorkspaceData;
  initialBulkTool?: boolean;
  /** Deep link from document list catalog search (`/maintain/items?item=…`). */
  initialItemId?: string;
}) {
  const { t } = useI18n();
  const reduceMotion = useReducedMotion();
  const params = useSearchParams(); const { access } = data;
  const router = useRouter(); const [confirmDelete, setConfirmDelete] = useState(false);
  const [fixHsOpen, setFixHsOpen] = useState(false); const [bulkSet, setBulkSet] = useState<BulkSetField | null>(null);
  const [stockTarget, setStockTarget] = useState<{ id: string; name: string; qty: number } | null>(null);
  const allowedTabs = [
    ...(access.catalogView ? [{ id: "catalog" as const, label: "Catalog", count: data.items.length }, { id: "pending" as const, label: "Pending invoice items", count: data.pendingItems.length }] : []),
    ...(access.locationsView ? [{ id: "locations" as const, label: "Locations", count: data.locations.length }] : []),
  ];
  const tab = (allowedTabs.find(candidate => candidate.id === params.get("tab")) ?? allowedTabs[0])?.id;
  const [query, setQuery] = useState(""); const deferredQuery = useDeferredValue(query);
  const [quality, setQuality] = useState<"all" | "missing">("all"); const [location, setLocation] = useState("all");
  const [stock, setStock] = useState<StockFilterValue>("all");
  const [itemType, setItemType] = useState<ItemTypeFilterValue>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [saleMin, setSaleMin] = useState("");
  const [saleMax, setSaleMax] = useState("");
  const [taxFilter, setTaxFilter] = useState("all");
  const [pageSize, setPageSize] = useState("25"); const [page, setPage] = useState(1);
  const [sort, setSort] = useState<CatalogSort>({ key: "name", direction: "asc" });
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const panelSequence = useRef(0);
  const [panel, setPanel] = useState<Panel | null>(() => access.bulkView && (initialBulkTool || !access.catalogView && !access.locationsView) ? { kind: "bulk", ids: [], key: 0, returnFocus: null } : null);
  const [panelOpen, setPanelOpen] = useState(Boolean(panel));
  const [pending, start] = useTransition(); const [results, setResults] = useState<QueueAddResult[]>([]);
  const minSale = saleMin && saleMin !== "." ? Number(saleMin) : null;
  const maxSale = saleMax && saleMax !== "." ? Number(saleMax) : null;
  const filteredItems = useMemo(
    () =>
      filterCatalogItems(data.items, { query: deferredQuery, quality, location }, data.units).filter(
        item =>
          (itemType === "all" || (item.itemType ?? "product") === itemType) &&
          (stock === "all" || Boolean(item.qtyPricingEnabled) === (stock === "tracked")) &&
          (minSale === null || !Number.isFinite(minSale) || item.saleRate >= minSale) &&
          (maxSale === null || !Number.isFinite(maxSale) || item.saleRate <= maxSale) &&
          (taxFilter === "all" || String(item.taxRate) === taxFilter),
      ),
    [data.items, deferredQuery, quality, location, stock, itemType, data.units, minSale, maxSale, taxFilter],
  );
  const typeCounts = useMemo(() => {
    let product = 0;
    let service = 0;
    for (const item of data.items) {
      if (item.itemType === "service") service += 1;
      else product += 1;
    }
    return { all: data.items.length, product, service };
  }, [data.items]);
  const taxOptions = useMemo(() => Array.from(new Set(data.items.map(item => item.taxRate))).sort((a, b) => a - b), [data.items]);
  const activeFilterCount = [stock !== "all", quality !== "all", location !== "all", saleMin !== "" || saleMax !== "", taxFilter !== "all"].filter(Boolean).length;
  function resetFilters() {
    setStock("all"); setQuality("all"); setLocation("all"); setSaleMin(""); setSaleMax(""); setTaxFilter("all"); setPage(1); setSelected(new Set());
  }
  const pendingRows = useMemo(() => data.pendingItems.map(row => {
    const values = pendingItemInput(row, data.units); const match = matchPendingItem(values, data.items);
    const error = results.find(result => result.id === row.id && result.status === "failed")?.message;
    return { ...values, id: row.id, status: match.status === "conflict" ? "SKU conflict · Review required" : match.status === "existing" ? "Already in catalog" : row.reviewed ? "Reviewed" : "To review", warning: match.status === "conflict", error };
  }).filter(row => !deferredQuery.trim() || [row.name, row.sku, row.barcode, row.hsCode].some(value => value.toLowerCase().includes(deferredQuery.trim().toLowerCase()))), [data.pendingItems, data.units, data.items, deferredQuery, results]);
  const activeRows: CatalogListRow[] =
    tab === "pending"
      ? pendingRows
      : filteredItems.map((item) => ({ ...itemInputFromRecord(item), id: item.id }));
  const unitNames = useMemo(() => new Map(data.units.map(unit => [unit.id, unit.name])), [data.units]);
  const rows = useMemo(() => {
    return [...activeRows].sort((a, b) => {
      const left = sort.key === "uomId" ? unitNames.get(a.uomId) ?? "" : a[sort.key];
      const right = sort.key === "uomId" ? unitNames.get(b.uomId) ?? "" : b[sort.key];
      const comparison = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), undefined, { numeric: true });
      return (sort.direction === "asc" ? comparison : -comparison) || a.id.localeCompare(b.id);
    });
  }, [activeRows, sort, unitNames]);
  const filteredLocations = useMemo(() => data.locations.filter(row => row.name.toLowerCase().includes(deferredQuery.trim().toLowerCase())).sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name)), [data.locations, deferredQuery]);
  const total = tab === "locations" ? filteredLocations.length : rows.length;
  const safePage = Math.min(page, Math.max(1, Math.ceil(total / Number(pageSize))));
  const pageRows = rows.slice((safePage - 1) * Number(pageSize), safePage * Number(pageSize));
  const locationRows = filteredLocations.slice((safePage - 1) * Number(pageSize), safePage * Number(pageSize));
  const availableIds = new Set((tab === "pending" ? pendingRows : tab === "catalog" ? filteredItems : []).map(row => row.id));
  const selectedIds = [...selected].filter(id => availableIds.has(id)); const effectiveSelected = new Set(selectedIds);
  const selectable = tab === "pending" ? access.queueUpdate : access.bulkUpdate;
  const missing = useMemo(() => data.items.filter(item => itemNeedsDetails(item, data.units)).length, [data.items, data.units]);
  const health = useMemo(() => {
    const noHs = data.items.filter(item => !item.hsCode.trim());
    const noUnit = data.items.filter(item => !data.units.some(unit => unit.id === item.uomId)).length;
    const zeroPrice = data.items.filter(item => item.saleRate === 0).length;
    const attention = data.items.filter(item => itemNeedsDetails(item, data.units) || item.saleRate === 0).length;
    const ready = data.items.length - attention;
    return { noHs, noUnit, zeroPrice, attention, ready, pct: data.items.length ? Math.round((ready / data.items.length) * 100) : 100 };
  }, [data.items, data.units]);
  function select(id: string, checked: boolean) { setSelected(previous => { const next = new Set(previous); if (checked) next.add(id); else next.delete(id); return next; }); }
  function selectPage(checked: boolean) { setSelected(previous => { const next = new Set(previous); pageRows.forEach(row => checked ? next.add(row.id) : next.delete(row.id)); return next; }); }
  function openPanel(next: Omit<Extract<Panel, { kind: "item" }>, "key" | "returnFocus"> | Omit<Extract<Panel, { kind: "location" }>, "key" | "returnFocus"> | Omit<Extract<Panel, { kind: "bulk" }>, "key" | "returnFocus">) { setPanel({ ...next, key: ++panelSequence.current, returnFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null }); setPanelOpen(true); }
  function closePanel() {
    setPanelOpen(false);
    const url = new URL(window.location.href);
    if (url.searchParams.has("tool") || url.searchParams.has("item")) {
      url.searchParams.delete("tool"); url.searchParams.delete("item");
      window.history.replaceState(null, "", url);
    }
  }
  function clearFilters() { setQuery(""); setItemType("all"); setStock("all"); setQuality("all"); setLocation("all"); setSaleMin(""); setSaleMax(""); setTaxFilter("all"); setSelected(new Set()); setPage(1); }
  function changeTab(next: WorkspaceTab) {
    clearFilters(); setFiltersOpen(false);
    const url = new URL(window.location.href); if (next === "catalog") url.searchParams.delete("tab"); else url.searchParams.set("tab", next); url.searchParams.delete("tool");
    window.history.pushState(null, "", url);
  }
  function openItem(id: string) {
    if (tab === "pending") { const row = data.pendingItems.find(row => row.id === id); if (row) openPanel({ kind: "item", initial: pendingItemInput(row, data.units), queuedItem: row, canEdit: access.queueUpdate }); }
    else { const row = data.items.find(row => row.id === id); if (row) openPanel({ kind: "item", initial: itemInputFromRecord(row), itemId: id, canEdit: access.itemUpdate }); }
  }
  const deepLinkItemOpened = useRef(false);
  useEffect(() => {
    const id = initialItemId?.trim();
    if (!id || deepLinkItemOpened.current || !access.catalogView) return;
    const row = data.items.find((item) => item.id === id);
    if (!row) return;
    deepLinkItemOpened.current = true;
    openPanel({
      kind: "item",
      initial: itemInputFromRecord(row),
      itemId: id,
      canEdit: access.itemUpdate,
    });
  }, [initialItemId, data.items, access.catalogView, access.itemUpdate]);
  function exportItems() {
    const matching = filterCatalogItems(data.items, { query, quality, location }, data.units).filter(
      item =>
        (itemType === "all" || (item.itemType ?? "product") === itemType) &&
        (stock === "all" || Boolean(item.qtyPricingEnabled) === (stock === "tracked")) &&
        (minSale === null || !Number.isFinite(minSale) || item.saleRate >= minSale) &&
        (maxSale === null || !Number.isFinite(maxSale) || item.saleRate <= maxSale) &&
        (taxFilter === "all" || String(item.taxRate) === taxFilter),
    );
    const exportRows = [...matching].sort((a, b) => {
      const left = sort.key === "uomId" ? unitNames.get(a.uomId) ?? "" : a[sort.key];
      const right = sort.key === "uomId" ? unitNames.get(b.uomId) ?? "" : b[sort.key];
      const comparison = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), undefined, { numeric: true });
      return (sort.direction === "asc" ? comparison : -comparison) || a.id.localeCompare(b.id);
    });
    const url = URL.createObjectURL(new Blob([catalogCsv(exportRows, data.units, data.locations)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "items-products.csv"; link.click(); URL.revokeObjectURL(url);
  }
  function toggleAutoAdd() {
    start(async () => { try { const state = await setInvoiceCatalogSyncPausedAction(!data.paused); toast.success(state.paused ? "Invoice auto-add paused." : "Invoice auto-add resumed."); router.refresh(); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not update setting."); } });
  }
  function addSelected() {
    start(async () => {
      try {
        const result = await addPendingCatalogItems(selectedIds); if (!result.ok) { toast.error(result.message); return; }
        setResults(result.data.results); setSelected(new Set(result.data.results.filter(row => row.status === "failed").map(row => row.id)));
        const added = result.data.results.filter(row => row.status === "added").length; const existing = result.data.results.filter(row => row.status === "existing").length; const failed = result.data.results.filter(row => row.status === "failed").length;
        toast[failed ? "warning" : "success"](`${added} added · ${existing} already in catalog${failed ? ` · ${failed} need review` : ""}`);
        router.refresh();
      } catch (e) { toast.error(e instanceof Error ? e.message : "Could not add pending items."); }
    });
  }
  const hasFilters = tab === "catalog"
    ? Boolean(query || itemType !== "all" || stock !== "all" || quality !== "all" || location !== "all" || saleMin !== "" || saleMax !== "" || taxFilter !== "all")
    : Boolean(query);
  const pillBtn = "min-h-10 rounded-full bg-white px-4 text-sm font-semibold text-[#141413] transition-colors hover:bg-[#f1f0ec] disabled:opacity-50";
  const selectionPill = selectable && selectedIds.length ? <div role="toolbar" aria-label="Actions for selected items" className="pointer-events-auto flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-[28px] bg-[#141413] py-2 pl-5 pr-2 text-sm text-white shadow-[0_14px_36px_rgba(20,32,26,0.32)]">
    <span className="font-semibold tabular-nums">{selectedIds.length.toLocaleString()} selected</span>
    {availableIds.size > selectedIds.length ? <button type="button" className="min-h-10 rounded-lg px-1.5 text-white/80 underline-offset-2 hover:underline" onClick={() => setSelected(new Set(availableIds))}>Select all {availableIds.size.toLocaleString()}</button> : null}
    <button type="button" className="min-h-10 rounded-lg px-1.5 text-white underline-offset-2 hover:underline" onClick={() => setSelected(new Set())}>Clear</button>
    {tab === "pending" ? <button type="button" disabled={pending} onClick={addSelected} className="min-h-10 rounded-full bg-[#ded5fa] px-4 font-semibold text-[#2f2377] transition-colors hover:bg-[#eee9ff] disabled:opacity-60">{pending ? "Adding…" : "Add to catalog"}</button> : <>
      <button type="button" disabled={pending} onClick={() => setBulkSet("hsCode")} className={pillBtn}>Set HS code</button>
      <button type="button" disabled={pending} onClick={() => openPanel({ kind: "bulk", ids: selectedIds })} className="min-h-10 rounded-full bg-[#ded5fa] px-4 font-semibold text-[#2f2377] transition-colors hover:bg-[#eee9ff] disabled:opacity-60">Set tax %</button>
      <button type="button" disabled={pending} onClick={() => setBulkSet("uomId")} className={pillBtn}>Set unit</button>
      {tab === "catalog" && access.itemDelete ? <button type="button" disabled={pending} onClick={() => setConfirmDelete(true)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-destructive px-4 font-semibold text-white transition-colors hover:bg-destructive/90 disabled:opacity-60"><Trash2 className="size-4" aria-hidden />Delete</button> : null}
    </>}
  </div> : null;
  return <div className="erp-main-safe-bottom flex min-w-0 flex-col gap-5 pb-20 md:pb-8">
    <h1 className="sr-only">Items/Products</h1>
    <AppHeaderSlot><div className="flex min-w-0 items-center">
      <div className="flex min-w-0 items-center justify-end gap-2 xl:col-start-3">
        
        {tab === "locations" && access.locationCreate ? <Button type="button" className={`${ITEM_ACTION} w-full justify-between gap-2 md:w-auto`} onClick={() => openPanel({ kind: "location", canEdit: true })}>Add location <Plus className="size-4" /></Button> : null}
      </div>
    </div></AppHeaderSlot>
    {tab ? <section role="tabpanel" id="items-tab-panel" aria-labelledby={`items-tab-${tab}`} className="min-w-0 space-y-4">
      {tab === "pending" ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3"><div className="flex items-center gap-2 text-xs md:text-sm"><span className={`size-2 shrink-0 rounded-full ${data.paused ? "bg-amber-500" : "bg-emerald-500"}`} aria-hidden /><span className="font-medium">Invoice auto-add {data.paused ? "paused" : "on"}</span></div>{access.itemUpdate ? <Button variant="ghost" type="button" className={`${ITEM_ACTION} px-3 text-xs`} disabled={pending} onClick={toggleAutoAdd}>{pending ? <Spinner className="size-4" /> : null}{data.paused ? "Resume auto-add" : "Pause auto-add"}</Button> : null}</div> : null}
      {tab === "catalog" && access.itemCreate ? <Button type="button" className={cn(ITEM_ACTION, "w-full justify-center gap-2 md:hidden")} onClick={() => openPanel({ kind: "item", initial: defaultItemInput(data.units), canEdit: true })}>New item <Plus className="size-4" /></Button> : null}
      {tab === "locations" && access.locationCreate ? <Button type="button" className={cn(ITEM_ACTION, "w-full justify-center gap-2 md:hidden")} onClick={() => openPanel({ kind: "location", canEdit: true })}>Add location <Plus className="size-4" /></Button> : null}
      {tab === "catalog" && data.items.length > 0 ? <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[var(--radius-card)] bg-card px-4 py-3 md:px-5">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
          <svg width="48" height="48" viewBox="0 0 56 56" role="img" aria-label={`${health.pct} percent ready`} className="shrink-0"><circle cx="28" cy="28" r="22" fill="none" stroke="var(--color-field)" strokeWidth="6" /><circle cx="28" cy="28" r="22" fill="none" stroke="var(--color-forest, #1E4D3B)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(health.pct / 100) * 138.2} 138.2`} transform="rotate(-90 28 28)" /><text x="28" y="33" textAnchor="middle" fontSize="14" fontWeight="700" fill="currentColor">{health.pct}%</text></svg>
          <div className="min-w-0"><p className="text-sm font-semibold md:text-base">{health.attention === 0 ? "Catalog is ready for FBR invoicing" : "Catalog needs a few fixes for FBR"}</p><p className="text-xs text-muted-foreground md:text-[13px]">{health.ready.toLocaleString()} of {data.items.length.toLocaleString()} items have an HS code, a unit and a price.{health.attention ? ` ${health.attention.toLocaleString()} need attention.` : ""}</p></div>
        </div>
        {health.attention > 0 ? <div className="flex flex-wrap items-center gap-2">
          {health.noHs.length ? <button type="button" onClick={() => { setQuality("missing"); setPage(1); setSelected(new Set()); }} className="min-h-9 rounded-full bg-[var(--color-warning-tint)] px-3.5 text-xs font-semibold text-[var(--color-warning-ink)] transition-colors hover:brightness-95">{health.noHs.length} missing HS code</button> : null}
          {health.noUnit ? <button type="button" onClick={() => { setQuality("missing"); setPage(1); setSelected(new Set()); }} className="min-h-9 rounded-full bg-[var(--color-warning-tint)] px-3.5 text-xs font-semibold text-[var(--color-warning-ink)] transition-colors hover:brightness-95">{health.noUnit} without unit</button> : null}
          {health.zeroPrice ? <button type="button" onClick={() => { setSaleMin(""); setSaleMax("0"); setPage(1); setSelected(new Set()); }} className="min-h-9 rounded-full bg-[var(--color-warning-tint)] px-3.5 text-xs font-semibold text-[var(--color-warning-ink)] transition-colors hover:brightness-95">{health.zeroPrice} priced at 0</button> : null}
          {access.bulkUpdate && health.noHs.length ? <Button type="button" variant="outline" className={cn(ITEM_ACTION, "gap-2 border-[#E1E1F0] bg-card bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.14),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.10),transparent_60%)] hover:bg-card dark:border-border/80 max-md:w-full")} onClick={() => setFixHsOpen(true)}><GeminiMark className="size-4" /><span className="bg-gradient-to-r from-[#2F5BE0] to-[#7B4FD6] bg-clip-text font-semibold text-transparent dark:from-[#8FB0FF] dark:to-[#B79CFF]">Fix HS codes</span></Button> : null}
        </div> : null}
      </div> : null}
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card shadow-sm"><div className="space-y-4 p-4 md:p-5">
      <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center">
        <PlatformListToolbar query={query} onQueryChange={value => { setQuery(value); setPage(1); setSelected(new Set()); }} pageSize={pageSize} onPageSizeChange={value => { setPageSize(value); setPage(1); }} placeholder={tab === "locations" ? "Search locations" : "Search name, SKU, barcode or HS code"} searchLabel={`Search ${tab}`} hidePageSize controlClassName="md:h-11 md:min-h-11" />
        <div className="flex min-w-0 flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">{tab === "catalog" ? <><ItemTypeFilterSegment value={itemType} counts={typeCounts} className="max-w-full overflow-x-auto scrollbar-hide" onChange={value => { setItemType(value); setPage(1); setSelected(new Set()); }} /><Popover open={filtersOpen} onOpenChange={setFiltersOpen}><PopoverTrigger render={<Button type="button" variant="outline" className={cn(ITEM_ACTION, "relative shrink-0 gap-2 xl:px-3 xl:text-xs")} aria-label="Filters" />}><ListFilter className="size-4" /><span>Filters</span>{activeFilterCount > 0 ? <span className="rounded-full bg-[#274B3F] px-1.5 text-[11px] tabular-nums text-white">{activeFilterCount}</span> : null}</PopoverTrigger><PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] gap-4 rounded-2xl p-4" dir="ltr" lang="en"><PopoverTitle>Filters</PopoverTitle><div className="flex flex-col gap-1.5"><span className="text-xs text-muted-foreground">Stock</span><StockFilterSegment value={stock} onChange={value => { setStock(value); setPage(1); setSelected(new Set()); }} /></div><div className="grid grid-cols-2 gap-3"><div className="flex min-w-0 flex-col gap-1.5"><span className="text-xs text-muted-foreground">Details</span><ErpDropdown value={quality} aria-label="Filter item details" options={[{ value: "all", label: "Details · All", shortLabel: "Details" }, { value: "missing", label: `Missing details (${missing})` }]} onChange={value => { setQuality(value as "all" | "missing"); setPage(1); setSelected(new Set()); }} className={cn(ERP_TOOLBAR_CONTROL, "w-full")} truncateLabel /></div><div className="flex min-w-0 flex-col gap-1.5"><span className="text-xs text-muted-foreground">Location</span><ErpDropdown value={location} aria-label="Filter item location" matchTriggerWidth options={[{ value: "all", label: "Location · All", shortLabel: "Location" }, { value: "unassigned", label: "Unassigned" }, ...data.locations.map(row => ({ value: row.id, label: row.name }))]} onChange={value => { setLocation(value); setPage(1); setSelected(new Set()); }} className={cn(ERP_TOOLBAR_CONTROL, "w-full")} truncateLabel /></div></div><div className="grid grid-cols-3 gap-x-2 gap-y-1.5"><span className="col-span-2 text-xs text-muted-foreground">Sale rate (PKR)</span><span className="text-xs text-muted-foreground">Tax %</span><div className="col-span-2 flex gap-2"><input inputMode="numeric" aria-label="Minimum sale rate" placeholder="Min" value={saleMin} onChange={event => { setSaleMin(event.target.value.replace(/[^0-9.]/g, "")); setPage(1); }} className="h-10 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-sm" /><input inputMode="numeric" aria-label="Maximum sale rate" placeholder="Max" value={saleMax} onChange={event => { setSaleMax(event.target.value.replace(/[^0-9.]/g, "")); setPage(1); }} className="h-10 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-sm" /></div><ErpDropdown value={taxFilter} aria-label="Filter item tax rate" options={[{ value: "all", label: "Tax · All" }, ...taxOptions.map(rate => ({ value: String(rate), label: `${rate}%` }))]} onChange={value => { setTaxFilter(value); setPage(1); setSelected(new Set()); }} className={cn(ERP_TOOLBAR_CONTROL, "w-full")} truncateLabel /></div><div className="flex justify-between gap-2 pt-1"><Button type="button" variant="ghost" onClick={resetFilters} disabled={activeFilterCount === 0}>Clear all</Button><Button type="button" onClick={() => setFiltersOpen(false)}>Done</Button></div></PopoverContent></Popover>{access.catalogView ? <AppLink href="/maintain/import?tab=items" className={cn(buttonVariants({ variant: "outline" }), "size-11 shrink-0 gap-2 rounded-xl md:h-10 md:w-auto md:min-h-10 md:px-3")} aria-label={`${t("common.import")} CSV`}><ArrowDownToLine className="size-4" /><span className="hidden md:inline">{t("common.import")}</span></AppLink> : null}<Button type="button" variant="outline" className="size-11 shrink-0 gap-2 rounded-xl md:h-10 md:w-auto md:min-h-10 md:px-3" aria-label="Export filtered items as CSV" disabled={!rows.length} onClick={exportItems}><ArrowUpFromLine className="size-4" /><span className="hidden md:inline">Export</span></Button>{access.itemCreate ? <Button type="button" className={cn(ITEM_ACTION, "hidden shrink-0 gap-2 md:inline-flex")} onClick={() => openPanel({ kind: "item", initial: defaultItemInput(data.units), canEdit: true })}>New item <Plus className="size-4" /></Button> : null}</> : null}</div>
      </div>
            <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title={`Delete ${selectedIds.length} selected ${selectedIds.length === 1 ? "item" : "items"}?`} description="Items already used on an invoice or document are kept. This cannot be undone." confirmLabel="Delete" confirmVariant="destructive" onConfirm={async () => { const result = await deleteItems(selectedIds); if (!result.ok) { toast.error(result.message); return; } toast.success(result.kept ? `${result.deleted} deleted, ${result.kept} kept because they are used on documents` : `${result.deleted} deleted`); setSelected(new Set()); router.refresh(); }} />
      {tab === "pending" && results.length ? <div role="status" className="rounded-2xl bg-card p-4"><div className="flex items-center justify-between gap-3"><p className="text-sm font-medium">{results.filter(row => row.status === "added").length} added · {results.filter(row => row.status === "existing").length} already in catalog · {results.filter(row => row.status === "failed").length} need review</p><Button size="icon" variant="ghost" className="size-11 rounded-xl" aria-label="Dismiss addition results" onClick={() => setResults([])}><X className="size-4" /></Button></div><ul className="mt-2 space-y-2">{results.map(row => <li key={row.id} className={`flex items-start gap-2 text-xs ${row.status === "failed" ? "text-destructive" : "text-muted-foreground"}`}>{row.status === "failed" ? <AlertCircle className="mt-0.5 size-3 shrink-0" /> : <Check className="mt-0.5 size-3 shrink-0" />}<span className="break-words">{row.name}: {row.status === "failed" ? row.message : row.status === "existing" ? "Already in catalog" : "Added"}</span></li>)}</ul></div> : null}
      {total === 0 ? <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)]/40 p-8 text-center">{tab === "locations" ? <MapPin className="mb-4 size-8 text-muted-foreground" strokeWidth={1.5} /> : tab === "pending" ? <Inbox className="mb-4 size-8 text-muted-foreground" strokeWidth={1.5} /> : <Package className="mb-4 size-8 text-muted-foreground" strokeWidth={1.5} />}<h2 className="text-base font-semibold">{hasFilters ? "No matching results" : tab === "pending" ? "No pending invoice items" : tab === "locations" ? "No inventory locations yet" : "Your catalog is empty"}</h2><p className="mt-2 max-w-sm text-sm text-muted-foreground">{hasFilters ? "Try another search or clear the filters." : tab === "pending" ? data.paused ? "New items typed on sale invoices will appear here for review." : "Invoice auto-add is on. Pause it to review new items here." : tab === "locations" ? "Add a location for your inventory." : "Add your first item to start building the catalog."}</p>{hasFilters ? <Button variant="outline" className={`${ITEM_ACTION} mt-5`} onClick={clearFilters}>Clear filters</Button> : null}</div> : tab === "locations" ? <>
        <div className="hidden md:block"><PlatformTableShell embedded aria-label="Inventory locations"><thead className="bg-[var(--color-field)]/60"><tr><th className={PLATFORM_TABLE_HEAD}>Location</th><th className={PLATFORM_TABLE_HEAD}>Default</th><th className={PLATFORM_TABLE_HEAD}><span className="sr-only">Open location</span></th></tr></thead><tbody>{locationRows.map(row => <tr key={row.id} className={PLATFORM_TABLE_ROW}><td className={PLATFORM_TABLE_CELL}><button type="button" className="min-h-11 cursor-pointer text-left text-sm font-semibold hover:underline" onClick={() => openPanel({ kind: "location", location: row, canEdit: access.locationUpdate })}>{row.name}</button></td><td className={PLATFORM_TABLE_CELL}>{row.isDefault ? <span className="text-xs font-medium text-[var(--color-success-ink)]">Default location</span> : <span className="text-muted-foreground">—</span>}</td><td className={`${PLATFORM_TABLE_CELL} text-right`}><Button variant="ghost" size="icon" className="size-11 rounded-xl" aria-label={`Open ${row.name}`} onClick={() => openPanel({ kind: "location", location: row, canEdit: access.locationUpdate })}><ChevronRight className="size-4" /></Button></td></tr>)}</tbody></PlatformTableShell></div>
        <PlatformMobileCardList className="rounded-none border-0 bg-transparent md:hidden">{locationRows.map(row => <div key={row.id} className="flex items-center justify-between gap-3 p-4"><div className="min-w-0"><button type="button" className="min-h-11 cursor-pointer break-words text-left text-sm font-semibold" onClick={() => openPanel({ kind: "location", location: row, canEdit: access.locationUpdate })}>{row.name}</button>{row.isDefault ? <p className="text-xs text-[var(--color-success-ink)]">Default location</p> : null}</div><Button variant="ghost" size="icon" className="size-11 shrink-0 rounded-xl" aria-label={`Open ${row.name}`} onClick={() => openPanel({ kind: "location", location: row, canEdit: access.locationUpdate })}><ChevronRight className="size-4" /></Button></div>)}</PlatformMobileCardList>
      </> : <CatalogList embedded rows={pageRows} units={data.units} selected={effectiveSelected} selectable={selectable} onSelect={select} onSelectPage={selectPage} onOpen={openItem} onStock={id => { const row = pageRows.find(item => item.id === id); if (row) setStockTarget({ id: row.id, name: row.name, qty: row.qtyPricingQty }); }} sort={sort} onSort={key => setSort(previous => ({ key, direction: previous.key === key && previous.direction === "asc" ? "desc" : "asc" }))} />}
      <div className="flex min-w-0 flex-col gap-3 border-t border-[var(--color-border-subtle)] pt-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 max-md:[&_button]:size-11 max-md:[&_button]:rounded-xl"><PlatformListFooter page={safePage} pageSize={Number(pageSize)} total={total} onPage={setPage} /></div>
        {total > 0 ? <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto"><span className="text-xs text-muted-foreground">Rows per page</span><div className="w-24"><ErpDropdown value={pageSize} aria-label="Rows per page" options={PLATFORM_PAGE_SIZE_OPTIONS.map(option => ({ ...option, label: option.value, shortLabel: option.value }))} onChange={value => { setPageSize(value); setPage(1); }} className={cn(ERP_TOOLBAR_CONTROL, "w-full")} compact /></div></div> : null}
      </div>
      </div></div>
      <AnimatePresence>
        {selectionPill ? <motion.div key="bulk-pill" initial={reduceMotion ? false : { opacity: 0, scale: 0.9, y: 16 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 16 }} transition={{ duration: reduceMotion ? 0 : 0.28, ease: [0.2, 0.8, 0.2, 1] }} className="pointer-events-none sticky bottom-3 z-[60] flex justify-center pt-2 will-change-transform">{selectionPill}</motion.div> : null}
      </AnimatePresence>
    </section> : null}
    {panel?.kind === "item" ? <ItemEditorPanel key={panel.key} open={panelOpen} returnFocus={panel.returnFocus} initial={panel.initial} itemId={panel.itemId} queuedItem={panel.queuedItem} units={data.units} locations={data.locations} canEdit={panel.canEdit} onSaved={() => { if (window.location.search) router.refresh(); }} onClose={closePanel} /> : null}
    {panel?.kind === "location" ? <LocationEditorPanel key={panel.key} open={panelOpen} returnFocus={panel.returnFocus} location={panel.location} canEdit={panel.canEdit} onSaved={() => router.refresh()} onClose={closePanel} /> : null}
    {panel?.kind === "bulk" ? <BulkTaxPanel key={panel.key} open={panelOpen} returnFocus={panel.returnFocus} selectedIds={panel.ids} canApply={access.bulkUpdate} onSaved={() => { if (window.location.search) router.refresh(); }} onClose={closePanel} /> : null}
    <StockAdjustDialog item={stockTarget} onClose={() => setStockTarget(null)} onDone={() => router.refresh()} />
    {fixHsOpen ? <FixHsDialog items={health.noHs.map(item => ({ id: item.id, name: item.name, sku: item.sku }))} onClose={() => setFixHsOpen(false)} onDone={() => router.refresh()} /> : null}
    {bulkSet ? <BulkSetDialog field={bulkSet} ids={selectedIds} units={data.units} onClose={() => setBulkSet(null)} onDone={() => { setSelected(new Set()); router.refresh(); }} /> : null}
  </div>;
}
