"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpFromLine, CircleAlert, Filter, Info, Phone, RefreshCw, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { finishWhatsAppBillingRetries, loadWhatsAppBillingLogs, loadWhatsAppBillingLogStats, retryWhatsAppBillingMessage } from "@/actions/whatsapp-billing";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { PlatformListFooter } from "@/components/platform/platform-list-footer";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PLATFORM_PAGE_SIZE_OPTIONS } from "@/components/platform/platform-list-toolbar";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { useInvoiceNavigationGuard } from "@/components/sale-invoice/use-invoice-navigation-guard";
import type { BillingLogRow, BillingLogStatus, BillingLogSummary } from "@/lib/collections/whatsapp-billing/types";
import { WHATSAPP_STATUS_LABEL } from "@/lib/collections/whatsapp-billing/types";
import { LOG_TEMPLATE_HANDOFF, LOG_TEMPLATE_THANKS, LOG_TEMPLATE_UNKNOWN, type BillingLogFilters } from "@/lib/collections/whatsapp-billing/filters";
import {
  KARACHI_TIME_ZONE,
  formatDayKeyLabel,
  karachiDayKey,
  karachiRecentDayKeys,
  shiftDayKey,
} from "@/lib/collections/whatsapp-billing/schedule";
import { billingCsvDocument } from "@/lib/collections/whatsapp-billing/csv";
import { documentWhatsAppTypeLabel } from "@/lib/whatsapp/templates";
import { cn } from "@/lib/utils";
import { BillingButton, BillingDrawer, BillingField, BillingRowMenu, BillingState, BillingStatus, CONTROL, errorText, phoneLabel, showWhen } from "./billing-ui";
import { HistoryAside } from "./history-aside";
import { HistoryDayStrip } from "./history-day-strip";
import { HistoryFilterDrawer } from "./history-filter-drawer";
import { nf, STATUS_FILL, STATUS_PILL } from "./history-status";
import { HistoryStats } from "./history-stats";
import { RetryNewNumberDialog } from "./retry-new-number-dialog";
import { HistoryTemplateBreakdown } from "./history-template-breakdown";
import { useBillingResource } from "./use-billing-resource";

const STATUS_PILLS: { value: "" | Exclude<BillingLogStatus, "not_sent">; label: string }[] = [
  { value: "", label: "All" },
  { value: "sent", label: WHATSAPP_STATUS_LABEL.sent },
  { value: "delivered", label: WHATSAPP_STATUS_LABEL.delivered },
  { value: "read", label: WHATSAPP_STATUS_LABEL.read },
  { value: "queued", label: WHATSAPP_STATUS_LABEL.queued },
  { value: "failed", label: WHATSAPP_STATUS_LABEL.failed },
  { value: "unreachable", label: WHATSAPP_STATUS_LABEL.unreachable },
];

const SOURCE_LABEL: Record<string, string> = { automation: "Automation", manual: "Manual", test: "Test", document: "Documents" };
/** Rows shown at once in a dated view; "Show more" adds the same amount. */
const SHOW_MORE_STEP = 100;
/** Failed messages retried in one go. The rest stay failed and can be retried next. */
const RETRY_LIMIT = 200;
/** AI handoff alerts are not billing messages: they have no invoice and cannot be retried from here. */
const isHandoff = (row: BillingLogRow) => row.documentKind === "ai_handoff";
/** A number can be corrected only for a message that went to a person's or parent's WhatsApp number and was refused. */
const canChangeNumber = (row: BillingLogRow) => row.status === "unreachable" && !isHandoff(row) && (Boolean(row.receivableId) || isDocumentSend(row));
const isDocumentSend = (row: BillingLogRow) => row.trigger === "document";
const documentKindLabel = (row: BillingLogRow) => isHandoff(row) ? "AI handoff alert" : isDocumentSend(row) ? (documentWhatsAppTypeLabel(row.documentKind ?? "") ?? "Document") : row.documentKind === "tax_return" ? "Tax return" : "Invoice";
const clockFormat = new Intl.DateTimeFormat("en-PK", { hour: "numeric", minute: "2-digit", timeZone: KARACHI_TIME_ZONE });

