"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { applyClientWhatsAppBillingView } from "@/lib/collections/client-billing-search";
import { DestinationChoice } from "@/components/collections/whatsapp-billing/destination-choice";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { parentSendChoice } from "@/lib/collections/parent-routing";
import { useLoadingRouter } from "@/components/loading/loading-provider";
import { CalendarClock, ChevronRight, Filter, RefreshCw, Send, TestTube2, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { loadWhatsAppBillingSelectionWindow } from "@/actions/whatsapp-billing";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { BillingInvoiceRowsSkeleton, BillingQueueSkeleton } from "@/components/collections/billing-skeletons";
import {
  COLLECTIONS_ROW_FOCUS,
  COLLECTIONS_SELECTION_CLEAR_BTN,
  COLLECTIONS_SELECTION_PRIMARY_BTN,
  COLLECTIONS_SELECTION_SECONDARY_BTN,
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_CHECK_CELL,
  COLLECTIONS_TABLE_CHECK_HEAD,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  COLLECTIONS_TOOLBAR_BTN,
  COLLECTIONS_TOOLBAR_CONTROL,
  COLLECTIONS_TOOLBAR_DIVIDER,
  COLLECTIONS_TOOLBAR_ICON_BTN,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  CollectionsDueCell,
  CollectionsSelectionBar,
  CollectionsSelectionSummary,
  CollectionsTableBodyShell,
  CollectionsTablePagination,
  CollectionsTableStateBox,
  CollectionsTableStickyBar,
  SelectPop,
  collectionsDisplayDate,
  collectionsTableRowClass,
} from "@/components/collections/collections-table";
import { RECEIVABLE_WORKSPACE_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { ERP_FORM_OUTLINE_BTN, ERP_FORM_PRIMARY_BTN, ErpFormDialog } from "@/components/ui/erp-form-dialog";
import { ErpAsideFooter, ErpAsideIdentity, ErpAsideProgress, ErpAsideStatus } from "@/components/ui/erp-dialog-aside";
import { BillingMetrics } from "@/components/collections/billing-metrics";
import { defaultBillingFilters, type AgeBucket, type AmountBucket, type BillingFilters, type BillingSelectBy } from "@/lib/collections/whatsapp-billing/filters";
import { BILLING_SELECTION_LIMIT, billingPaymentTone, billingPaymentToneClass } from "@/lib/collections/whatsapp-billing/workspace";
import type { BillingListResult, BillingRow, BillingSelectionRow } from "@/lib/collections/whatsapp-billing/types";
import { businessDateIso } from "@/lib/collections/status";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BillingFilterFields, filterChips, PERIOD_OPTIONS } from "./billing-filters";
import { useDragSelect } from "../use-drag-select";
import { BillingButton, BillingDrawer, BillingField, BillingRowMenu, BillingState, BillingStatus, errorText, phoneLabel, showWhen } from "./billing-ui";
import { ContactDialog } from "./contact-dialogs";
import { SearchAssistNotice } from "@/components/collections/search-assist-notice";
import { NotOnWhatsAppBadge } from "@/components/whatsapp/inbox/not-on-whatsapp-badge";
import { useNotOnWhatsApp } from "@/components/whatsapp/use-not-on-whatsapp";

type Props = {
  data: BillingListResult | null; loading: boolean; error: string; filters: BillingFilters;
  selected: ReadonlyMap<string, BillingSelectionRow>; canSend: boolean; canAutomate: boolean;
  onFilters: (patch: Partial<BillingFilters>) => void; onAdd: (rows: BillingSelectionRow[]) => void;
  onToggle: (row: BillingRow) => void; onRemove?: (ids: string[]) => void; onClear: () => void;
  onCompose: (route: { destination: "parent" | "member"; expectedParentId: string | null }) => void;
  onMoveToMonthly?: () => void; onOpenMonthly?: () => void; onAutomate: () => void; onTest: () => void; refresh: () => void;
  moving?: boolean;
  variant?: "pending" | "monthly";
};

function DueLabel({ row }: { row: BillingRow }) {
  const today = row.dueDate === businessDateIso() && row.balance > 0.005 && row.receivableStatus !== "written_off";
  return <CollectionsDueCell dueDate={row.dueDate} overdue={row.ageDays > 0} overdueDays={row.ageDays} dueToday={today} />;
}

function SendDayCount({ row }: { row: BillingRow }) {
  const offset = row.dueOffsetDays ?? row.ageDays;
  if (row.receivableStatus === "paid" || (row.balance <= 0.005 && row.receivableStatus !== "written_off")) {
    return <span className="text-sm font-semibold tabular-nums text-[var(--color-success-ink)]">Paid</span>;
  }
  if (row.receivableStatus === "written_off") return <span className="text-sm font-medium text-muted-foreground">Closed</span>;
  if (!row.dueDate) return <span className="text-xs text-muted-foreground">No due date</span>;
  if (offset > 0) return <span className="text-sm font-semibold tabular-nums text-destructive">{offset.toLocaleString("en-PK")}d overdue</span>;
  if (offset === 0) return <span className="text-sm font-semibold tabular-nums">Due today</span>;
  return <span className="text-sm font-semibold tabular-nums">{Math.abs(offset).toLocaleString("en-PK")}d to send</span>;
}

function needsInvoice(row: BillingRow) {
  return !row.hasCollectionInvoice && row.receivableStatus !== "paid" && row.receivableStatus !== "written_off" && row.balance > 0.005;
}

function blockedReason(row: BillingRow) {
  if (row.awaitingFbr) return "Awaiting FBR";
  if (row.doNotMessage) return "Opted out";
  if (row.phoneProblem === "missing") return "Missing phone";
  if (!row.phoneOk) return "Invalid phone";
  if (row.receivableStatus === "written_off") return "Closed";
  if (row.receivableStatus === "paid" || row.balance <= 0.005) return "Paid";
  return "Not selectable";
}

function WhatsAppNote({ row }: { row: BillingRow }) {
  if (needsInvoice(row)) return <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Invoice is made on send</p>;
  return <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{row.lastSentAt ? showWhen(row.lastSentAt) : "No reminder sent"}</p>;
}

function BalanceNote({ row, scope }: { row: BillingRow; scope: "pending" | "monthly" }) {
  const tone = billingPaymentTone(row, scope);
  if (tone === "paid") return <p className="mt-1 text-[11px] font-medium text-[var(--color-success-ink)]">Fully paid</p>;
  if (tone === "partial") return <p className="mt-1 text-[11px] font-medium text-[var(--color-warning-ink)]">Part paid</p>;
  return null;
}

export function PendingQueue({ data: rawData, loading, error, filters, selected, canSend, canAutomate, onFilters, onAdd, onToggle, onRemove, onClear, onCompose, onMoveToMonthly, onOpenMonthly, onAutomate, onTest, refresh, moving = false, variant = "pending" }: Props) {
  const notOnWhatsApp = useNotOnWhatsApp();
  const router = useLoadingRouter();
  const monthly = variant === "monthly";
  const [query, setQuery] = useState(filters.q);
  const deferredQuery = useDeferredValue(query);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [filterError, setFilterError] = useState("");
  const [detail, setDetail] = useState<BillingRow | null>(null);
  const [contact, setContact] = useState<BillingRow | null>(null);
  const [selecting, setSelecting] = useState(false);
  const scope = variant === "monthly" ? "monthly" : "pending";
  useEffect(() => { setQuery(filters.q); }, [filters.q]);
  useEffect(() => { const timer = window.setTimeout(() => { if (query !== filters.q) onFilters({ q: query }); }, 300); return () => window.clearTimeout(timer); }, [query, filters.q, onFilters]);
  // When `allRows` is present, filter/sort/paginate instantly in memory (no skeleton flash or server round-trip).
  const data = useMemo(
    () => (rawData?.allRows ? applyClientWhatsAppBillingView(rawData, filters, deferredQuery) : rawData),
    [rawData, filters, deferredQuery],
  );
  const chips = filterChips(filters).filter((chip) => !Object.hasOwn(chip.clear, "overdueOnly"));
  const visibleRows = data?.rows ?? [];
  const skeletonCount = Math.min(filters.pageSize, Math.max(visibleRows.length, 6));
  // "Select this page" and the header checkbox take every selectable row, including rows missing a phone,
  // so they match the row checkboxes and drag-select.
  const pageRows = visibleRows.filter((row) => row.selectable);
  const allPage = pageRows.length > 0 && pageRows.every((row) => selected.has(row.id));
  const somePage = pageRows.some((row) => selected.has(row.id));
  const selectedTotal = [...selected.values()].reduce((sum, row) => sum + row.balance, 0);
  const parentChoice = parentSendChoice([...selected.values()]);
  const parentChoiceKey = parentChoice.ok ? `ok:${parentChoice.parentId}` : `no:${parentChoice.reason}`;
  const [destination, setDestination] = useState<"parent" | "member">("member");
  useEffect(() => {
    setDestination(parentChoiceKey.startsWith("ok:") ? "parent" : "member");
  }, [parentChoiceKey]);
  const canSelect = canSend || canAutomate;
  const fuzzyReadOnly = Boolean(data?.searchAssist);
  const canSelectNow = canSelect && !fuzzyReadOnly;
  // Press a row checkbox and drag to select or deselect a run of rows; the list scrolls at its edges.
  const { dragging, bindCheckboxCell, consumeClick } = useDragSelect({
    orderedIds: visibleRows.map((row) => row.id),
    isSelected: (id) => selected.has(id),
    canSelect: (id) => pageRows.some((row) => row.id === id),
    enabled: canSelectNow && !loading,
    onApply: (updates) => {
      const on = new Set(updates.filter(([, value]) => value).map(([id]) => id));
      const off = updates.filter(([id, value]) => !value && selected.has(id)).map(([id]) => id);
      // Send the whole painted range each step, so a step that lands before a re-render is not lost.
      if (on.size) onAdd(pageRows.filter((row) => on.has(row.id)));
      if (off.length) { if (onRemove) onRemove(off); else pageRows.filter((row) => off.includes(row.id)).forEach((row) => onToggle(row)); }
    },
  });
  useEffect(() => {
    if (!fuzzyReadOnly) return;
    if (selected.size) onClear();
    setContact(null);
  }, [fuzzyReadOnly, selected.size, onClear]);
  const selectionOptions = [
    { value: "page", label: "Select this page" }, { value: "all", label: (data?.summary.readyCount ?? 0) > BILLING_SELECTION_LIMIT ? "Select first 1,000 matching" : "Select all matching" },
    { value: "clear", label: "Clear selection" },
    ...["company", "employee", "individual"].map((value) => ({ value: `type:${value}`, label: `Type · ${value.charAt(0).toUpperCase() + value.slice(1)}` })),
    ...[{ value: "current", label: "Not overdue" }, { value: "1-7", label: "1–7 days overdue" }, { value: "8-30", label: "8–30 days overdue" }, { value: "31-60", label: "31–60 days overdue" }, { value: "61+", label: "61+ days overdue" }].map((item) => ({ value: `age:${item.value}`, label: item.label })),
    ...[{ value: "under-10k", label: "Balance · under 10,000" }, { value: "10k-50k", label: "Balance · 10,000–50,000" }, { value: "50k-100k", label: "Balance · 50,000–100,000" }, { value: "over-100k", label: "Balance · over 100,000" }].map((item) => ({ value: `amount:${item.value}`, label: item.label })),
    ...(data?.parties ?? []).map((name) => ({ value: `party:${name}`, label: `Party · ${name}` })),
  ];
  function menuSelectBy(value: string): BillingSelectBy | null {
    if (value === "all") return { kind: "all" };
    if (value === "type:company" || value === "type:employee" || value === "type:individual") return { kind: "partyType", partyType: value.slice(5) as "company" | "employee" | "individual" };
    if (value.startsWith("party:")) return { kind: "party", partyName: value.slice(6) };
    const age = value.startsWith("age:") ? value.slice(4) : "";
    if (age === "current" || age === "1-7" || age === "8-30" || age === "31-60" || age === "61+") return { kind: "age", bucket: age as AgeBucket };
    const amount = value.startsWith("amount:") ? value.slice(7) : "";
    if (amount === "under-10k" || amount === "10k-50k" || amount === "50k-100k" || amount === "over-100k") return { kind: "amount", bucket: amount as AmountBucket };
    return null;
  }
  async function selectBy(value: string) {
    if (!data || loading || selecting || fuzzyReadOnly) return;
    if (value === "clear") { onClear(); return; }
    if (value === "page") { onAdd(pageRows); return; }
    const select = menuSelectBy(value);
    if (!select) return;
    setSelecting(true);
    try {
      const window = await loadWhatsAppBillingSelectionWindow(filters, select, monthly ? "monthly" : "open");
      onAdd(window.rows);
      if (window.capped) toast.message("Selected the first 1,000 matching invoices.");
    } catch (err) { toast.error(errorText(err)); }
    finally { setSelecting(false); }
  }
  function editContact(row: BillingRow) { setDetail(null); setContact(row); }
  function openReceivable(row: BillingRow) {
    // The ledger skeleton is the only loader. A second route overlay would stack on it.
    router.push(`/collections/receivables?receivableId=${encodeURIComponent(row.id)}`, { feedback: "silent" });
  }
  const rowActions = (row: BillingRow) => [
    { label: "Invoice details", onClick: () => setDetail(row) },
    ...(canSend && !fuzzyReadOnly ? [{ label: "Edit contact", onClick: () => editContact(row) }] : []),
    { label: "Open receivable", onClick: () => openReceivable(row) },
  ];
  const emptyTitle = monthly ? (chips.length || filters.overdueOnly ? "No matching monthly invoices" : "No monthly invoices") : (chips.length || filters.overdueOnly ? "No matching invoices" : "No pending invoices");
  const emptyDetail = monthly ? (chips.length || filters.overdueOnly ? "Change or clear your filters to see more invoices." : "Move invoices here from To remind. Paid rows stay on this list and turn green.") : (chips.length || filters.overdueOnly ? "Change or clear your filters to see more invoices." : "One-off invoices with an outstanding balance will appear here.");
  const rowCheckbox = (row: BillingRow) => (
    <Checkbox
      checked={selected.has(row.id)}
      disabled={!canSelectNow || !row.selectable}
      title={!row.selectable && canSelectNow ? blockedReason(row) : undefined}
      aria-label={`Select ${row.invoiceNo}`}
      onCheckedChange={() => { if (consumeClick()) return; onToggle(row); }}
    />
  );

  if (loading && !data && !error) return <BillingQueueSkeleton channel="whatsapp" monthly={monthly} canSelect={canSelect} canTest={canSend} />;
  return <section className="flex min-w-0 flex-col gap-4" aria-label={monthly ? "Monthly billing" : "Pending cash reminders"}>
    <BillingMetrics summary={data?.summary} loading={loading} monthly={monthly} readyLabel="Ready to remind" readyCaption="Eligible now" blockedCaption="Contact or opt-out" />
    {!monthly && data?.monthlyBridge && data.monthlyBridge.count > 0 ? <p className="text-xs text-muted-foreground"><button type="button" className="cursor-pointer font-medium text-foreground underline decoration-current/40 underline-offset-2 hover:decoration-current" onClick={() => (onOpenMonthly ? onOpenMonthly() : router.push("/collections/whatsapp?tab=monthly"))}>Monthly billing</button> · {data.monthlyBridge.count.toLocaleString("en-PK")} open · {pkr(data.monthlyBridge.outstanding)}</p> : null}

    <div className="min-w-0" aria-busy={loading}>
      <CollectionsTableStickyBar>
        <div className="flex flex-wrap items-center gap-2">
          <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
            <PlatformSearchField value={query} onChange={setQuery} placeholder="Search party, phone…" aria-label={monthly ? "Search monthly invoices" : "Search party, invoice or phone"} inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT} />
          </div>
          <ErpDropdown
            aria-label="Date period"
            value={filters.period}
            options={PERIOD_OPTIONS}
            onChange={(value) => { if (value === "custom") { setDraft({ ...filters, period: "custom" }); setFilterError(""); setFilterOpen(true); } else onFilters({ period: value as BillingFilters["period"], from: "", to: "" }); }}
            className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
            matchTriggerWidth
            compact
          />
          <Button
            variant={filters.overdueOnly ? "default" : "outline"}
            aria-pressed={filters.overdueOnly}
            className={cn(COLLECTIONS_TOOLBAR_BTN, filters.overdueOnly && RECEIVABLE_WORKSPACE_ACTION_BTN)}
            onClick={() => onFilters({ overdueOnly: !filters.overdueOnly })}
          >
            Overdue
          </Button>
          {canSelect ? (
            <ErpDropdown
              aria-label="Select invoices"
              triggerLabel={selecting ? "Selecting…" : "Select invoices"}
              value=""
              options={selectionOptions}
              onChange={(value) => void selectBy(value)}
              disabled={loading || selecting || fuzzyReadOnly || !data?.schemaReady || !data.total}
              className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-32 shrink-0")}
              matchTriggerWidth
              compact
            />
          ) : null}
          <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
          {canSend ? (
            <Button
              variant="outline"
              onClick={onTest}
              disabled={loading || fuzzyReadOnly || !data?.schemaReady}
              aria-label="Send test message"
              title="Send test message"
              className={COLLECTIONS_TOOLBAR_ICON_BTN}
            >
              <TestTube2 className="size-4" aria-hidden />
            </Button>
          ) : null}
          <Button
            variant="outline"
            aria-label="Filters"
            title="Filters"
            onClick={() => { setDraft(filters); setFilterError(""); setFilterOpen(true); }}
            className={COLLECTIONS_TOOLBAR_ICON_BTN}
          >
            <Filter className="size-4" aria-hidden />
            {chips.length ? <span className="erp-card-tone-violet absolute -end-1 -top-1 flex size-4 items-center justify-center rounded-full bg-[var(--color-violet-soft)] text-[10px] font-medium leading-none text-[var(--color-ink)]">{chips.length}</span> : null}
          </Button>
          <Button
            variant="outline"
            aria-label="Refresh invoices"
            title="Refresh invoices"
            disabled={loading}
            onClick={refresh}
            className={COLLECTIONS_TOOLBAR_ICON_BTN}
          >
            <RefreshCw className={cn("size-4", loading && "animate-spin motion-reduce:animate-none")} aria-hidden />
          </Button>
        </div>
        {chips.length ? <div className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => <button key={chip.label} type="button" className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-lg bg-muted px-2.5 text-xs focus-visible:outline-2 focus-visible:outline-ring md:min-h-9" onClick={() => onFilters(chip.clear)} aria-label={`Remove filter ${chip.label}`}><span className="truncate">{chip.label}</span><X className="size-3 shrink-0" /></button>)}
          <button type="button" onClick={() => onFilters({ ...defaultBillingFilters(), pageSize: filters.pageSize })} className="min-h-11 cursor-pointer px-2 text-xs text-muted-foreground hover:text-foreground md:min-h-9">Clear filters</button>
        </div> : null}
        {selected.size > 0 && !fuzzyReadOnly ? <CollectionsSelectionBar aria-label="Selection actions">
          <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between xl:gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <CollectionsSelectionSummary large count={selected.size} total={pkr(selectedTotal)} />
              {canSend ? <>
                <span aria-hidden className="hidden h-5 w-px bg-current/15 sm:block" />
                <DestinationChoice compact name={`billing-destination-${variant}`} rows={[...selected.values()]} destination={destination} onChange={setDestination} />
              </> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
              <Button variant="ghost" className={COLLECTIONS_SELECTION_CLEAR_BTN} onClick={onClear}>Clear</Button>
              {!monthly && onMoveToMonthly ? <Button variant="outline" disabled={loading || moving} onClick={onMoveToMonthly} className={cn(COLLECTIONS_SELECTION_SECONDARY_BTN, "flex-1 sm:flex-none")}><CalendarClock className="size-4" aria-hidden />Move to Monthly</Button> : null}
              {!monthly && canAutomate ? <Button variant="outline" disabled={loading} onClick={onAutomate} className={cn(COLLECTIONS_SELECTION_SECONDARY_BTN, "flex-1 sm:flex-none")}><Zap className="size-4" aria-hidden />Automate</Button> : null}
              {canSend ? <Button variant="default" disabled={loading || moving || !data?.schemaReady} onClick={() => onCompose({ destination: parentChoice.ok ? destination : "member", expectedParentId: parentChoice.ok && destination === "parent" ? parentChoice.parentId : null })} className={cn(COLLECTIONS_SELECTION_PRIMARY_BTN, "flex-1 sm:flex-none")}><Send className="size-4" aria-hidden />{monthly ? "Send WhatsApp" : "Send messages"}</Button> : null}
            </div>
          </div>
        </CollectionsSelectionBar> : null}
      </CollectionsTableStickyBar>

      {data?.truncated ? <p role="status" className="border-x border-b border-[var(--color-border-subtle)] bg-card px-4 py-2 text-xs text-destructive md:px-5">{monthly ? "Showing the first 20,000 monthly invoices. Totals can be incomplete until the list is narrowed." : "Showing the first 20,000 open invoices. Totals can be incomplete until the list is narrowed."}</p> : null}
      {data?.searchCapped ? <p role="status" className="border-x border-b border-[var(--color-border-subtle)] bg-card px-4 py-2 text-xs text-muted-foreground md:px-5">Invoice search stopped at 500 matches. Narrow the search to see a complete result.</p> : null}
      {data?.searchAssist ? <SearchAssistNotice assist={data.searchAssist} onAccept={(suggestion) => { setQuery(suggestion); onFilters({ q: suggestion, page: 1 }); }} /> : null}

      {error ? <CollectionsTableStateBox><BillingState error title="Could not load invoices" detail={error} onRetry={refresh} /></CollectionsTableStateBox>
        : !data?.schemaReady ? <CollectionsTableStateBox><BillingState title={monthly ? "Monthly billing is unavailable" : "WhatsApp billing is unavailable"} detail={monthly ? "The monthly billing column is not on this database yet. Apply the cadence migration, then refresh." : "The billing setup is not available on this database. Try refreshing after setup is complete."} onRetry={refresh} /></CollectionsTableStateBox>
        : loading ? <BillingInvoiceRowsSkeleton channel="whatsapp" count={skeletonCount} monthly={monthly} />
        : !visibleRows.length ? <CollectionsTableStateBox><BillingState title={emptyTitle} detail={emptyDetail} action={chips.length ? <BillingButton onClick={() => onFilters({ ...defaultBillingFilters(), pageSize: filters.pageSize })}>Clear filters</BillingButton> : undefined} /></CollectionsTableStateBox>
        : <>
          <CollectionsTableBodyShell dragging={dragging} minWidth={850} ariaLabel={monthly ? "Monthly billing invoices" : "Pending reminder invoices"}>
            <thead className={COLLECTIONS_TABLE_THEAD}><tr>
              <th scope="col" className={COLLECTIONS_TABLE_CHECK_HEAD}>
                <Checkbox
                  checked={allPage}
                  indeterminate={somePage && !allPage}
                  disabled={!canSelectNow || !pageRows.length}
                  aria-label="Select this page"
                  onCheckedChange={() => { if (allPage) { if (onRemove) onRemove(pageRows.map((row) => row.id)); else pageRows.forEach((row) => onToggle(row)); } else onAdd(pageRows); }}
                />
              </th>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48")}>Party</th>
              <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Invoice</th>
              {monthly ? <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Days</th> : null}
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Outstanding</th>
              <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Due</th>
              <th scope="col" className={COLLECTIONS_TABLE_HEAD}>WhatsApp</th>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
            </tr></thead>
            <tbody>{visibleRows.map((row) => <tr key={row.id} data-row-id={row.id} aria-selected={selected.has(row.id)} className={collectionsTableRowClass(selected.has(row.id), monthly ? billingPaymentToneClass(billingPaymentTone(row, scope)) : undefined)}>
              <td className={COLLECTIONS_TABLE_CHECK_CELL} {...bindCheckboxCell(row.id)}><SelectPop selected={selected.has(row.id)}>{rowCheckbox(row)}</SelectPop></td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64")}>
                <button type="button" onClick={() => setDetail(row)} className={cn(COLLECTIONS_ROW_FOCUS, "flex min-h-11 w-full items-center gap-3 text-left hover:underline")}>
                  <PartyAvatar name={row.partyName} phone={row.phone} />
                  <span className="min-w-0 space-y-1">
                    <span className="line-clamp-2 block font-medium leading-5">{row.partyName}</span>
                    <span className="block text-[11px] text-muted-foreground">{row.partyTypeLabel} · <span className={cn("whitespace-nowrap tabular-nums", !row.phoneOk && "text-[var(--color-warning-ink)]")}>{phoneLabel(row.phone)}</span>{notOnWhatsApp(row.phone) ? <NotOnWhatsAppBadge compact className="ms-1.5 align-middle" /> : null}</span>
                  </span>
                </button>
                {row.doNotMessage ? <p className="mt-1 text-xs text-muted-foreground">Opted out</p> : null}
              </td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                <button type="button" onClick={() => setDetail(row)} className={cn(COLLECTIONS_ROW_FOCUS, "block text-left text-sm font-medium hover:underline")}>{row.invoiceNo}</button>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">{row.invoiceDate ? collectionsDisplayDate(row.invoiceDate) : "—"}</p>
                {row.awaitingFbr ? <span title={row.awaitingFbr} className="mt-1 inline-flex w-fit items-center rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-medium text-red-800 dark:bg-red-500/15 dark:text-red-300">Awaiting FBR</span> : row.recurring ? <span className="mt-1 inline-flex w-fit items-center rounded-full bg-[var(--color-violet-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-ink-solid)]">Recurring</span> : null}
              </td>
              {monthly ? <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}><SendDayCount row={row} /></td> : null}
              <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap text-right tabular-nums")}>
                <p className="font-medium">{pkr(row.balance)}</p>
                <p className="mt-1 text-xs text-muted-foreground">of {pkr(row.amount)}</p>
                <BalanceNote row={row} scope={scope} />
              </td>
              <td className={COLLECTIONS_TABLE_CELL}><DueLabel row={row} /></td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}><BillingStatus status={row.whatsappStatus} /><WhatsAppNote row={row} /></td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}><BillingRowMenu label={`Actions for ${row.invoiceNo}`} actions={rowActions(row)} /></td>
            </tr>)}</tbody>
          </CollectionsTableBodyShell>
          <PlatformMobileCardList className="rounded-t-none border-t-0">{visibleRows.map((row) => <article key={row.id} className={cn("space-y-3 p-4", monthly && billingPaymentToneClass(billingPaymentTone(row, scope)), selected.has(row.id) && "bg-[var(--color-violet-soft)]/25")}>
            <div className="flex items-start gap-3">
              <div className="flex min-h-11 items-center">{rowCheckbox(row)}</div>
              <button type="button" onClick={() => setDetail(row)} className={cn(COLLECTIONS_ROW_FOCUS, "flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left")}>
                <PartyAvatar name={row.partyName} phone={row.phone} />
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium">{row.partyName}</span>
                  <span className="mt-1 block break-words text-xs text-muted-foreground">{row.invoiceNo} · {row.partyTypeLabel}{notOnWhatsApp(row.phone) ? <NotOnWhatsAppBadge compact className="ms-1.5 align-middle" /> : null}</span>
                </span>
              </button>
              <BillingRowMenu label={`Actions for ${row.invoiceNo}`} actions={rowActions(row)} />
            </div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] text-muted-foreground">Outstanding</p>
                <p className="mt-0.5 whitespace-nowrap text-lg font-medium tabular-nums">{pkr(row.balance)}</p>
                <p className="text-xs text-muted-foreground">of {pkr(row.amount)}</p>
                <BalanceNote row={row} scope={scope} />
              </div>
              <div className="space-y-1 text-right">{monthly ? <SendDayCount row={row} /> : null}<DueLabel row={row} /></div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <BillingStatus status={row.whatsappStatus} />
              {!row.selectable || !row.phoneOk ? <span className={cn("text-xs", row.phoneOk && !row.doNotMessage ? "text-muted-foreground" : "text-[var(--color-warning-ink)]")}>{blockedReason(row)}</span> : <span className="text-xs text-muted-foreground">{phoneLabel(row.phone)}</span>}
            </div>
          </article>)}</PlatformMobileCardList>
        </>}

      {data?.schemaReady ? (
        <CollectionsTablePagination
          page={filters.page}
          pageSize={filters.pageSize}
          total={data.total}
          onPage={(page) => onFilters({ page })}
          onPageSize={(value) => onFilters({ pageSize: Number(value) })}
          disabled={loading}
          note="Select up to 1,000 invoices per send."
        />
      ) : null}
    </div>

    <BillingDrawer open={filterOpen} onClose={() => setFilterOpen(false)} title="Filter invoices" description="Choose the audience for your reminders." footer={<div className="flex items-center justify-between gap-2"><BillingButton onClick={() => setDraft({ ...defaultBillingFilters(), pageSize: filters.pageSize })}>Reset</BillingButton><BillingButton primary onClick={() => { if (draft.period === "custom" && (!draft.from || !draft.to || draft.from > draft.to)) { setFilterError("Choose a valid start and end date."); return; } onFilters(draft); setFilterOpen(false); }}>Apply filters</BillingButton></div>}>
      <BillingFilterFields filters={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} parties={data?.parties} employees={data?.employees} loading={loading && !data} />{filterError ? <p role="alert" className="mt-4 text-sm text-destructive">{filterError}</p> : null}
    </BillingDrawer>
    {detail ? <ErpFormDialog
      open
      onOpenChange={(next) => { if (!next) setDetail(null); }}
      title={detail.invoiceNo || "Invoice details"}
      dir="ltr"
      aside={<>
        <ErpAsideIdentity name={detail.partyName} phone={detail.phone} sub={detail.invoiceNo} />
        <div className="rounded-2xl bg-white/10 p-4">
          <p className="text-[13px] text-white/80">Outstanding balance</p>
          <p className="mt-1 break-words text-[28px] font-semibold leading-tight tabular-nums" dir="ltr">{pkr(detail.balance)}</p>
          <div className="mt-3.5 grid grid-cols-2 gap-3 border-t border-white/20 pt-3 text-[13px]">
            <div><p className="text-white/75">Total</p><p className="mt-0.5 font-semibold tabular-nums" dir="ltr">{pkr(detail.amount)}</p></div>
            <div><p className="text-white/75">Paid</p><p className="mt-0.5 font-semibold tabular-nums" dir="ltr">{pkr(detail.paid)}</p></div>
          </div>
        </div>
        <ErpAsideFooter>
          <ErpAsideProgress value={detail.amount > 0 ? (detail.paid / detail.amount) * 100 : 0} label="Share of the invoice paid" />
          <ErpAsideStatus tone={detail.balance <= 0 ? "ok" : detail.paid > 0 ? "part" : "idle"}>
            {detail.balance <= 0 ? "Paid in full." : detail.paid > 0 ? "Partly paid." : "Nothing received yet."}
          </ErpAsideStatus>
        </ErpAsideFooter>
      </>}
      footer={<>
        {canSend && !fuzzyReadOnly ? <Button variant="outline" className={ERP_FORM_OUTLINE_BTN} onClick={() => editContact(detail)}>Edit contact<ChevronRight className="size-[18px]" aria-hidden /></Button> : null}
        <Button className={ERP_FORM_PRIMARY_BTN} onClick={() => openReceivable(detail)}>Open receivable<ChevronRight className="size-[18px]" aria-hidden /></Button>
      </>}
    >
      <div className="grid grid-cols-2 gap-x-5 gap-y-6">
        <BillingField label="Invoice date">{detail.invoiceDate ? collectionsDisplayDate(detail.invoiceDate) : "—"}</BillingField>
        <BillingField label="Due date"><DueLabel row={detail} /></BillingField>
        {monthly ? <BillingField label="Days"><SendDayCount row={detail} /></BillingField> : null}
        <BillingField label="Party type">{detail.partyTypeLabel}</BillingField>
        <BillingField label="Collection status">{detail.receivableStatusLabel}</BillingField>
        <BillingField label="WhatsApp mobile">{phoneLabel(detail.phone)}{notOnWhatsApp(detail.phone) ? <NotOnWhatsAppBadge compact className="ms-1.5 align-middle" /> : null}</BillingField>
        <BillingField label="Messaging">{detail.doNotMessage ? "Opted out" : detail.phoneOk ? "Eligible" : "Contact needs attention"}</BillingField>
        <BillingField label="WhatsApp status"><BillingStatus status={detail.whatsappStatus} /><p className="mt-2 text-xs text-muted-foreground">Last sent: {showWhen(detail.lastSentAt)}</p></BillingField>
      </div>
    </ErpFormDialog> : null}
    {contact && canSend && !fuzzyReadOnly ? <ContactDialog key={contact.id} row={contact} onClose={() => setContact(null)} onSaved={() => { setContact(null); refresh(); }} /> : null}
  </section>;
}
