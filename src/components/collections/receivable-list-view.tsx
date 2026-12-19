"use client";

import { useState } from "react";
import Link from "next/link";
import { useDragSelect } from "./use-drag-select";
import { Download, Filter, Inbox, LoaderCircle, Plus, RotateCcw, Trash2 } from "lucide-react";
import type { ReceivableListRow } from "@/actions/collections";
import { receivableBillColumns, type ReceivablePartyGroup } from "@/lib/collections/receivable-party-groups";
import { BillAmountPreview } from "./bill-amount-preview";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AGEING_LABELS, RECEIVABLE_SORT_OPTIONS, type ReceivablesFilter, type ReceivableListSort } from "@/lib/collections/receivable-filters";
import { recurringBillingOutstanding } from "@/lib/collections/ledger-remind";
import { businessDateIso, daysOverdue, RECEIVABLE_STATUSES } from "@/lib/collections/status";
import { pkr } from "@/lib/format";
import type { ReceivableSparkSeries } from "@/lib/collections/receivable-spark";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Kpi, KpiRow } from "@/components/ui/kpi";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { DatePickerField } from "@/components/date-picker-field";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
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
  COLLECTIONS_TOOLBAR_DESTRUCTIVE_BTN,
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
} from "./collections-table";
import { CollectionStatusBadge } from "./status-badge";
import { attentionFields, attentionSummary } from "@/lib/collections/attention";
import { RECEIVABLE_WORKSPACE_ACTION_BTN, ReceivableRowActions, type ReceivableBulkActions, type ReceivableRowActionCaps, type ReceivableRowActionHandlers } from "./receivable-row-actions";
import { ReceivableInvoiceCountMenu } from "./receivable-invoice-count-menu";
import { SearchAssistNotice } from "./search-assist-notice";
import type { CollectionsSearchAssist } from "@/lib/collections/search-assist";
import { CollectionsBone } from "./collections-route-skeleton";

const CONTROL = COLLECTIONS_TOOLBAR_CONTROL;
const CELL = COLLECTIONS_TABLE_CELL;
const HEAD = COLLECTIONS_TABLE_HEAD;
const FOCUS = COLLECTIONS_ROW_FOCUS;
const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "__awaiting_payment__", label: "Awaiting payment", shortLabel: "Awaiting pay" },
  ...RECEIVABLE_STATUSES.map((s) => ({ value: s.key, label: s.label })),
];
const PARTY_OPTIONS = [
  { value: "", label: "All party types" },
  { value: "company", label: "Company" }, { value: "employee", label: "Employee" }, { value: "individual", label: "Individual" },
];

export const receivableDisplayDate = collectionsDisplayDate;

const CHANNEL_LABEL: Record<string, string> = { whatsapp: "WhatsApp", email: "Email" };

/** NTN is 7 digits, CNIC is 13. The stored value keeps its dashes. */
export function taxIdText(taxId: string) {
  const digits = taxId.replace(/\D/g, "");
  if (!digits) return "No NTN / CNIC";
  return digits.length === 7 ? `NTN ${taxId}` : `CNIC ${taxId}`;
}

function sentDateText(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Karachi" }).format(date);
}

function LastSent({ row }: { row: ReceivableListRow }) {
  if (!row.lastDispatch) return <p className="text-xs text-muted-foreground">Not sent</p>;
  return <div className="space-y-0.5 text-xs">
    <p className="font-medium text-foreground">{CHANNEL_LABEL[row.lastDispatch.channel] ?? row.lastDispatch.channel}</p>
    <p className="tabular-nums text-muted-foreground">{sentDateText(row.lastDispatch.sentAt)}</p>
  </div>;
}