function HistoryRowsSkeleton({ count }: { count: number }) {
  return (
    <div role="status" aria-label="Loading messages" className="mt-4 overflow-hidden rounded-2xl border border-[var(--color-border-subtle)]">
      <span className="sr-only">Loading messages</span>
      <div aria-hidden className="bg-[var(--color-field)] px-4 py-2.5 md:px-6"><CollectionsBone className="h-3 w-24" /></div>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} aria-hidden className="flex items-start gap-3 border-b border-[var(--color-border-subtle)] px-4 py-4 last:border-0 md:gap-4 md:px-6">
          <CollectionsBone className="size-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <CollectionsBone className="h-3.5 w-48 max-w-full" />
            <CollectionsBone className="h-3 w-36 max-w-full" />
            <CollectionsBone className="h-3 w-28 max-w-full" />
          </div>
          <div className="hidden space-y-2 md:block"><CollectionsBone className="ml-auto h-6 w-14 rounded-full" /><CollectionsBone className="h-3 w-28" /></div>
        </div>
      ))}
    </div>
  );
}

/** Three-step tracker under the status pill: sent, delivered, read. A failed message stops at the first step. */
function DeliveryTracker({ status }: { status: BillingLogStatus }) {
  const stage = status === "read" ? 3 : status === "delivered" ? 2 : status === "sent" ? 1 : 0;
  const fill = status === "read" ? STATUS_FILL.read : status === "delivered" ? STATUS_FILL.delivered : STATUS_FILL.sent;
  return (
    <span aria-hidden className="mt-2 hidden w-24 gap-[3px] md:flex">
      {[1, 2, 3].map((step) => (
        <span key={step} className={cn("h-1 flex-1 rounded-sm", (status === "failed" || status === "unreachable") && step === 1 ? STATUS_FILL[status] : stage >= step ? fill : "bg-[var(--color-border-subtle)]")} />
      ))}
    </span>
  );
}

const ROW_GRID = "grid grid-cols-[minmax(0,1fr)_auto_2.5rem] items-center gap-x-3 gap-y-2 md:grid-cols-[minmax(0,2.1fr)_minmax(0,1.9fr)_minmax(0,1.5fr)_minmax(0,1.5fr)_2.5rem] md:gap-x-4";

function HistoryItem({ row, busy, actions, onDetail, onRetry, onChangeNumber }: {
  row: BillingLogRow;
  busy: boolean;
  actions: { label: string; onClick: () => void }[];
  onDetail: () => void;
  onRetry?: () => void;
  /** Offered when the number is not on WhatsApp: resend to a corrected number. */
  onChangeNumber?: () => void;
}) {
  const documentLabel = [row.invoiceNo, isDocumentSend(row) ? documentKindLabel(row) : row.documentKind === "tax_return" ? "Tax return" : ""].filter(Boolean).join(" · ");
  const unreachable = row.status === "unreachable";

  return (
    <li className="border-t border-[var(--color-border-subtle)]">
      <div className={cn(ROW_GRID, "px-4 py-3.5 transition-colors hover:bg-[var(--color-field)]/60 md:px-7")}>
        <div className="order-1 flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center md:size-[42px]"><PartyAvatar name={row.parentName || row.partyName} phone={row.phone} className="size-10 md:size-[42px]" /></span>
          <div className="min-w-0">
            <button type="button" disabled={busy} onClick={onDetail} className="block max-w-full cursor-pointer truncate rounded-md text-start text-[14.5px] font-semibold text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50">{row.partyName}</button>
            <p className="mt-0.5 truncate text-[13px] tabular-nums text-muted-foreground">{[phoneLabel(row.phone), row.parentName].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        <div className="order-2 md:order-3">
          <span className={cn("inline-flex h-7 items-center rounded-full px-3 text-[13px] font-semibold whitespace-nowrap", STATUS_PILL[row.status])}>{WHATSAPP_STATUS_LABEL[row.status]}</span>
          <DeliveryTracker status={row.status} />
        </div>

        <div className="order-3 -me-1 md:order-5 md:me-0"><BillingRowMenu label={`Message actions for ${row.invoiceNo}`} disabled={busy} actions={actions} /></div>

        <div className="order-4 col-span-2 min-w-0 md:order-2 md:col-span-1">
          <p className="truncate text-[13.5px] font-semibold tabular-nums">{documentLabel}</p>
          {row.templateName ? <span className="mt-1 inline-block max-w-full truncate rounded-full bg-[var(--color-field)] px-2.5 py-[3px] text-[12.5px] font-medium text-muted-foreground">{row.templateName}</span> : null}
        </div>

        <div className="order-5 min-w-0 text-end md:order-4 md:text-start">
          <p className="text-sm font-semibold tabular-nums"><time dateTime={row.createdAt}>{clockFormat.format(new Date(row.createdAt))}</time></p>
          {row.triggeredBy ? <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{row.triggeredBy}</p> : null}
        </div>
      </div>
      {row.error ? <div className={cn("mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3.5 md:ms-[5.25rem] md:me-7", unreachable ? "bg-[var(--color-warning-soft)]" : "bg-destructive/10")}>
        <div className="flex min-w-0 flex-[1_1_260px] items-start gap-2.5">
          <CircleAlert className={cn("mt-px size-[18px] shrink-0", unreachable ? "text-[var(--color-warning-ink)]" : "text-destructive")} aria-hidden />
          <div className="min-w-0">
            <p className={cn("text-[13.5px] font-semibold", unreachable ? "text-[var(--color-warning-ink)]" : "text-destructive")}>{unreachable ? "Number not on WhatsApp" : "Delivery failed"}</p>
            <p className={cn("mt-0.5 text-[13px] leading-snug break-words", unreachable ? "text-[var(--color-warning-ink)]" : "text-destructive")}>{unreachable ? "WhatsApp could not deliver this message. The number may not be on WhatsApp, may use an old app version, or has not accepted the latest terms. Check the number with the customer." : row.error}</p>
          </div>
        </div>
        {onRetry ? <div className="flex flex-wrap gap-2 max-md:w-full max-md:flex-col">
          {unreachable && onChangeNumber ? <BillingButton primary disabled={busy} onClick={onChangeNumber} className="max-md:w-full"><Phone className="size-4" aria-hidden />Change number</BillingButton> : null}
          <BillingButton disabled={busy} onClick={onRetry} className="max-md:w-full"><RotateCcw className="size-4" aria-hidden />{unreachable ? "Try again" : "Retry message"}</BillingButton>
        </div> : null}
      </div> : null}
    </li>
  );
}

type DayGroup = { day: string; rows: BillingLogRow[] };

/** Rows arrive newest first, so each Karachi day is one contiguous run. */
function groupByDay(rows: BillingLogRow[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const row of rows) {
    const day = karachiDayKey(new Date(row.createdAt));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.rows.push(row);
    else groups.push({ day, rows: [row] });
  }
  return groups;
}

function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === shiftDayKey(today, -1)) return "Yesterday";
  return formatDayKeyLabel(day);
}

