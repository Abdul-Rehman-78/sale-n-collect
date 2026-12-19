"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { applyClientEmailBillingView } from "@/lib/collections/client-billing-search";
import { CalendarClock, Filter, Mail, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { loadEmailBillingSelectionWindow, saveEmailBillingContact, saveEmailBillingOptOut } from "@/actions/email-billing";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { PartyAvatar } from "@/components/collections/party-avatar";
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
  CollectionsStatusPill,
  CollectionsTableBodyShell,
  CollectionsTablePagination,
  CollectionsTableStateBox,
  CollectionsTableStickyBar,
  SelectPop,
  collectionsDisplayDate,
  collectionsTableRowClass,
} from "@/components/collections/collections-table";
import { RECEIVABLE_WORKSPACE_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { Input } from "@/components/ui/input";
import { BillingMetrics } from "@/components/collections/billing-metrics";
import { defaultBillingFilters, type AgeBucket, type AmountBucket, type BillingFilters, type BillingSelectBy } from "@/lib/collections/whatsapp-billing/filters";
import { BILLING_SELECTION_LIMIT } from "@/lib/collections/whatsapp-billing/workspace";
import { EMAIL_STATUS_LABEL, type EmailBillingListResult, type EmailBillingRow, type EmailDeliveryStatus, type EmailSelectionRow } from "@/lib/collections/email-billing/types";
import { businessDateIso } from "@/lib/collections/status";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BillingFilterFields, filterChips, PERIOD_OPTIONS } from "../whatsapp-billing/billing-filters";
import { useDragSelect } from "../use-drag-select";
import { BillingButton, BillingDrawer, BillingField, BillingRowMenu, BillingState, CONTROL, errorText, showWhen } from "../whatsapp-billing/billing-ui";

export function EmailStatus({ status }: { status: EmailDeliveryStatus }) {
  const tone = status === "failed" ? "danger" : status === "sent" ? "violet" : status === "queued" ? "warning" : "muted";
  return <CollectionsStatusPill label={EMAIL_STATUS_LABEL[status]} tone={tone} />;
}

type Props = {
  variant?: "pending" | "monthly";
  data: EmailBillingListResult | null;
  loading: boolean;
  error: string;
  filters: BillingFilters;
  selected: ReadonlyMap<string, EmailSelectionRow>;
  canSend: boolean;
  moving?: boolean;
  onFilters: (patch: Partial<BillingFilters>) => void;
  onAdd: (rows: EmailSelectionRow[]) => void;
  onToggle: (row: EmailBillingRow) => void;
  onRemove: (ids: string[]) => void;
  onClear: () => void;
  onCompose: () => void;
  onMoveToMonthly?: () => void;
  onOpenMonthly?: () => void;
  refresh: () => void;
};

function toSelection(row: EmailBillingRow): EmailSelectionRow {
  return { id: row.id, invoiceNo: row.invoiceNo, partyName: row.partyName, email: row.email, balance: row.balance, dueDate: row.dueDate, hasCollectionInvoice: row.hasCollectionInvoice };
}

function needsInvoice(row: EmailBillingRow) {
  return !row.hasCollectionInvoice && row.receivableStatus !== "paid" && row.receivableStatus !== "written_off" && row.balance > 0.005;
}

function blockedReason(row: EmailBillingRow) {
  if (row.awaitingFbr) return "Awaiting FBR";
  if (row.doNotMessage) return "Opted out";
  if (row.receivableStatus === "written_off") return "Closed";
  return "Not selectable";
}

function DueLabel({ row }: { row: EmailBillingRow }) {
  const today = row.dueDate === businessDateIso() && row.balance > 0.005 && row.receivableStatus !== "written_off";
  return <CollectionsDueCell dueDate={row.dueDate} overdue={row.ageDays > 0} overdueDays={row.ageDays} dueToday={today} />;
}

function EmailLine({ row }: { row: EmailBillingRow }) {
  if (row.email) return <span className={cn("break-all", !row.emailOk && "text-[var(--color-warning-ink)]")}>{row.email}{row.emailOk ? "" : " (invalid)"}</span>;
  return <span className="text-[var(--color-warning-ink)]">No email yet</span>;
}