function TableSkeletonRows() {
  return <>{Array.from({ length: 6 }, (_, index) => <tr key={index} aria-hidden className="border-t border-[var(--color-border-subtle)]">
    <td className="px-4 py-4"><CollectionsBone className="size-4 rounded" /></td>
    <td className="px-3 py-4"><div className="space-y-2"><CollectionsBone className="h-3 w-3/5" /><CollectionsBone className="h-2.5 w-2/5" /></div></td>
    <td className="hidden px-3 py-4 xl:table-cell"><CollectionsBone className="h-3 w-4/5" /></td>
    <td className="px-3 py-4"><div className="flex flex-col items-end gap-2"><CollectionsBone className="h-3 w-20" /><CollectionsBone className="h-2.5 w-14" /></div></td>
    <td className="px-3 py-4"><CollectionsBone className="h-3 w-24" /></td>
    <td className="px-3 py-4"><CollectionsBone className="h-5 w-16 rounded-full" /></td>
    <td className="px-3 py-4"><CollectionsBone className="h-3 w-20" /></td>
    <td className="px-3 py-4"><CollectionsBone className="ml-auto h-8 w-28 rounded-xl" /></td>
  </tr>)}</>;
}

function Due({ row }: { row: ReceivableListRow }) {
  const today = row.dueDate === businessDateIso() && row.outstanding > 0 && row.status !== "written_off";
  return <CollectionsDueCell dueDate={row.dueDate} overdue={row.overdue} overdueDays={daysOverdue(row.dueDate)} dueToday={today} />;
}

const fmtMoney = (n: number) => n.toLocaleString("en-PK", { maximumFractionDigits: 2 });

type Props = {
  rows: ReceivableListRow[]; visible: ReceivableListRow[];
  /** Lines on this page: one per client in bill mode, otherwise one per receivable. */
  groups: ReceivablePartyGroup[];
  /** Total lines across all pages, for pagination. */
  unitTotal: number;
  totalOutstanding: number; totalCollected: number; sparklines: ReceivableSparkSeries;
  filter: ReceivablesFilter; searchQuery: string; onSearchChange: (q: string) => void; sort: ReceivableListSort; page: number; pageSize: string;
  searchAssist: CollectionsSearchAssist | null; onAcceptSuggestion: (query: string) => void;
  selected: Set<string>; selectedRows: ReceivableListRow[]; loading: boolean; error: boolean;
  caps: ReceivableRowActionCaps; handlers: ReceivableRowActionHandlers; bulk: ReceivableBulkActions;
  onUrl: (values: Record<string, string | null>) => void; onReset: () => void; onRetry: () => void;
  onAdd: () => void; onPage: (page: number) => void; onPageSize: (size: string) => void;
  onSelectPage: (checked: boolean) => void; onOpenInvoice: (receivableId: string, invoiceId: string) => void;
  /** Deep-linked dialog is already open; keep the ledger quiet until its rows arrive. */
  holdForDialog?: boolean;
  /** Row whose Email action is being prepared (shows the loader on that button). */
  sendingRowId?: string | null;
  onExport: (scope: "all" | "selected") => void;
  exporting: boolean;
  /** Opens the confirmation step; the workspace performs the delete after confirm. */
  onDeleteRequest: (scope: "all" | "selected") => void;
  /** Opens the Add missing details dialog for an Attention needed row. */
  onAddDetails?: (row: ReceivableListRow) => void;
  /** Company has the electricity bill / backup generation bill / monthly rental bill granted: a count column for each replaces Service. */
  standardGranted?: boolean;
  billGranted?: boolean;
  rentalGranted?: boolean;
  backupGranted?: boolean;
};

/** Amount for a per-invoice-type column (sum of outstanding for that client). */
function billAmountText(value: number) {
  return value.toLocaleString("en-PK", { maximumFractionDigits: 2 });
}

const EXPORT_ITEM = "cursor-pointer px-3 py-2 hover:font-bold focus:font-bold";