function rangeLabel(all: boolean, from: string, to: string, today: string): string {
  if (all) return "All time";
  if (from && from === to) return from === today ? "Today" : formatDayKeyLabel(from);
  if (from && to) return `${formatDayKeyLabel(from)} – ${formatDayKeyLabel(to)}`;
  if (from) return `From ${formatDayKeyLabel(from)}`;
  return `Until ${formatDayKeyLabel(to)}`;
}

function countFor(value: string, summary: BillingLogSummary | undefined): number | null {
  if (!summary) return null;
  if (!value) return summary.total;
  return summary[value as "queued" | "sent" | "delivered" | "read" | "failed" | "unreachable"];
}

export function HistoryPanel({ canSend, log, onLog, templates }: {
  canSend: boolean;
  log: BillingLogFilters;
  onLog: (patch: Partial<BillingLogFilters>) => void;
  /** Every notice template of this company, for names and the template filter. */
  templates: { id: string; name: string }[];
}) {
  const [nowMs] = useState(() => Date.now());
  const today = karachiDayKey(new Date(nowMs));
  const weekDays = karachiRecentDayKeys(new Date(nowMs), 7);
  const weekStart = weekDays[0] ?? today;
  const { all, from, to, status, q, templateId, source, page, pageSize } = log;
  const scoped = !all;
  const write = useCallback((patch: Partial<BillingLogFilters>) => { onLog({ page: 1, ...patch }); }, [onLog]);
  const [query, setQuery] = useState(q);
  const deferredQuery = useDeferredValue(query);
  const [serverSearchMode, setServerSearchMode] = useState(!scoped);
  useEffect(() => {
    if (!scoped) setServerSearchMode(true);
    else setServerSearchMode(false);
  }, [scoped]);
  const [detail, setDetail] = useState<BillingLogRow | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [retryItems, setRetryItems] = useState<BillingLogRow[]>([]);
  const [changeRow, setChangeRow] = useState<BillingLogRow | null>(null);
  const [retryTotal, setRetryTotal] = useState(0);
  const [retrying, setRetrying] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loadingFailed, setLoadingFailed] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [revealed, setRevealed] = useState({ key: "", count: SHOW_MORE_STEP });
  const lock = useRef(false);
  useInvoiceNavigationGuard(busy, "Messages are still retrying. Leaving may interrupt the remaining messages. Leave this page?");

  const serverQuery = serverSearchMode ? q : "";
  const listLoader = useCallback(async () => {
    if (from && to && from > to) throw new Error("The start date must be before the end date.");
    return loadWhatsAppBillingLogs({ from, to, status, q: serverQuery, templateId, source, page: scoped ? 1 : page, pageSize });
  }, [from, to, status, serverQuery, templateId, source, page, pageSize, scoped]);
  const list = useBillingResource(listLoader);

  // Stats ignore the status pill so every pill can show its own count.
  const statsLoader = useCallback(async () => {
    if (from && to && from > to) throw new Error("The start date must be before the end date.");
    return loadWhatsAppBillingLogStats({ from, to, q: serverQuery, templateId, source });
  }, [from, to, serverQuery, templateId, source]);
  const stats = useBillingResource(statsLoader);

  useEffect(() => {
    if (list.data?.capped && !serverSearchMode) setServerSearchMode(true);
  }, [list.data?.capped, serverSearchMode]);

  useEffect(() => { setQuery(q); }, [q]);
  useEffect(() => {
    const timer = window.setTimeout(() => { if (query !== q) write({ q: query }); }, 300);
    return () => window.clearTimeout(timer);
  }, [query, q, write]);

  const rawRows = list.data?.rows ?? [];
  const capped = Boolean(list.data?.capped);
  const clientFilterActive = scoped && !capped && !serverSearchMode;
  const rows = useMemo(() => {
    if (!clientFilterActive) return rawRows;
    const needle = deferredQuery.trim().toLowerCase();
    if (!needle) return rawRows;
    const tokens = needle.split(/\s+/).filter(Boolean);
    return rawRows.filter((row) => {
      const haystack = [row.partyName, row.invoiceNo, row.phone, row.parentName, row.templateName, row.status, row.error]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [clientFilterActive, rawRows, deferredQuery]);
  const total = clientFilterActive ? rows.length : (list.data?.total ?? 0);
  const summary = stats.data?.summary;
  const templateStats = stats.data?.byTemplate ?? [];
  const weekTotals = new Map((stats.data?.week ?? []).map((item) => [item.day, item.total]));
  const cells = weekDays.map((day) => ({ day, total: weekTotals.get(day) ?? 0 }));

  const filterKey = [all, from, to, status, clientFilterActive ? deferredQuery : q, templateId, source, page, pageSize].join("|");
  const revealCount = revealed.key === filterKey ? revealed.count : SHOW_MORE_STEP;
  const shownRows = scoped ? rows.slice(0, revealCount) : rows;
  const groups = groupByDay(shownRows);
  // In a dated view every matching row is loaded, so a day's count here is complete.
  const dayCounts = new Map<string, number>();
  if (scoped) for (const row of rows) {
    const day = karachiDayKey(new Date(row.createdAt));
    dayCounts.set(day, (dayCounts.get(day) ?? 0) + 1);
  }

  const selectedDay = scoped && from && from === to ? from : "";
  const weekActive = scoped && from === weekStart && to === today;
  const olderDay = selectedDay && !weekDays.includes(selectedDay) ? selectedDay : "";
  const isFiltered = Boolean(status || query.trim() || q || templateId || source);
  const filterCount = Number(Boolean(templateId)) + Number(Boolean(source));
  const templateName = (key: string) => {
    if (key === LOG_TEMPLATE_THANKS) return "Payment thank you";
    if (key === LOG_TEMPLATE_HANDOFF) return "AI handoff";
    if (key === LOG_TEMPLATE_UNKNOWN) return "Template";
    return templates.find((item) => item.id === key)?.name ?? "Template";
  };

  function pickDay(day: string) {
    if (busy) return;
    write(selectedDay === day ? { all: false, from: weekStart, to: today } : { all: false, from: day, to: day });
  }
  function pickWeek() { write({ all: false, from: weekStart, to: today }); }
  function pickAll() { write({ all: true, from: "", to: "" }); }
  function pickOlder(day: string) { write(day ? { all: false, from: day, to: day } : { all: false, from: weekStart, to: today }); }
  function resetFilters() {
    setQuery("");
    write({ all: false, from: today, to: today, status: "", q: "", templateId: "", source: "" });
  }

  const chips: { key: string; label: string; clear: () => void }[] = [];
  if (all || from !== today || to !== today) {
    chips.push({ key: "range", label: rangeLabel(all, from, to, today), clear: () => write({ all: false, from: today, to: today }) });
  }
  if (status) chips.push({ key: "status", label: `Status: ${WHATSAPP_STATUS_LABEL[status as BillingLogStatus]}`, clear: () => write({ status: "" }) });
  if (q) chips.push({ key: "q", label: `Search: ${q}`, clear: () => { setQuery(""); write({ q: "" }); } });
  if (templateId) chips.push({ key: "template", label: `Template: ${templateName(templateId)}`, clear: () => write({ templateId: "" }) });
  if (source) chips.push({ key: "source", label: `Source: ${SOURCE_LABEL[source] ?? source}`, clear: () => write({ source: "" }) });

  async function retryFailed() {
    if (lock.current || loadingFailed) return;
    setLoadingFailed(true);
    try {
      const result = await loadWhatsAppBillingLogs({ from, to, q, templateId, source, status: "failed", exportAll: true });
      const retryable = result.rows.filter((row) => !isHandoff(row));
      setRetryTotal(retryable.length);
      setRetryItems(retryable.slice(0, RETRY_LIMIT));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setLoadingFailed(false);
    }
  }

  async function retry() {
    if (lock.current || !retryItems.length) return;
    lock.current = true; setBusy(true); setRetrying(0);
    let sent = 0, failed = 0, skipped = 0;
    // Refreshing the page re-renders it on the server, so a batch does that once at the end.
    const batch = retryItems.length > 1;
    try {
      for (const [index, item] of retryItems.entries()) {
        try { const result = await retryWhatsAppBillingMessage(item.id, { refresh: !batch }); if (result.status === "sent") sent++; else if (result.status === "failed") failed++; else skipped++; }
        catch { failed++; }
        setRetrying(index + 1);
      }
      // The messages are already retried; a failed refresh only leaves the queue stale until the next load.
      if (batch) await finishWhatsAppBillingRetries().catch(() => undefined);
      const text = `Sent ${sent}, failed ${failed}, skipped ${skipped}.`;
      if (failed) toast.error(text); else toast.success(text);
      setRetryItems([]); setDetail(null);
      await Promise.all([list.refresh(), stats.refresh()]);
    } finally { setBusy(false); lock.current = false; }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const result = await loadWhatsAppBillingLogs({ from, to, status, q, templateId, source, exportAll: true });
      const lines = [["Date", "Party", "Parent", "Invoice", "Document", "Notice", "Destination", "Status", "Error", "Triggered by"], ...result.rows.map((row) => [showWhen(row.createdAt), row.partyName, row.parentName ?? "", row.invoiceNo, documentKindLabel(row), row.templateName, row.phone, WHATSAPP_STATUS_LABEL[row.status], row.error, row.triggeredBy])];
      const csv = billingCsvDocument(lines);
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const link = document.createElement("a"); link.href = url; link.download = "whatsapp-billing-logs.csv"; link.click(); URL.revokeObjectURL(url);
      if (result.capped) toast.message("Exported the first 5,000 matching messages. Narrow the filters to export the rest.");
    } catch (err) { toast.error(errorText(err)); } finally { setExporting(false); }
  }

  const actions = (row: BillingLogRow) => [
    { label: "Message details", onClick: () => setDetail(row) },
    ...(canSend && (row.status === "failed" || row.status === "unreachable") && !isHandoff(row) ? [{ label: "Retry message", onClick: () => { setRetryItems([row]); setRetryTotal(1); } }] : []),
    ...(canSend && canChangeNumber(row) ? [{ label: "Change number & resend", onClick: () => setChangeRow(row) }] : []),
  ];

  const statsError = stats.error ? <p role="alert" className="rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{stats.error}</p> : null;
  const refreshing = list.loading || stats.loading;
  const funnelTitle = !all && from && from === to && from === today ? "Messages today" : `Messages · ${rangeLabel(all, from, to, today)}`;

  return <section className="space-y-5 [zoom:0.9]" aria-label="Delivery history">
    {statsError}

    <div className="flex flex-wrap items-stretch gap-5">
      <HistoryStats summary={summary} title={funnelTitle} loading={stats.loading} pending={stats.pending} />
      <HistoryDayStrip
        cells={cells}
        today={today}
        selectedDay={selectedDay}
        weekActive={weekActive}
        allActive={all}
        olderDay={olderDay}
        busy={busy}
        onDay={pickDay}
        onWeek={pickWeek}
        onAll={pickAll}
        onOlder={pickOlder}
      />
    </div>

    <div className="flex flex-wrap items-stretch gap-5">
      <HistoryTemplateBreakdown rows={templateStats} activeKey={templateId} pending={stats.pending} onSelect={(key) => write({ templateId: key })} />
      <HistoryAside
        summary={summary}
        pending={stats.pending}
        retryableFailed={Math.max(0, (summary?.failed ?? 0) - (templateStats.find((item) => item.key === LOG_TEMPLATE_HANDOFF)?.failed ?? 0))}
        canRetry={canSend}
        retryBusy={loadingFailed}
        retryDisabled={busy || loadingFailed || list.loading || Boolean(list.error)}
        onRetry={() => void retryFailed()}
        onShowFailed={() => write({ status: "failed" })}
        onShowUnreachable={() => write({ status: "unreachable" })}
      />
    </div>

    <section aria-labelledby="history-messages-title" className="overflow-hidden rounded-3xl bg-card">
      <div className="px-4 pt-4 md:px-5 md:pt-5">
        <h3 id="history-messages-title" className="sr-only">Messages</h3>
        {/* One row on wide screens: search, status chips, then the actions. Smaller screens wrap the chips under the search. */}
        <div className="flex flex-wrap items-center gap-2.5 xl:flex-nowrap">
          <div className="min-w-0 flex-1 xl:min-w-40"><PlatformSearchField value={query} onChange={setQuery} placeholder="Search party, invoice or phone" aria-label="Search delivery history" inputClassName={cn(CONTROL, "h-12 min-h-12 rounded-[14px] border-transparent bg-[var(--color-field)] md:h-12 md:min-h-12")} /></div>
          <div role="group" aria-label="Filter by delivery status" className="scrollbar-hide order-last flex w-full gap-1.5 overflow-x-auto xl:order-none xl:w-auto xl:shrink-0">
            {STATUS_PILLS.map((pill) => {
              const count = stats.pending ? null : countFor(pill.value, summary);
              const selected = status === pill.value;
              return (
                <button key={pill.value || "all"} type="button" aria-pressed={selected} disabled={busy} onClick={() => write({ status: pill.value })}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-[14px] border pr-3 pl-4 text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                    selected ? "border-foreground bg-foreground font-semibold text-background" : "border-[var(--color-border-subtle)] bg-card font-medium hover:bg-[var(--color-field)]",
                  )}>
                  {pill.value ? <span aria-hidden className={cn("size-2 rounded-full", STATUS_FILL[pill.value])} /> : null}
                  {pill.label}
                  {count !== null ? <span className={cn("min-w-[26px] rounded-full px-2 py-0.5 text-center text-xs font-semibold tabular-nums", selected ? "bg-background/20" : "bg-[var(--color-field)] text-muted-foreground")}>{nf(count)}</span> : null}
                </button>
              );
            })}
          </div>
          <BillingButton onClick={() => setFiltersOpen(true)} disabled={busy} aria-label={filterCount ? `Filters, ${filterCount} active` : "Filters"} className="min-h-12 rounded-[14px] px-3.5 font-semibold md:min-h-12">
            <Filter className="size-[17px]" aria-hidden />
            {filterCount ? <span className="rounded-full bg-foreground px-1.5 text-[11px] leading-5 text-background tabular-nums">{filterCount}</span> : null}
          </BillingButton>
          <BillingButton icon disabled={refreshing || busy} onClick={() => { void list.refresh(); void stats.refresh(); }} aria-label="Refresh delivery history" className="size-12 rounded-[14px] md:size-12">
            <RefreshCw className={cn("size-[17px]", refreshing && "animate-spin motion-reduce:animate-none")} aria-hidden />
          </BillingButton>
          <BillingButton disabled={exporting || list.loading || Boolean(list.error) || !total} onClick={() => void exportCsv()} title={capped ? "Export the first 5,000 messages" : "Export CSV"} aria-label={capped ? "Export the first 5,000 messages" : "Export CSV"} className="min-h-12 rounded-[14px] px-4 font-semibold md:min-h-12">
            <ArrowUpFromLine className="size-[17px]" aria-hidden />
            <span className="hidden 2xl:inline">{exporting ? "Exporting…" : "Export CSV"}</span>
          </BillingButton>
        </div>
        {chips.length ? <div className="mt-3 flex flex-wrap items-center gap-2">
          {chips.map((chip) => <button key={chip.key} type="button" className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-full bg-[var(--color-violet-soft)] px-3.5 text-[13px] font-semibold text-[#2a1f5c] md:min-h-9" onClick={chip.clear}>
            <span className="truncate">{chip.label}</span><X className="size-3.5 shrink-0" aria-hidden /><span className="sr-only">Remove filter</span>
          </button>)}
          <button type="button" className="min-h-11 cursor-pointer px-2 text-xs text-muted-foreground underline-offset-2 hover:underline md:min-h-9" onClick={resetFilters}>Reset</button>
        </div> : null}
      </div>

      <div aria-busy={list.loading} className="mt-4">
        {list.error ? <BillingState error title="Could not load messages" detail={list.error} onRetry={() => void list.refresh()} />
          : list.pending || (list.loading && !list.data) ? <div className="px-4 pb-4 md:px-5"><HistoryRowsSkeleton count={Math.min(pageSize, 6)} /></div>
          : !rows.length ? <div className="border-t border-[var(--color-border-subtle)]"><BillingState
            title={isFiltered ? "No matching messages" : all ? "No reminders sent yet" : `No messages for ${rangeLabel(all, from, to, today)}`}
            detail={isFiltered ? "Try another day, status, template, or search." : all ? "Sent reminders and delivery updates will appear here." : "Pick another day, or switch to the last 7 days."}
          /></div>
          : <>
            <div aria-hidden className="hidden grid-cols-[minmax(0,2.1fr)_minmax(0,1.9fr)_minmax(0,1.5fr)_minmax(0,1.5fr)_2.5rem] gap-x-4 border-t border-[var(--color-border-subtle)] bg-[var(--color-field)] px-7 py-2.5 text-[11.5px] font-semibold tracking-wider text-muted-foreground uppercase md:grid">
              <span>Customer</span><span>Document</span><span>Delivery</span><span>Sent</span><span />
            </div>
            {groups.map((group) => (
              <div key={group.day}>
                <h4 className="flex items-center justify-between border-t border-[var(--color-border-subtle)] px-4 py-2.5 text-[12.5px] font-semibold md:px-7">
                  <span>{dayLabel(group.day, today)}</span>
                  {scoped ? <span className="font-medium tabular-nums text-muted-foreground">{nf(dayCounts.get(group.day) ?? group.rows.length)}</span> : null}
                </h4>
                <ul>{group.rows.map((row) => <HistoryItem key={row.id} row={row} busy={busy} actions={actions(row)} onDetail={() => setDetail(row)} onRetry={canSend && (row.status === "failed" || row.status === "unreachable") && !isHandoff(row) ? () => { setRetryItems([row]); setRetryTotal(1); } : undefined} onChangeNumber={canSend && canChangeNumber(row) ? () => setChangeRow(row) : undefined} />)}</ul>
              </div>
            ))}
            {scoped ? <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] px-4 py-4 md:px-7">
              <p className="text-[13.5px] text-muted-foreground tabular-nums">{capped
                ? `Showing the first ${nf(rows.length)} of ${nf(total)} messages. Narrow the date range to see the rest.`
                : `Showing ${nf(shownRows.length)} of ${nf(total)} messages`}</p>
              {shownRows.length < rows.length ? <BillingButton className="font-semibold max-md:w-full" onClick={() => setRevealed({ key: filterKey, count: revealCount + SHOW_MORE_STEP })}>Show more</BillingButton> : null}
            </div> : null}
          </>}
      </div>
      {!scoped ? <div className="space-y-4 border-t border-[var(--color-border-subtle)] p-4 md:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">CSV exports include up to 5,000 matching messages.</p>
          <ErpDropdown aria-label="History rows per page" value={String(pageSize)} options={[...PLATFORM_PAGE_SIZE_OPTIONS]} onChange={(value) => write({ pageSize: Number(value) })} className={cn(CONTROL, "w-28!")} disabled={list.loading || busy} />
        </div>
        <PlatformListFooter page={page} pageSize={pageSize} total={total} onPage={(value) => { if (!list.loading && !busy) onLog({ page: value }); }} />
      </div> : null}
    </section>

    <HistoryFilterDrawer
      open={filtersOpen}
      onClose={() => setFiltersOpen(false)}
      templates={templates.map((item) => ({ key: item.id, name: item.name }))}
      templateId={templateId}
      source={source}
      onChange={(patch) => write(patch)}
    />

    <BillingDrawer open={Boolean(detail)} onClose={() => setDetail(null)} title="Message details" description={detail ? `${detail.partyName} · ${detail.invoiceNo}` : ""} narrow footer={canSend && (detail?.status === "failed" || detail?.status === "unreachable") && !isHandoff(detail) ? <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">{canChangeNumber(detail) ? <BillingButton primary disabled={busy} onClick={() => { setChangeRow(detail); setDetail(null); }}><Phone className="size-4" />Change number</BillingButton> : null}<BillingButton primary={!canChangeNumber(detail)} disabled={busy} onClick={() => { setRetryItems([detail]); setRetryTotal(1); setDetail(null); }}><RotateCcw className="size-4" />Retry message</BillingButton></div> : undefined}>{detail ? <div className="space-y-5"><BillingField label="Delivery"><BillingStatus status={detail.status} /></BillingField><BillingField label="WhatsApp number">{phoneLabel(detail.phone)}</BillingField>{detail.parentName ? <BillingField label="Parent">{detail.parentName}</BillingField> : null}<BillingField label="Document">{documentKindLabel(detail)}</BillingField><BillingField label="Notice">{detail.templateName}</BillingField><BillingField label="Triggered by">{detail.triggeredBy}</BillingField><BillingField label="Queued">{showWhen(detail.createdAt)}</BillingField><BillingField label="Sent">{showWhen(detail.sentAt)}</BillingField>{detail.error ? <BillingField label="Delivery error"><p className="rounded-xl bg-destructive/5 p-3 text-sm leading-relaxed text-destructive">{detail.error}</p></BillingField> : null}</div> : null}</BillingDrawer>

    {changeRow ? <RetryNewNumberDialog key={changeRow.id} row={changeRow} onClose={() => setChangeRow(null)} onDone={async () => { setChangeRow(null); setDetail(null); await Promise.all([list.refresh(), stats.refresh()]); }} /> : null}
    {retryItems.length ? <BillingDrawer open center busy={busy}
      title={retryItems.length === 1 ? "Retry this message?" : `Retry ${retryItems.length} failed messages?`}
      description={busy
        ? "Keep this page open until the retry finishes."
        : retryTotal > retryItems.length
          ? `Retrying the first ${retryItems.length} of ${retryTotal.toLocaleString("en-PK")} failed messages. Run again for the rest.`
          : "WhatsApp will try to deliver again to the same number."}
      onClose={() => setRetryItems([])}
      footer={<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <BillingButton disabled={busy} onClick={() => setRetryItems([])}>Cancel</BillingButton>
        <BillingButton primary disabled={busy} onClick={() => void retry()}>
          <RotateCcw className={cn("size-4", busy && "animate-spin motion-reduce:animate-none")} aria-hidden />
          {busy ? `Retrying ${Math.min(retrying + 1, retryItems.length)} of ${retryItems.length}` : retryItems.length === 1 ? "Retry message" : `Retry ${retryItems.length} messages`}
        </BillingButton>
      </div>}>
      <div className="space-y-4">
        {busy ? <div role="progressbar" aria-label="Retry progress" aria-valuemin={0} aria-valuemax={retryItems.length} aria-valuenow={retrying} className="h-1.5 overflow-hidden rounded-full bg-[var(--color-field)]">
          <div className="h-full rounded-full bg-[var(--color-forest)] transition-[width] duration-300 motion-reduce:transition-none dark:bg-primary" style={{ width: `${(retrying / retryItems.length) * 100}%` }} />
        </div> : null}
        <ul className="scrollbar-hide max-h-[min(20rem,45dvh)] divide-y divide-[var(--color-border-subtle)] overflow-y-auto rounded-2xl border border-[var(--color-border-subtle)]">
          {retryItems.map((row, index) => <li key={row.id} className={cn("flex items-start gap-3 px-3.5 py-3 transition-opacity", busy && index < retrying && "opacity-50")}>
            <span className="flex size-10 shrink-0 items-center justify-center"><PartyAvatar name={row.parentName || row.partyName} phone={row.phone} /></span>
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-snug font-semibold break-words">{row.partyName}</p>
              <p className="pt-0.5 text-xs break-words text-muted-foreground">{[row.invoiceNo, row.templateName].filter(Boolean).join(" · ")}</p>
              <p className="pt-0.5 text-xs tabular-nums text-muted-foreground">{phoneLabel(row.phone)}</p>
              {row.error ? <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed break-words text-destructive">{row.error}</p> : null}
            </div>
          </li>)}
        </ul>
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>Balance, contact and opt-out checks run again first, so a message can be skipped.</span>
        </p>
      </div>
    </BillingDrawer> : null}
  </section>;
}
