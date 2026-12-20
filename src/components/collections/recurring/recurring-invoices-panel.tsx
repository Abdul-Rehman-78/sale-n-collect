"use client";

import { WHATSAPP_CHANNEL_ENABLED } from "@/components/document-send/send-channel";
import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ExternalLink, Eye, Info, Loader2, Mail, Receipt, RefreshCw, RotateCw, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { listRecurringInvoices, retryRecurringRunFbr } from "@/actions/collections-recurring";
import { PartyAvatar } from "@/components/collections/party-avatar";
import {
  COLLECTIONS_ROW_FOCUS,
  COLLECTIONS_TABLE_CELL,
  COLLECTIONS_TABLE_HEAD,
  COLLECTIONS_TABLE_THEAD,
  COLLECTIONS_TOOLBAR_CONTROL,
  COLLECTIONS_TOOLBAR_DIVIDER,
  COLLECTIONS_TOOLBAR_ICON_BTN,
  COLLECTIONS_TOOLBAR_SEARCH_INPUT,
  COLLECTIONS_TOOLBAR_SEARCH_WRAP,
  CollectionsStatusPill,
  CollectionsTableBodyShell,
  CollectionsTableStateBox,
  CollectionsTableStickyBar,
  collectionsDisplayDate,
  collectionsTableRowClass,
} from "@/components/collections/collections-table";
import { WhatsAppGlyph } from "@/components/collections/recurring/recurring-invoice-actions";
import { RecurringSendDialog, type RecurringSendTarget } from "@/components/collections/recurring/recurring-send-dialog";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { RecurringInvoiceViewer, type RecurringViewTarget } from "@/components/collections/recurring/recurring-invoice-viewer";
import { RecurringTableSkeleton } from "@/components/collections/recurring/recurring-invoicing-skeleton";
import { recurringRunInvoiceLinks } from "@/lib/collections/recurring/invoice-links";
import type { RecurringBillingChannel, RecurringInvoiceRow } from "@/lib/collections/recurring/types";
import { pkr } from "@/lib/format";
import { cn } from "@/lib/utils";

type StateFilter = "all" | "open" | "paid";