export function ReceivableListView({ rows, visible, groups, unitTotal, totalOutstanding, totalCollected, sparklines, filter, searchQuery, onSearchChange, sort, page, pageSize, selected, selectedRows, loading, error, caps, handlers, bulk, onUrl, onReset, onRetry, onAdd, onPage, onPageSize, onSelectPage, onOpenInvoice, searchAssist, onAcceptSuggestion, holdForDialog = false, sendingRowId = null, onExport, exporting, onDeleteRequest, onAddDetails, standardGranted = false, billGranted = false, rentalGranted = false, backupGranted = false }: Props) {
  const [moreFilters, setMoreFilters] = useState(false);
  // When the company has any bill selected, a column per selected bill shows (counts, 0 when none) in place of Service.
  const billColumns = receivableBillColumns({ standardGranted, billGranted, rentalGranted, backupGranted });
  const showServiceColumn = billColumns.length === 0;
  const open = Boolean(filter.openOnly);
  const status = filter.awaitingPaymentOnly ? "__awaiting_payment__" : filter.statuses?.[0] ?? "";
  const checkedCount = visible.filter((r) => selected.has(r.id)).length;
  const selectedBalance = selectedRows.reduce((sum, r) => sum + r.outstanding, 0);
  const overdue = rows.filter((r) => r.overdue).reduce((sum, r) => sum + r.outstanding, 0);
  const monthlyOutstanding = recurringBillingOutstanding(rows);
  const monthlyHint = monthlyOutstanding > 0.005 ? (
    <Link href="/collections/recurring?tab=invoices" className="underline decoration-current/40 underline-offset-2 hover:decoration-current">
      Includes Rs {monthlyOutstanding.toLocaleString("en-PK", { maximumFractionDigits: 0 })} in recurring invoices
    </Link>
  ) : "Remaining on these records";
  const openCount = rows.filter((r) => r.status !== "paid" && r.status !== "written_off" && r.outstanding > 0.005).length;
  const chips: { label: string; clear: Record<string, string | null> }[] = [
    ...(filter.q ? [{ label: `Search: ${filter.q}`, clear: { q: null } }] : []),
    ...(status ? [{ label: STATUS_OPTIONS.find((s) => s.value === status)?.label ?? status, clear: { status: null } }] : []),
    ...(filter.partyType ? [{ label: PARTY_OPTIONS.find((p) => p.value === filter.partyType)?.label ?? filter.partyType, clear: { partyType: null } }] : []),
    ...(filter.partyId ? [{ label: rows[0]?.partyName ? `Client: ${rows[0].partyName}` : "Filtered client", clear: { partyId: null } }] : []),
    ...(filter.overdueOnly ? [{ label: "Overdue", clear: { overdue: null } }] : []),
    ...(filter.ageing ? [{ label: AGEING_LABELS[filter.ageing], clear: { ageing: null } }] : []),
    ...(filter.from ? [{ label: `From ${receivableDisplayDate(filter.from)}`, clear: { dueFrom: null } }] : []),
    ...(filter.to ? [{ label: `To ${receivableDisplayDate(filter.to)}`, clear: { dueTo: null } }] : []),
    ...(filter.companyKind ? [{ label: "Pvt / Private Ltd", clear: { company: null } }] : []),
  ];
  const extraCount = Number(Boolean(filter.ageing)) + Number(Boolean(filter.from || filter.to)) + Number(Boolean(filter.companyKind));
  const fuzzyReadOnly = Boolean(searchAssist);
  const actionCaps = fuzzyReadOnly ? { ...caps, canGenerate: false, canSend: false, canRemind: false, canConfirmPayment: false, canManage: false, canWriteoff: false, canDelete: false } : caps;
  const actions = (row: ReceivableListRow, mobile = false) => <ReceivableRowActions row={row} selected={selected.has(row.id)} caps={actionCaps} handlers={handlers} bulk={bulk} variant="workspace" disabled={loading || error} sendingRowId={sendingRowId} layout={mobile ? "mobile" : "table"} />;
  const invoices = (row: ReceivableListRow) => <ReceivableInvoiceCountMenu receivableId={row.id} invoiceCount={row.invoiceCount} invoices={row.invoices} onOpenInvoice={onOpenInvoice} interactiveSingle disabled={loading || error} className="min-h-11" />;
  const attentionLine = (row: ReceivableListRow) => {
    const missing = attentionFields(row);
    if (!missing.length) return null;
    return <button type="button" disabled={loading || error || !onAddDetails} onClick={(event) => { event.stopPropagation(); onAddDetails?.(row); }} className="mt-1 inline-flex min-h-8 items-center text-left text-[11px] font-medium text-[var(--color-warning-ink)] hover:underline disabled:no-underline">Attention needed · {attentionSummary(missing)}</button>;
  };
  const dragSelect = useDragSelect({
    orderedIds: visible.map((row) => row.id),
    isSelected: (id) => selected.has(id),
    onApply: (updates) => {
      if (handlers.onSetSelections) handlers.onSetSelections(updates);
      else updates.forEach(([id, value]) => { if (value !== selected.has(id)) handlers.onToggleSelect(id); });
    },
    enabled: !(loading || error || fuzzyReadOnly),
  });
  const { dragging, bindCheckboxCell, consumeClick } = dragSelect;
  const checkbox = (row: ReceivableListRow) => <Checkbox checked={selected.has(row.id)} onCheckedChange={() => { if (consumeClick()) return; handlers.onToggleSelect(row.id); }} disabled={loading || error || fuzzyReadOnly} aria-label={`Select ${row.referenceNo}, ${row.partyName}`} />;
  // A client line selects every receivable it stands for.
  const groupSelected = (group: ReceivablePartyGroup) => group.rows.every((r) => selected.has(r.id));
  const groupCheckbox = (group: ReceivablePartyGroup) => {
    if (group.rows.length === 1) return checkbox(group.rows[0]);
    const all = groupSelected(group);
    const some = !all && group.rows.some((r) => selected.has(r.id));
    const toggle = () => {
      if (handlers.onSetSelections) handlers.onSetSelections(group.rows.map((r) => [r.id, !all] as [string, boolean]));
      else group.rows.forEach((r) => { if (selected.has(r.id) === all) handlers.onToggleSelect(r.id); });
    };
    return <Checkbox checked={all} indeterminate={some} onCheckedChange={toggle} disabled={loading || error || fuzzyReadOnly} aria-label={`Select ${group.rows.length} receivables for ${group.row.partyName}`} />;
  };

  return <>
    <AppHeaderSlot>
    <div dir="ltr" lang="en" className="erp-english-only-pane flex w-full min-w-0 items-center justify-end gap-3 xl:w-auto xl:gap-4">
      {caps.canManage ? <Button disabled={fuzzyReadOnly} className={cn("h-10 min-h-10 w-fit cursor-pointer gap-2 rounded-full border-transparent bg-[var(--color-ink-solid)] px-4 text-[13px] text-white shadow-none transition-[transform,background-color,color] duration-150 hover:bg-[color-mix(in_oklab,var(--color-ink-solid)_85%,white)] active:scale-[0.96] dark:bg-[var(--color-lime)] dark:text-[var(--color-on-forest)] dark:hover:bg-[var(--color-lime-strong)] max-md:min-h-11 max-md:rounded-[14px]")} onClick={onAdd}><Plus className="size-4" aria-hidden />Add receivable</Button> : null}
    </div>
    </AppHeaderSlot>
    <div aria-label="Metrics for filtered receivables" className="flex flex-col gap-3">
      <KpiRow className="max-md:hidden">
        <Kpi tone="hero" label="Outstanding" prefix="Rs" value={fmtMoney(totalOutstanding)} caption={monthlyHint} visual={{ kind: "trend", series: sparklines.outstanding.map((p) => p.value) }} state={holdForDialog ? "loading" : "default"} />
        <Kpi tone="risk" litWhen={overdue} label="Overdue" prefix="Rs" value={fmtMoney(overdue)} caption={totalOutstanding > 0 ? `${Math.round((overdue / totalOutstanding) * 100)}% of outstanding` : "Past the due date"} visual={{ kind: "progress", value: totalOutstanding > 0 ? overdue / totalOutstanding : 0 }} state={holdForDialog ? "loading" : "default"} />
        <Kpi tone="neutral" label="Collected" prefix="Rs" value={fmtMoney(totalCollected)} caption={totalCollected + totalOutstanding > 0 ? `${Math.round((totalCollected / (totalCollected + totalOutstanding)) * 100)}% of everything billed` : "Nothing billed yet"} visual={{ kind: "progress", value: totalCollected + totalOutstanding > 0 ? totalCollected / (totalCollected + totalOutstanding) : 0 }} state={holdForDialog ? "loading" : "default"} />
        <Kpi tone="info" label="Receivable" value={openCount.toLocaleString("en-PK")} caption="Open invoices" state={holdForDialog ? "loading" : "default"} />
      </KpiRow>
      <div className="flex flex-col gap-3 md:hidden">
        <Kpi tone="hero" label="Outstanding" prefix="Rs" value={fmtMoney(totalOutstanding)} caption={monthlyOutstanding > 0.005 ? "Includes recurring invoices" : "Remaining on these records"} visual={{ kind: "trend", series: sparklines.outstanding.map((p) => p.value) }} state={holdForDialog ? "loading" : "default"} />
        <div className="grid grid-cols-3 gap-3">
          <Kpi size="sm" align="center" tone="risk" litWhen={overdue} label="Overdue" value={fmtMoney(overdue)} state={holdForDialog ? "loading" : "default"} />
          <Kpi size="sm" align="center" tone="info" label="Receivable" value={openCount.toLocaleString("en-PK")} state={holdForDialog ? "loading" : "default"} />
          <Kpi size="sm" align="center" tone="neutral" label="Collected" value={fmtMoney(totalCollected)} state={holdForDialog ? "loading" : "default"} />
        </div>
      </div>
    </div>
    {monthlyOutstanding > 0.005 ? <p className="text-xs text-muted-foreground md:hidden">{monthlyHint}</p> : null}
    {caps.canManage ? <Button disabled={fuzzyReadOnly} className={cn(RECEIVABLE_WORKSPACE_ACTION_BTN, "min-h-11 w-full justify-between rounded-xl px-4 md:hidden")} onClick={onAdd}>Add receivable <Plus className="size-4" aria-hidden /></Button> : null}

    <section className="min-w-0" aria-label="Receivables workspace" aria-busy={loading}>
      <CollectionsTableStickyBar>
        <div className="flex flex-wrap items-center gap-2">
          <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
            <PlatformSearchField
              value={searchQuery}
              onChange={onSearchChange}
              placeholder="Search party, ref…"
              aria-label="Search receivables"
              inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
            />
          </div>
          <ErpDropdown value={status} options={STATUS_OPTIONS} onChange={(value) => onUrl({ status: value, ...((value === "paid" || value === "written_off") ? { open: "0", overdue: null, ageing: null } : {}) })} aria-label="Filter by status" className={cn(CONTROL, "w-auto min-w-32 flex-1 md:flex-none md:shrink-0")} matchTriggerWidth compact />
          <Button variant={filter.overdueOnly ? "default" : "outline"} aria-pressed={Boolean(filter.overdueOnly)} className={cn(COLLECTIONS_TOOLBAR_BTN, filter.overdueOnly && RECEIVABLE_WORKSPACE_ACTION_BTN)} onClick={() => onUrl({ overdue: filter.overdueOnly ? null : "1" })}>Overdue</Button>
          <Button variant={status === "pending" ? "default" : "outline"} aria-pressed={status === "pending"} className={cn(COLLECTIONS_TOOLBAR_BTN, status === "pending" && RECEIVABLE_WORKSPACE_ACTION_BTN)} onClick={() => onUrl(status === "pending" ? { status: null } : { status: "pending", open: "1" })}>Pending invoice</Button>
          <ErpDropdown aria-label="Sort receivables" value={sort} options={[...RECEIVABLE_SORT_OPTIONS]} onChange={(value) => onUrl({ sort: value })} className={cn(CONTROL, "w-auto shrink-0")} matchTriggerWidth compact />
          <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline" disabled={exporting || loading || error || !rows.length} className={cn(COLLECTIONS_TOOLBAR_BTN, "gap-1.5")}>
                  {exporting ? <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
                  <span className="max-md:sr-only">Export</span>
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="min-w-60">
              <DropdownMenuItem className={EXPORT_ITEM} onClick={() => onExport("all")}>
                All filtered ({rows.length.toLocaleString("en-PK")}) to Excel
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!selectedRows.length} className={EXPORT_ITEM} onClick={() => onExport("selected")}>
                Selected ({selectedRows.length.toLocaleString("en-PK")}) to Excel
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {caps.canDelete ? <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline" disabled={exporting || loading || error || fuzzyReadOnly || !rows.length} className={COLLECTIONS_TOOLBAR_DESTRUCTIVE_BTN}>
                  <Trash2 className="size-4" aria-hidden />
                  <span className="max-md:sr-only">Delete</span>
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="min-w-60">
              <DropdownMenuItem className={EXPORT_ITEM} onClick={() => onDeleteRequest("all")}>
                All filtered ({rows.length.toLocaleString("en-PK")})
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!selectedRows.length} className={EXPORT_ITEM} onClick={() => onDeleteRequest("selected")}>
                Selected ({selectedRows.length.toLocaleString("en-PK")})
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu> : null}
          <Button variant="outline" aria-label="More filters" title="More filters" aria-expanded={moreFilters} aria-controls="receivable-more-filters" onClick={() => setMoreFilters((value) => !value)} className={COLLECTIONS_TOOLBAR_ICON_BTN}><Filter className="size-4" aria-hidden />{extraCount ? <span className="erp-card-tone-violet absolute -end-1 -top-1 flex size-4 items-center justify-center rounded-full bg-[var(--color-violet-soft)] text-[10px] font-medium leading-none text-[var(--color-ink)]">{extraCount}</span> : null}</Button>
          {chips.length ? <Button variant="ghost" className="min-h-11 shrink-0 px-2 text-xs" onClick={onReset}>Reset</Button> : null}
        </div>
        {moreFilters ? <div id="receivable-more-filters" className="grid grid-cols-1 gap-3 rounded-xl bg-[var(--color-field)] p-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs font-medium text-muted-foreground">Due from<DatePickerField id="receivable-due-from" value={filter.from ?? ""} onChange={(value) => onUrl({ dueFrom: value })} className="h-11 w-full rounded-xl bg-card px-3" futureYears={10} /></label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">Due to<DatePickerField id="receivable-due-to" value={filter.to ?? ""} onChange={(value) => onUrl({ dueTo: value })} className="h-11 w-full rounded-xl bg-card px-3" futureYears={10} /></label>
          <label className="space-y-1 text-xs font-medium text-muted-foreground">Ageing<ErpDropdown value={filter.ageing ?? ""} options={[{ value: "", label: "Any age" }, ...Object.entries(AGEING_LABELS).map(([value, label]) => ({ value, label }))]} onChange={(value) => onUrl({ ageing: value })} aria-label="Filter by ageing" className="h-11 w-full rounded-xl bg-card" matchTriggerWidth /></label>
          <div className="space-y-1 text-xs font-medium text-muted-foreground">Company type
            <Button id="receivable-private-limited" variant={filter.companyKind ? "default" : "outline"} aria-pressed={Boolean(filter.companyKind)} title="Show only Private Limited / PVT clients" className={cn("h-11 w-full rounded-xl text-sm", filter.companyKind && RECEIVABLE_WORKSPACE_ACTION_BTN)} onClick={() => onUrl({ company: filter.companyKind ? null : "private" })}>
              Private Ltd / PVT
            </Button>
          </div>
        </div> : null}
        {filter.from && filter.to && filter.from > filter.to ? <p role="alert" className="text-xs text-destructive">Due from must be on or before Due to.</p> : null}
        {selected.size && !fuzzyReadOnly ? <CollectionsSelectionBar className="flex flex-wrap items-center justify-between gap-2.5" aria-label="Selection actions">
          <CollectionsSelectionSummary count={selected.size} total={pkr(selectedBalance)} />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" className={COLLECTIONS_SELECTION_CLEAR_BTN} onClick={bulk.onClearSelection}>Clear</Button>
            {caps.canGenerate ? <Button variant={caps.canConfirmPayment ? "outline" : "default"} disabled={loading || error} className={caps.canConfirmPayment ? COLLECTIONS_SELECTION_SECONDARY_BTN : COLLECTIONS_SELECTION_PRIMARY_BTN} onClick={bulk.onBulkGenerate}>Generate invoices</Button> : null}
            {caps.canRecurring && bulk.onBulkRecurring ? <Button variant="outline" disabled={loading || error} className={COLLECTIONS_SELECTION_SECONDARY_BTN} onClick={bulk.onBulkRecurring}>Add to recurring</Button> : null}
            {caps.canConfirmPayment ? <Button variant="default" disabled={loading || error || !selectedRows.some((row) => row.outstanding > 0)} className={COLLECTIONS_SELECTION_PRIMARY_BTN} onClick={bulk.onBulkMarkPaid}>Record payment</Button> : null}
          </div>
        </CollectionsSelectionBar> : null}
        <div role="status" aria-live="polite" className="sr-only">{loading && !holdForDialog ? "Updating receivables" : `${rows.length} receivables loaded`}</div>
      </CollectionsTableStickyBar>

      {error ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-x border-b border-destructive/30 bg-card p-4 text-sm"><p>Could not update receivables. Displayed records may be out of date.</p><Button variant="outline" className="min-h-11 rounded-xl" onClick={onRetry}><RotateCcw className="size-4" aria-hidden />Try again</Button></div> : null}
      {searchAssist ? <SearchAssistNotice assist={searchAssist} onAccept={onAcceptSuggestion} /> : null}
      {holdForDialog && !rows.length ? <CollectionsTableStateBox className="min-h-24" /> : !rows.length ? <CollectionsTableStateBox className="flex flex-col items-center gap-3 px-5 py-14 text-center"><Inbox className="size-7 text-muted-foreground" strokeWidth={1.5} aria-hidden /><p className="font-medium">{loading ? "Loading receivables…" : chips.length ? "No matching receivables" : open ? "No open balances" : "No receivables yet"}</p><p className="max-w-sm text-sm text-muted-foreground">{chips.length ? "Try another search or reset your filters." : "Add a receivable or use Collections → Import."}</p>{chips.length ? <Button variant="outline" onClick={onReset} className="min-h-11 rounded-xl">Reset filters</Button> : caps.canManage ? <Button variant="outline" disabled={fuzzyReadOnly} onClick={onAdd} className="min-h-11 rounded-xl">Add receivable</Button> : null}</CollectionsTableStateBox> : <>
        <CollectionsTableBodyShell dragging={dragging} minWidth={850} ariaLabel="Pending cash receivables">
            <thead className={COLLECTIONS_TABLE_THEAD}><tr>
              <th scope="col" className={COLLECTIONS_TABLE_CHECK_HEAD}><Checkbox checked={visible.length > 0 && checkedCount === visible.length} indeterminate={checkedCount > 0 && checkedCount < visible.length} onCheckedChange={(value) => onSelectPage(Boolean(value))} aria-label="Select all receivables on this page" disabled={loading || error || fuzzyReadOnly} /></th>
              <th scope="col" className={cn(HEAD, "min-w-48")}>Party</th>{showServiceColumn ? <th scope="col" className={cn(HEAD, "hidden xl:table-cell")}>Service</th> : billColumns.map((column) => <th key={column.id} scope="col" className={cn(HEAD, "hidden text-right whitespace-nowrap xl:table-cell")}>{column.label}</th>)}
              <th scope="col" className={cn(HEAD, "text-right")}>Balance</th><th scope="col" className={HEAD}>Due</th><th scope="col" className={HEAD}>Status</th><th scope="col" className={HEAD}>Last sent</th><th scope="col" className={cn(HEAD, "text-right")}>Actions</th>
            </tr></thead>
            <tbody>{loading && !holdForDialog ? <TableSkeletonRows /> : groups.map((group) => { const row = group.row; const primary = group.primary; return <tr key={group.key} data-row-id={primary.id} aria-selected={groupSelected(group)} className={collectionsTableRowClass(groupSelected(group))}>
              <td className={COLLECTIONS_TABLE_CHECK_CELL} {...(group.rows.length === 1 ? bindCheckboxCell(primary.id) : {})}><SelectPop selected={groupSelected(group)}>{groupCheckbox(group)}</SelectPop></td>
              <td className={cn(CELL, "max-w-64")}><button type="button" onClick={() => handlers.onView(primary)} disabled={loading || error} className={cn(FOCUS, "flex min-h-11 w-full items-center gap-3 text-left hover:underline disabled:pointer-events-none")}><PartyAvatar name={row.partyName} phone={row.contactPhone} /><span className="min-w-0 space-y-1"><span className="line-clamp-2 block font-medium leading-5">{row.partyName}</span><span className="block whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">{taxIdText(row.taxId)}</span></span></button>{attentionLine(primary)}<p className="mt-1 line-clamp-2 text-xs text-muted-foreground xl:hidden">{primary.description}</p></td>
              {showServiceColumn ? <td className={cn(CELL, "hidden max-w-60 xl:table-cell")}><p className="line-clamp-2 leading-5" title={primary.description}>{primary.description || "—"}</p></td> : billColumns.map((column) => <td key={column.id} className={cn(CELL, "hidden text-right tabular-nums xl:table-cell")}><BillAmountPreview label={column.label} templateId={column.id} bills={group.rows} value={group.billTotals[column.id] ?? 0} /></td>)}
              <td className={cn(CELL, "whitespace-nowrap text-right tabular-nums")}><p className="font-medium">{pkr(row.outstanding)}</p><p className="mt-1 text-xs text-muted-foreground">of {pkr(row.amountTotal)}</p></td>
              <td className={CELL}><Due row={row} /></td><td className={cn(CELL, "whitespace-nowrap")}><div className="flex flex-wrap items-center gap-1.5"><CollectionStatusBadge variant="workspace" status={row.status} />{row.cadence === "monthly" ? <span className="inline-flex min-h-5 items-center rounded-md bg-[var(--color-success-tint)] px-1.5 text-[11px] font-medium text-[var(--color-success-ink)]">Monthly</span> : null}</div></td><td className={cn(CELL, "whitespace-nowrap")}><LastSent row={row} /></td>{/* actions() gets the client summary so Generate/Email/Mark paid see every bill; the row's id is the primary bill. */}<td className={cn(CELL, "text-right")}>{actions(row)}</td>
            </tr>; })}</tbody>
        </CollectionsTableBodyShell>
        <PlatformMobileCardList className="rounded-t-none border-t-0">{groups.map((group) => { const row = group.row; const primary = group.primary; return <article key={group.key} className={cn("space-y-3 p-4", groupSelected(group) && "bg-[var(--color-violet-soft)]/25")}>
          <div className="flex items-start gap-3"><div className="flex min-h-11 items-center">{groupCheckbox(group)}</div><button type="button" disabled={loading || error} onClick={() => handlers.onView(primary)} className={cn(FOCUS, "flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left")}><PartyAvatar name={row.partyName} phone={row.contactPhone} /><span className="min-w-0"><span className="block break-words text-sm font-medium">{row.partyName}</span><span className="mt-1 block whitespace-nowrap text-xs text-muted-foreground">{group.rows.length > 1 ? `${group.rows.length} receivables` : primary.referenceNo}</span></span></button></div>
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[11px] text-muted-foreground">Outstanding</p><p className="mt-0.5 whitespace-nowrap text-lg font-medium tabular-nums">{pkr(row.outstanding)}</p><p className="text-xs text-muted-foreground">of {pkr(row.amountTotal)}</p></div><Due row={row} /></div>
          <p className="line-clamp-2 text-sm text-muted-foreground">{primary.description || "No service description"}</p>{attentionLine(primary)}
          {billColumns.length ? <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">{billColumns.map((column) => <span key={column.id}>{column.label}: <span className="font-medium tabular-nums text-foreground">{billAmountText(group.billTotals[column.id] ?? 0)}</span></span>)}</div> : null}
          <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-1.5"><CollectionStatusBadge variant="workspace" status={row.status} />{row.cadence === "monthly" ? <span className="inline-flex min-h-5 items-center rounded-md bg-[var(--color-success-tint)] px-1.5 text-[11px] font-medium text-[var(--color-success-ink)]">Monthly</span> : null}</div><div className="flex items-center gap-2 text-xs text-muted-foreground">Invoices {invoices(primary)}</div></div>
          {actions(row, true)}
        </article>; })}</PlatformMobileCardList>
      </>}
      <CollectionsTablePagination page={page} pageSize={Number(pageSize)} total={unitTotal} onPage={onPage} onPageSize={onPageSize} />
    </section>
  </>;
}