export function EmailQueue({ variant = "pending", data: rawData, loading, error, filters, selected, canSend, moving = false, onFilters, onAdd, onToggle, onRemove, onClear, onCompose, onMoveToMonthly, onOpenMonthly, refresh }: Props) {
  const monthly = variant === "monthly";
  const [query, setQuery] = useState(filters.q);
  const deferredQuery = useDeferredValue(query);
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [filterError, setFilterError] = useState("");
  const [detail, setDetail] = useState<EmailBillingRow | null>(null);
  const [contact, setContact] = useState<EmailBillingRow | null>(null);
  const [contactValue, setContactValue] = useState("");
  const [contactOptOut, setContactOptOut] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [selecting, setSelecting] = useState(false);
  useEffect(() => { setQuery(filters.q); }, [filters.q]);
  useEffect(() => {
    const timer = window.setTimeout(() => { if (query !== filters.q) onFilters({ q: query }); }, 250);
    return () => window.clearTimeout(timer);
  }, [query, filters.q, onFilters]);
  // When `allRows` is present, filter/sort/paginate instantly in memory (no skeleton flash or server round-trip).
  const data = useMemo(
    () => (rawData?.allRows ? applyClientEmailBillingView(rawData, filters, deferredQuery) : rawData),
    [rawData, filters, deferredQuery],
  );
  const chips = filterChips(filters).filter((chip) => !Object.hasOwn(chip.clear, "overdueOnly"));
  const rows = data?.rows ?? [];
  const pageRows = rows.filter((row) => row.selectable);
  const allPage = pageRows.length > 0 && pageRows.every((row) => selected.has(row.id));
  const somePage = pageRows.some((row) => selected.has(row.id));
  // Press a row checkbox and drag to select or deselect a run of rows; the list scrolls at its edges.
  const { dragging, bindCheckboxCell, consumeClick } = useDragSelect({
    orderedIds: rows.map((row) => row.id),
    isSelected: (id) => selected.has(id),
    canSelect: (id) => pageRows.some((row) => row.id === id),
    enabled: canSend && !loading,
    onApply: (updates) => {
      const on = new Set(updates.filter(([, value]) => value).map(([id]) => id));
      const off = updates.filter(([id, value]) => !value && selected.has(id)).map(([id]) => id);
      // Send the whole painted range each step, so a step that lands before a re-render is not lost.
      if (on.size) onAdd(pageRows.filter((row) => on.has(row.id)).map(toSelection));
      if (off.length) onRemove(off);
    },
  });
  const selectedTotal = [...selected.values()].reduce((sum, row) => sum + row.balance, 0);
  const selectionOptions = [
    { value: "page", label: "Select this page" },
    { value: "all", label: (data?.summary.readyCount ?? 0) > BILLING_SELECTION_LIMIT ? "Select first 1,000 matching" : "Select all matching" },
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
    if (["current", "1-7", "8-30", "31-60", "61+"].includes(age)) return { kind: "age", bucket: age as AgeBucket };
    const amount = value.startsWith("amount:") ? value.slice(7) : "";
    if (["under-10k", "10k-50k", "50k-100k", "over-100k"].includes(amount)) return { kind: "amount", bucket: amount as AmountBucket };
    return null;
  }
  async function selectBy(value: string) {
    if (!data || loading || selecting) return;
    if (value === "clear") { onClear(); return; }
    if (value === "page") { onAdd(pageRows.map(toSelection)); return; }
    const by = menuSelectBy(value);
    if (!by) return;
    setSelecting(true);
    try { onAdd(await loadEmailBillingSelectionWindow(filters, by, monthly ? "monthly" : "open")); }
    catch (err) { toast.error(errorText(err)); }
    finally { setSelecting(false); }
  }
  function editContact(row: EmailBillingRow) { setDetail(null); setContact(row); setContactValue(row.email); setContactOptOut(row.doNotMessage); }
  async function saveContact() {
    if (!contact) return;
    setSavingContact(true);
    try {
      if (contactValue.trim() !== contact.email) await saveEmailBillingContact(contact.id, contactValue);
      if (contactOptOut !== contact.doNotMessage) await saveEmailBillingOptOut(contact.id, contactOptOut);
      toast.success("Saved.");
      setContact(null);
      refresh();
    }
    catch (err) { toast.error(errorText(err)); }
    finally { setSavingContact(false); }
  }
  const rowActions = (row: EmailBillingRow) => [
    { label: "Invoice details", onClick: () => setDetail(row) },
    ...(canSend ? [{ label: "Edit email", onClick: () => editContact(row) }] : []),
  ];
  const emptyDetail = chips.length || filters.overdueOnly ? "Change or clear your filters to see more invoices." : monthly ? "Move invoices here from To remind." : "One-off invoices with an outstanding balance will appear here.";
  const rowCheckbox = (row: EmailBillingRow) => (
    <Checkbox
      checked={selected.has(row.id)}
      disabled={!canSend || !row.selectable}
      title={!row.selectable && canSend ? blockedReason(row) : undefined}
      aria-label={`Select ${row.invoiceNo}`}
      onCheckedChange={() => { if (consumeClick()) return; onToggle(row); }}
    />
  );

  if (loading && !data && !error) return <BillingQueueSkeleton channel="email" monthly={monthly} canSelect={canSend} />;
  return <section className="flex min-w-0 flex-col gap-4" aria-label={monthly ? "Monthly email billing" : "Pending cash email reminders"}>
    <BillingMetrics summary={data?.summary} loading={loading} monthly={monthly} readyLabel="Ready to email" readyCaption="Has email and invoice" blockedCaption="Email or opt-out" />
    {!monthly && data?.monthlyBridge && data.monthlyBridge.count > 0 ? <p className="text-xs text-muted-foreground"><button type="button" className="cursor-pointer font-medium text-foreground underline decoration-current/40 underline-offset-2 hover:decoration-current" onClick={onOpenMonthly}>Monthly billing</button> · {data.monthlyBridge.count.toLocaleString("en-PK")} invoice{data.monthlyBridge.count === 1 ? "" : "s"} · {pkr(data.monthlyBridge.outstanding)} outstanding are not in this list.</p> : null}

    <div className="min-w-0" aria-busy={loading}>
      <CollectionsTableStickyBar>
        <div className="flex flex-wrap items-center gap-2">
          <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
            <PlatformSearchField value={query} onChange={setQuery} placeholder="Search party, email…" aria-label="Search party, invoice or email" inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT} />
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
          {canSend ? (
            <ErpDropdown
              aria-label="Select invoices"
              triggerLabel={selecting ? "Selecting…" : "Select invoices"}
              value=""
              options={selectionOptions}
              onChange={(value) => void selectBy(value)}
              disabled={loading || selecting || !data?.schemaReady || !data.total}
              className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-32 shrink-0")}
              matchTriggerWidth
              compact
            />
          ) : null}
          <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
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
        {selected.size > 0 ? <CollectionsSelectionBar className="flex flex-wrap items-center justify-between gap-2.5" aria-label="Selection actions">
          <CollectionsSelectionSummary count={selected.size} total={pkr(selectedTotal)} />
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button variant="ghost" className={COLLECTIONS_SELECTION_CLEAR_BTN} onClick={onClear}>Clear</Button>
            {!monthly && onMoveToMonthly && canSend ? <Button variant="outline" disabled={loading || moving} onClick={onMoveToMonthly} className={cn(COLLECTIONS_SELECTION_SECONDARY_BTN, "flex-1 sm:flex-none")}><CalendarClock className="size-4" aria-hidden />Move to Monthly</Button> : null}
            {canSend ? <Button variant="default" disabled={loading} onClick={onCompose} className={cn(COLLECTIONS_SELECTION_PRIMARY_BTN, "flex-1 sm:flex-none")}><Mail className="size-4" aria-hidden />Compose email{selected.size > 1 ? "s" : ""}</Button> : null}
          </div>
        </CollectionsSelectionBar> : null}
      </CollectionsTableStickyBar>

      {data?.truncated ? <p role="status" className="border-x border-b border-[var(--color-border-subtle)] bg-card px-4 py-2 text-xs text-destructive md:px-5">Showing the first 10,000 invoices. Narrow the list for complete totals.</p> : null}
      {error ? <CollectionsTableStateBox><BillingState error title="Could not load invoices" detail={error} onRetry={refresh} /></CollectionsTableStateBox>
        : !data?.schemaReady ? <CollectionsTableStateBox><BillingState title="Monthly billing is unavailable" detail="The monthly billing column is not on this database yet." /></CollectionsTableStateBox>
        : loading ? <BillingInvoiceRowsSkeleton channel="email" monthly={monthly} count={Math.min(filters.pageSize, Math.max(rows.length, 6))} />
        : !rows.length ? <CollectionsTableStateBox><BillingState title={chips.length || filters.overdueOnly ? "No matching invoices" : monthly ? "No monthly invoices" : "No pending invoices"} detail={emptyDetail} /></CollectionsTableStateBox>
        : <>
          <CollectionsTableBodyShell dragging={dragging} minWidth={850} ariaLabel="Email billing invoices">
            <thead className={COLLECTIONS_TABLE_THEAD}><tr>
              <th scope="col" className={COLLECTIONS_TABLE_CHECK_HEAD}>
                <Checkbox
                  checked={allPage}
                  indeterminate={somePage && !allPage}
                  disabled={!canSend || !pageRows.length}
                  aria-label="Select this page"
                  onCheckedChange={() => { if (allPage) onRemove(pageRows.map((row) => row.id)); else onAdd(pageRows.map(toSelection)); }}
                />
              </th>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48")}>Party</th>
              <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Invoice</th>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Outstanding</th>
              <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Due</th>
              <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Email</th>
              <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
            </tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id} data-row-id={row.id} aria-selected={selected.has(row.id)} className={collectionsTableRowClass(selected.has(row.id))}>
              <td className={COLLECTIONS_TABLE_CHECK_CELL} {...bindCheckboxCell(row.id)}><SelectPop selected={selected.has(row.id)}>{rowCheckbox(row)}</SelectPop></td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64")}>
                <button type="button" onClick={() => setDetail(row)} className={cn(COLLECTIONS_ROW_FOCUS, "flex min-h-11 w-full items-center gap-3 text-left hover:underline")}>
                  <PartyAvatar name={row.partyName} phone={row.phone} />
                  <span className="min-w-0 space-y-1">
                    <span className="line-clamp-2 block font-medium leading-5">{row.partyName}</span>
                    <span className="block text-[11px] text-muted-foreground">{row.partyTypeLabel} · <EmailLine row={row} /></span>
                  </span>
                </button>
              </td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                <button type="button" onClick={() => setDetail(row)} className={cn(COLLECTIONS_ROW_FOCUS, "block text-left text-sm font-medium hover:underline")}>{row.invoiceNo}</button>
                <p className="mt-1 text-xs tabular-nums text-muted-foreground">{row.invoiceDate ? collectionsDisplayDate(row.invoiceDate) : "—"}</p>
                {row.awaitingFbr ? <span title={row.awaitingFbr} className="mt-1 inline-flex w-fit items-center rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-medium text-red-800 dark:bg-red-500/15 dark:text-red-300">Awaiting FBR</span> : row.recurring ? <span className="mt-1 inline-flex w-fit items-center rounded-full bg-[var(--color-violet-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-ink-solid)]">Recurring</span> : null}
              </td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap text-right tabular-nums")}>
                <p className="font-medium">{pkr(row.balance)}</p>
                <p className="mt-1 text-xs text-muted-foreground">of {pkr(row.amount)}</p>
              </td>
              <td className={COLLECTIONS_TABLE_CELL}><DueLabel row={row} /></td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}><EmailStatus status={row.emailStatus} /><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{needsInvoice(row) ? "Invoice is made on send" : row.lastSentAt ? showWhen(row.lastSentAt) : "No email sent"}</p></td>
              <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}><BillingRowMenu label={`Actions for ${row.invoiceNo}`} actions={rowActions(row)} /></td>
            </tr>)}</tbody>
          </CollectionsTableBodyShell>
          <PlatformMobileCardList className="rounded-t-none border-t-0">{rows.map((row) => <article key={row.id} className={cn("space-y-3 p-4", selected.has(row.id) && "bg-[var(--color-violet-soft)]/25")}>
            <div className="flex items-start gap-3">
              <div className="flex min-h-11 items-center">{rowCheckbox(row)}</div>
              <button type="button" onClick={() => setDetail(row)} className={cn(COLLECTIONS_ROW_FOCUS, "flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left")}>
                <PartyAvatar name={row.partyName} phone={row.phone} />
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium">{row.partyName}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{row.invoiceNo} · <EmailLine row={row} /></span>
                </span>
              </button>
              <BillingRowMenu label={`Actions for ${row.invoiceNo}`} actions={rowActions(row)} />
            </div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] text-muted-foreground">Outstanding</p>
                <p className="mt-0.5 whitespace-nowrap text-lg font-medium tabular-nums">{pkr(row.balance)}</p>
                <p className="text-xs text-muted-foreground">of {pkr(row.amount)}</p>
              </div>
              <DueLabel row={row} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <EmailStatus status={row.emailStatus} />
              {!row.selectable ? <span className="text-xs text-[var(--color-warning-ink)]">{blockedReason(row)}</span> : null}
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

    <BillingDrawer open={filterOpen} onClose={() => setFilterOpen(false)} title="Filter invoices" description="Choose the audience for your emails."
      footer={<div className="flex items-center justify-between gap-2"><BillingButton onClick={() => setDraft({ ...defaultBillingFilters(), pageSize: filters.pageSize })}>Reset</BillingButton>
        <BillingButton primary onClick={() => { if (draft.period === "custom" && (!draft.from || !draft.to || draft.from > draft.to)) { setFilterError("Choose a valid start and end date."); return; } onFilters(draft); setFilterOpen(false); }}>Apply filters</BillingButton></div>}>
      <BillingFilterFields filters={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} parties={data?.parties} employees={data?.employees} loading={loading && !data} />
      {filterError ? <p role="alert" className="mt-4 text-sm text-destructive">{filterError}</p> : null}
    </BillingDrawer>
    <BillingDrawer center open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.invoiceNo || "Invoice details"} description={detail?.partyName}
      footer={detail && canSend ? <div className="flex justify-end"><BillingButton onClick={() => editContact(detail)}>Edit email</BillingButton></div> : undefined}>
      {detail ? <div className="space-y-6"><div className="rounded-2xl bg-muted p-4"><p className="text-xs text-muted-foreground">Outstanding balance</p><p className="mt-2 text-3xl font-medium tabular-nums break-words">{pkr(detail.balance)}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-xs"><div>Total<p className="mt-1 font-medium tabular-nums">{pkr(detail.amount)}</p></div><div>Paid<p className="mt-1 font-medium tabular-nums">{pkr(detail.paid)}</p></div></div></div>
        <dl className="space-y-3 text-sm"><div className="flex justify-between gap-4"><dt className="text-muted-foreground">Email</dt><dd className="text-right"><EmailLine row={detail} /></dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Due</dt><dd>{collectionsDisplayDate(detail.dueDate)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Status</dt><dd>{detail.receivableStatusLabel}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Last email</dt><dd>{detail.lastSentAt ? showWhen(detail.lastSentAt) : "None sent"}</dd></div></dl></div> : null}
    </BillingDrawer>
    <BillingDrawer open={Boolean(contact)} onClose={() => { if (!savingContact) setContact(null); }} narrow busy={savingContact} title="Edit email" description={contact?.partyName}
      footer={<div className="flex justify-end gap-2"><BillingButton disabled={savingContact} onClick={() => setContact(null)}>Cancel</BillingButton><BillingButton primary disabled={savingContact} onClick={() => void saveContact()}>{savingContact ? "Saving…" : "Save email"}</BillingButton></div>}>
      <BillingField htmlFor="email-queue-contact" label="Contact email" hint="Saved on the receivable. Leave blank to clear it."><Input id="email-queue-contact" type="email" inputMode="email" value={contactValue} onChange={(event) => setContactValue(event.target.value)} placeholder="name@company.com" className={CONTROL} /></BillingField>
      <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-muted p-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-forest)]" checked={contactOptOut} disabled={savingContact} onChange={() => setContactOptOut((value) => !value)} />
        <span><span className="font-medium">Do not message this party</span><span className="mt-0.5 block text-xs text-muted-foreground">Blocks email and WhatsApp reminders for this invoice&apos;s party.</span></span>
      </label>
    </BillingDrawer>
  </section>;
}