function monthLabel(billingMonth: string) {
  const [year, month] = billingMonth.split("-").map(Number);
  if (!year || !month) return billingMonth;
  return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function dateLabel(iso: string | null) {
  return iso ? collectionsDisplayDate(iso) : "—";
}

function outcomeChip(label: string, outcome: string, enabled: boolean) {
  if (!enabled && outcome === "not_applicable") return null;
  const tone = outcome === "sent" ? "success" : outcome === "failed" ? "danger" : "muted";
  const text = outcome === "sent" ? "Sent" : outcome === "failed" ? "Failed" : outcome === "skipped" ? "Skipped" : "Not sent";
  return <CollectionsStatusPill key={label} label={`${label} · ${text}`} tone={tone} />;
}

function stateOf(row: RecurringInvoiceRow): "open" | "paid" | "none" {
  if (!row.receivableId) return "none";
  return row.outstanding > 0.005 && row.receivableStatus !== "paid" && row.receivableStatus !== "written_off" ? "open" : "paid";
}

type CustomerGroup = {
  key: string;
  partyName: string;
  invoiceMode: RecurringInvoiceRow["invoiceMode"];
  mixedModes: boolean;
  /** Newest first. */
  rows: RecurringInvoiceRow[];
  outstanding: number;
  openCount: number;
};

function runOf(row: RecurringInvoiceRow): RecurringViewTarget["run"] {
  return {
    id: row.runId,
    invoiceMode: row.invoiceMode,
    status: "generated",
    documentId: row.documentId,
    documentNo: row.documentNo,
    collectionInvoiceId: row.collectionInvoiceId,
    documentStatus: row.documentStatus,
    fbrOutcome: row.fbrState === "pending" ? "pending_submission" : row.fbrState === "failed" ? "failed" : row.fbrState === "fiscalized" ? "fiscalized" : "not_applicable",
  };
}

function canView(row: RecurringInvoiceRow) {
  return Boolean(recurringRunInvoiceLinks(runOf(row)));
}

export function RecurringInvoicesPanel({
  channel,
  onChannel,
  canGenerate = false,
  canFiscalizeDirect = false,
  onChanged,
}: {
  channel: RecurringBillingChannel | "all";
  onChannel: (channel: RecurringBillingChannel | "all") => void;
  canGenerate?: boolean;
  canFiscalizeDirect?: boolean;
  onChanged?: () => void;
}) {
  const [rows, setRows] = useState<RecurringInvoiceRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [state, setState] = useState<StateFilter>("all");

  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    listRecurringInvoices({ channel })
      .then((result) => {
        if (!cancelled) setRows(result);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load recurring invoices.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [channel, reloadKey]);
  const reload = () => setReloadKey((key) => key + 1);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (rows ?? []).filter((row) => {
      const rowState = stateOf(row);
      if (state === "open" && rowState !== "open") return false;
      if (state === "paid" && rowState !== "paid") return false;
      if (needle && !`${row.partyName} ${row.documentNo} ${row.receivableRef}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [rows, query, state]);

  // One row per customer, newest invoice first, so a customer jumps to the top when a new invoice goes out.
  const groups = useMemo<CustomerGroup[]>(() => {
    const byParty = new Map<string, CustomerGroup>();
    for (const row of filtered) {
      const group = byParty.get(row.partyId) ?? {
        key: row.partyId,
        partyName: row.partyName,
        invoiceMode: row.invoiceMode,
        mixedModes: false,
        rows: [],
        outstanding: 0,
        openCount: 0,
      };
      if (row.invoiceMode !== group.invoiceMode) group.mixedModes = true;
      group.rows.push(row);
      if (stateOf(row) === "open") {
        group.outstanding += row.outstanding;
        group.openCount += 1;
      }
      byParty.set(row.partyId, group);
    }
    const list = [...byParty.values()];
    for (const group of list) group.rows.sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt));
    return list.sort((a, b) => b.rows[0]!.triggeredAt.localeCompare(a.rows[0]!.triggeredAt));
  }, [filtered]);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [viewTarget, setViewTarget] = useState<RecurringViewTarget | null>(null);
  const [sendTarget, setSendTarget] = useState<RecurringSendTarget | null>(null);
  const toggle = (key: string) => setExpanded((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  const view = (row: RecurringInvoiceRow) => setViewTarget({ run: runOf(row), partyName: row.partyName });
  const openSend = (row: RecurringInvoiceRow, sendChannel: "email" | "whatsapp") =>
    setSendTarget({
      run: runOf(row),
      channel: sendChannel,
      partyName: row.partyName,
      email: row.customerEmail ?? "",
      emails: row.customerEmails,
      phone: row.customerPhone ?? "",
    });

  const openTotal = useMemo(() => filtered.reduce((sum, row) => sum + (stateOf(row) === "open" ? row.outstanding : 0), 0), [filtered]);

  return (
    <section className="min-w-0">
      <CollectionsTableStickyBar>
        <div className="flex flex-wrap items-center gap-2">
          <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
            <PlatformSearchField
              value={query}
              onChange={setQuery}
              placeholder="Search invoice…"
              aria-label="Search customer or invoice"
              inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
            />
          </div>
          <ErpDropdown
            value={state}
            onChange={(v) => setState(v as StateFilter)}
            options={[
              { value: "all", label: "Payment · All", shortLabel: "Payment" },
              { value: "open", label: "Outstanding" },
              { value: "paid", label: "Paid" },
            ]}
            className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
            matchTriggerWidth
            compact
          />
          <ErpDropdown
            value={channel}
            onChange={(v) => onChannel(v as RecurringBillingChannel | "all")}
            options={[
              { value: "all", label: "Sends · Any", shortLabel: "Sends" },
              { value: "email", label: "Email" },
            ]}
            className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
            matchTriggerWidth
            compact
          />
          <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
          <p className="px-1 text-xs text-muted-foreground tabular-nums">Outstanding {pkr(openTotal)}</p>
          <Button
            variant="outline"
            aria-label="Refresh recurring invoices"
            title="Refresh recurring invoices"
            disabled={loading}
            onClick={reload}
            className={COLLECTIONS_TOOLBAR_ICON_BTN}
          >
            <RefreshCw className={cn("size-4", loading && "animate-spin motion-reduce:animate-none")} aria-hidden />
          </Button>
        </div>
      </CollectionsTableStickyBar>

      {error ? (
        <CollectionsTableStateBox className="border-destructive/30 px-4 py-3 text-xs text-destructive">{error}</CollectionsTableStateBox>
      ) : loading || rows === null ? (
        <RecurringTableSkeleton variant="invoices" rows={6} label="Loading recurring invoices" />
      ) : filtered.length === 0 ? (
        <CollectionsTableStateBox className="px-6 py-12 text-center">
          <Receipt className="mx-auto mb-2.5 size-7 text-muted-foreground" strokeWidth={1.5} />
          <p className="text-sm font-medium">No generated invoices</p>
        </CollectionsTableStateBox>
      ) : (
        <>
          <CollectionsTableBodyShell minWidth={850} ariaLabel="Generated recurring invoices by customer">
            <thead className={COLLECTIONS_TABLE_THEAD}>
              <tr>
                <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48 px-4")}>Customer</th>
                <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Latest invoice</th>
                <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Due</th>
                <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Outstanding</th>
                <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Delivery</th>
                <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "text-right")}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => {
                const latest = group.rows[0]!;
                const open = expanded.has(group.key);
                const many = group.rows.length > 1;
                return (
                  <Fragment key={group.key}>
                    <tr className={collectionsTableRowClass(false)}>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64 px-4")}>
                        <button type="button" onClick={() => many && toggle(group.key)} className={cn(COLLECTIONS_ROW_FOCUS, "flex min-h-11 w-full items-center gap-3 text-left", many ? "cursor-pointer hover:underline" : "cursor-default")} aria-expanded={many ? open : undefined}>
                          <PartyAvatar name={group.partyName} phone={latest.customerPhone ?? ""} />
                          <span className="min-w-0 space-y-1">
                            <span className="flex items-center gap-1 font-medium leading-5 text-foreground">
                              <span className="line-clamp-2">{group.partyName}</span>
                              {many ? (open ? <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />) : null}
                            </span>
                            <span className="block text-[11px] text-muted-foreground">
                              {group.rows.length} {group.rows.length === 1 ? "invoice" : "invoices"} · {group.mixedModes ? "FBR & Collections" : latest.invoiceMode === "sale_invoice" ? "FBR sale invoice" : "Collections"}
                            </span>
                          </span>
                        </button>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <p className="font-medium">{latest.documentNo || "—"}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{monthLabel(latest.billingMonth)}</p>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <p className={cn("text-sm tabular-nums", latest.overdue && "text-destructive")}>{dateLabel(latest.dueDate)}</p>
                        {latest.overdue ? <p className="mt-1 text-xs text-destructive">Overdue</p> : null}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap text-right tabular-nums")}>
                        {group.openCount > 0 ? (
                          <>
                            <p className="font-medium">{pkr(group.outstanding)}</p>
                            {group.openCount > 1 ? <p className="mt-1 text-xs text-muted-foreground">{group.openCount} unpaid</p> : null}
                          </>
                        ) : stateOf(latest) === "none" ? (
                          <span className="text-xs text-muted-foreground">Not in Collections</span>
                        ) : (
                          <span className="text-xs font-medium text-[var(--color-success-ink)]">Paid</span>
                        )}
                        {latest.errorMessage ? <p className="mt-0.5 max-w-[220px] whitespace-normal text-[11px] text-amber-700 dark:text-amber-300">{latest.errorMessage}</p> : null}
                      </td>
                      <td className={COLLECTIONS_TABLE_CELL}>
                        <div className="flex flex-wrap gap-1.5">
                          {outcomeChip("Email", latest.emailOutcome, latest.planSendsEmail)}
                          {outcomeChip("WhatsApp", latest.whatsappOutcome, latest.planSendsWhatsApp)}
                          {!latest.planSendsEmail && !latest.planSendsWhatsApp ? <span className="text-xs text-muted-foreground">No auto-send</span> : null}
                          <FbrStatus row={latest} canRetry={canGenerate && canFiscalizeDirect} onRetried={() => { reload(); onChanged?.(); }} />
                        </div>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "text-right")}>
                        {many ? (
                          <button type="button" onClick={() => toggle(group.key)} className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground">
                            {open ? "Hide" : `Show ${group.rows.length}`}
                          </button>
                        ) : (
                          <InvoiceRowActions row={latest} canGenerate={canGenerate} onView={view} onSend={openSend} />
                        )}
                      </td>
                    </tr>
                    {open
                      ? group.rows.map((row) => (
                          <tr key={row.runId} className="border-t border-[var(--color-border-subtle)] bg-[var(--color-field)]/40 text-xs">
                            <td className="py-2.5 ps-16 pe-3 text-muted-foreground">{monthLabel(row.billingMonth)}{row.runId === latest.runId ? " · latest" : ""}</td>
                            <td className="px-3 py-2.5 whitespace-nowrap font-medium">{row.documentNo || "—"}</td>
                            <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                              <span className={cn(row.overdue && "text-destructive")}>{dateLabel(row.dueDate)}</span>
                              {row.overdue ? <span className="ms-1.5 text-destructive">Overdue</span> : null}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums">
                              {stateOf(row) === "open" ? <span className="font-medium">{pkr(row.outstanding)}</span> : stateOf(row) === "paid" ? <span className="font-medium text-[var(--color-success-ink)]">Paid</span> : <span className="text-muted-foreground">Not in Collections</span>}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap gap-1.5">
                                {outcomeChip("Email", row.emailOutcome, row.planSendsEmail)}
                                {outcomeChip("WhatsApp", row.whatsappOutcome, row.planSendsWhatsApp)}
                                <FbrStatus row={row} canRetry={canGenerate && canFiscalizeDirect} onRetried={() => { reload(); onChanged?.(); }} />
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <InvoiceRowActions row={row} canGenerate={canGenerate} onView={view} onSend={openSend} />
                            </td>
                          </tr>
                        ))
                      : null}
                  </Fragment>
                );
              })}
            </tbody>
          </CollectionsTableBodyShell>

          <PlatformMobileCardList className="rounded-t-none border-t-0">
            {groups.map((group) => {
              const latest = group.rows[0]!;
              const open = expanded.has(group.key);
              return (
                <div key={group.key} className="p-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{group.partyName}</p>
                    <p className="text-sm font-medium tabular-nums">{group.openCount > 0 ? pkr(group.outstanding) : stateOf(latest) === "none" ? "—" : "Paid"}</p>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {latest.documentNo || "—"} · {monthLabel(latest.billingMonth)} · Due {dateLabel(latest.dueDate)}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {outcomeChip("Email", latest.emailOutcome, latest.planSendsEmail)}
                    {outcomeChip("WhatsApp", latest.whatsappOutcome, latest.planSendsWhatsApp)}
                    <FbrStatus row={latest} canRetry={canGenerate && canFiscalizeDirect} onRetried={() => { reload(); onChanged?.(); }} />
                    <span className="ms-auto flex items-center gap-1.5">
                      {group.rows.length > 1 ? <button type="button" onClick={() => toggle(group.key)} className="min-h-9 text-xs font-medium underline underline-offset-2">{open ? "Hide" : `All ${group.rows.length}`}</button> : null}
                      {group.rows.length === 1 ? <InvoiceRowActions row={latest} canGenerate={canGenerate} onView={view} onSend={openSend} /> : null}
                    </span>
                  </div>
                  {open ? (
                    <ul className="mt-2 divide-y divide-[var(--color-border-subtle)] border-t border-[var(--color-border-subtle)]">
                      {group.rows.map((row) => (
                        <li key={row.runId} className="flex items-center justify-between gap-2 py-2">
                          <span>{monthLabel(row.billingMonth)} · {row.documentNo || "—"}</span>
                          <span className="flex items-center gap-1.5 tabular-nums">
                            {stateOf(row) === "open" ? pkr(row.outstanding) : stateOf(row) === "paid" ? "Paid" : "—"}
                            <InvoiceRowActions row={row} canGenerate={canGenerate} onView={view} onSend={openSend} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </PlatformMobileCardList>
        </>
      )}

      <RecurringInvoiceViewer target={viewTarget} onClose={() => setViewTarget(null)} />
      <RecurringSendDialog
        target={sendTarget}
        onClose={() => setSendTarget(null)}
        onSent={() => {
          reload();
          onChanged?.();
        }}
      />
      <p className="mt-3 text-[11px] text-muted-foreground">
        Reminders for outstanding recurring invoices go out from{" "}
        <Link href="/collections/whatsapp" className="underline underline-offset-2">WhatsApp Billing</Link> and{" "}
        <Link href="/collections/email" className="underline underline-offset-2">Email Billing</Link> (filter Source: Recurring).
      </p>
    </section>
  );
}

function InvoiceRowActions({
  row,
  canGenerate,
  onView,
  onSend,
}: {
  row: RecurringInvoiceRow;
  canGenerate: boolean;
  onView: (row: RecurringInvoiceRow) => void;
  onSend: (row: RecurringInvoiceRow, channel: "email" | "whatsapp") => void;
}) {
  const ok = canView(row);
  const canSendNow = canGenerate && (row.canSend ?? (row.invoiceMode === "collection_receivable" || row.fbrState === "none" || row.fbrState === "fiscalized"));
  const sendHint = !canGenerate
    ? "Generate permission required"
    : row.fbrState === "pending" || row.fbrState === "failed"
      ? "Fiscalize with FBR first"
      : row.invoiceMode === "sale_invoice" && row.documentStatus !== "posted"
        ? "Post the invoice before sending"
        : null;
  return (
    <div className="inline-flex items-center justify-end gap-1">
      <button
        type="button"
        disabled={!ok}
        onClick={() => onView(row)}
        title={ok ? "View invoice" : "No invoice to view yet"}
        aria-label={`View invoice ${row.documentNo}`}
        className="inline-flex size-9 items-center justify-center rounded-lg border border-[var(--color-border-subtle)] text-muted-foreground transition-colors hover:bg-[var(--color-field)] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Eye className="size-4" />
      </button>
      <button
        type="button"
        disabled={!canSendNow}
        onClick={() => onSend(row, "email")}
        title={sendHint ?? "Send by email"}
        aria-label={`Send invoice ${row.documentNo} by email`}
        className="inline-flex size-9 items-center justify-center rounded-lg border border-[var(--color-border-subtle)] text-muted-foreground transition-colors hover:bg-[var(--color-field)] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Mail className="size-4" />
      </button>
      {WHATSAPP_CHANNEL_ENABLED && (
      <button
        type="button"
        disabled={!canSendNow}
        onClick={() => onSend(row, "whatsapp")}
        title={sendHint ?? "Send on WhatsApp"}
        aria-label={`Send invoice ${row.documentNo} on WhatsApp`}
        className="inline-flex size-9 items-center justify-center rounded-lg border border-[var(--color-border-subtle)] text-muted-foreground transition-colors hover:bg-[var(--color-field)] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        <WhatsAppGlyph className="size-4" />
      </button>
      )}
    </div>
  );
}

/** FBR status badge. When FBR is holding the invoice, an info icon opens a card with the reason, where to fix it, and Retry. */
function FbrStatus({ row, canRetry, onRetried }: { row: RecurringInvoiceRow; canRetry: boolean; onRetried: () => void }) {
  const [busy, setBusy] = useState(false);
  if (row.fbrState === "none") return null;
  if (row.fbrState === "fiscalized") {
    return <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">FBR · Fiscalized</span>;
  }
  const failed = row.fbrState === "failed";
  async function retry() {
    setBusy(true);
    try {
      const res = await retryRecurringRunFbr(row.runId);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      onRetried();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not retry FBR submission.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`FBR ${failed ? "failed" : "pending"} for ${row.documentNo}: details`}
        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-800 outline-none hover:bg-red-200 focus-visible:ring-2 focus-visible:ring-ring dark:bg-red-500/15 dark:text-red-300"
      >
        <ShieldAlert className="size-3" aria-hidden />
        {failed ? "FBR failed" : "FBR pending"}
        <Info className="size-3" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3 p-3 text-xs">
        <div>
          <p className="font-semibold text-foreground">{row.documentNo} · {failed ? "FBR failed" : "Waiting for FBR"}</p>
          <p className="mt-1 leading-snug text-red-700 dark:text-red-300">{row.fbrMessage || "FBR has not accepted this invoice yet."}</p>
          <p className="mt-1 text-muted-foreground">It can&apos;t be sent to the customer until FBR accepts it.</p>
        </div>
        {row.fbrFix ? (
          <div className="rounded-lg bg-[var(--color-field)] p-2.5">
            <p className="text-[11px] text-muted-foreground">{row.fbrFix.note}</p>
            {row.fbrFix.href ? (
              <Link href={row.fbrFix.href} className="mt-2 inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--color-forest)] px-3 text-xs font-semibold text-white hover:bg-[var(--color-forest)]/90">
                {row.fbrFix.label}
                <ExternalLink className="size-3.5" aria-hidden />
              </Link>
            ) : null}
          </div>
        ) : null}
        {canRetry ? (
          <button type="button" onClick={retry} disabled={busy} className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--color-border-subtle)] px-3 text-xs font-medium hover:bg-[var(--color-field)] disabled:opacity-50">
            {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <RotateCw className="size-3.5" aria-hidden />}
            Retry FBR
          </button>
        ) : (
          <p className="text-[11px] text-muted-foreground">Ask a user with FBR fiscalize permission to retry.</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
