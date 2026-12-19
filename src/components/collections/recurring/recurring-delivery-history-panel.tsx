"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Info, Loader2, Mail, RefreshCw, Send } from "lucide-react";
import { listRecurringDeliveries, type RecurringDeliveryPage } from "@/actions/collections-recurring-deliveries";
import { PartyAvatar } from "@/components/collections/party-avatar";
import {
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
  collectionsTableRowClass,
} from "@/components/collections/collections-table";
import { WhatsAppGlyph } from "@/components/collections/recurring/recurring-invoice-actions";
import { RecurringTableSkeleton } from "@/components/collections/recurring/recurring-invoicing-skeleton";
import { DatePickerField } from "@/components/date-picker-field";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList } from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { groupDeliveries } from "@/lib/collections/recurring/delivery-groups";
import {
  DELIVERY_PAGE_SIZE,
  type DeliveryChannelFilter,
  type DeliveryFilters,
  type DeliveryStatusFilter,
} from "@/lib/collections/recurring/delivery-filters";
import { cn } from "@/lib/utils";
import type { RecurringDeliveryLog } from "@/types/database";

type RangePreset = "all" | "today" | "7d" | "30d" | "month" | "custom";

const TIME_ZONE = "Asia/Karachi";

/** A Karachi calendar day as YYYY-MM-DD, `daysAgo` days before today. */
function karachiDay(daysAgo = 0, now = new Date()): string {
  const shifted = new Date(now.getTime() - daysAgo * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(shifted);
}

function rangeFor(preset: RangePreset, customFrom: string, customTo: string): { from?: string; to?: string } {
  const today = karachiDay(0);
  if (preset === "today") return { from: today, to: today };
  if (preset === "7d") return { from: karachiDay(6), to: today };
  if (preset === "30d") return { from: karachiDay(29), to: today };
  if (preset === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (preset === "custom") return { from: customFrom || undefined, to: customTo || undefined };
  return {};
}

function monthLabel(billingMonth: string) {
  const [year, month] = billingMonth.split("-").map(Number);
  if (!year || !month) return billingMonth;
  return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/** The current Karachi month and the 17 before it, newest first. */
function recentMonths(): string[] {
  const [year, month] = karachiDay(0).split("-").map(Number) as [number, number];
  return Array.from({ length: 18 }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

function sentAtLabel(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "—", time: "" };
  return {
    date: new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, day: "2-digit", month: "short", year: "numeric" }).format(d),
    time: new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(d),
  };
}

/** Who or what sent it (first line) and how it was triggered, with the retry number when there is one (second line). */
function byLabel(row: RecurringDeliveryLog) {
  const how = row.trigger === "scheduler" ? "Daily run" : row.trigger === "generation" ? "On generate" : "Manual send";
  const primary =
    row.trigger === "scheduler" ? "Scheduler" : row.trigger === "generation" ? row.actorName || "On generate" : row.actorName || "Manual";
  return { primary, secondary: row.attempt ? `${how} · attempt ${row.attempt}` : how };
}

function statusTone(status: RecurringDeliveryLog["status"]) {
  return status === "sent" ? "success" : status === "failed" ? "danger" : "muted";
}

function statusText(status: RecurringDeliveryLog["status"]) {
  return status === "sent" ? "Sent" : status === "failed" ? "Failed" : "Skipped";
}

/** Icon only; the name is for screen readers and the hover tooltip. */
function ChannelIcon({ channel, className }: { channel: RecurringDeliveryLog["channel"]; className?: string }) {
  const label = channel === "whatsapp" ? "WhatsApp" : "Email";
  return (
    <span title={label} className={cn("inline-flex shrink-0 items-center", className)}>
      {channel === "whatsapp" ? (
        <WhatsAppGlyph className="size-4 text-[#25D366]" />
      ) : (
        <Mail className="size-4 text-muted-foreground" aria-hidden />
      )}
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Small info button beside the recipient. Hovering or focusing it shows why the send was skipped or failed. */
function ReasonInfo({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={text}
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--color-field)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        <Info className="size-3.5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-left leading-4">{text}</TooltipContent>
    </Tooltip>
  );
}

/**
 * One channel of one send: icon, recipient and status on a single line. A skipped or failed send gets an info button
 * next to the recipient with the reason. Used by both the desktop table and the mobile card so the two layouts read the same.
 */
function DeliveryLine({ row }: { row: RecurringDeliveryLog }) {
  const hasRecipient = Boolean(row.recipient);
  const reason = row.status !== "sent" && row.message ? row.message : "";
  return (
    <li className="flex min-w-0 items-center gap-2.5">
      <ChannelIcon channel={row.channel} />
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className={cn("min-w-0 truncate text-xs", !hasRecipient && "text-muted-foreground")}>
          {hasRecipient ? row.recipient : row.channel === "email" ? "No email address" : "No WhatsApp number"}
        </span>
        {reason ? <ReasonInfo text={reason} /> : null}
      </span>
      <CollectionsStatusPill label={statusText(row.status)} tone={statusTone(row.status)} className="shrink-0" />
    </li>
  );
}

/** Every channel a send went out on, one line each. */
function DeliveryList({ rows, className }: { rows: RecurringDeliveryLog[]; className?: string }) {
  return (
    <TooltipProvider delay={150}>
      <ul className={cn("space-y-2.5", className)}>
        {rows.map((row) => (
          <DeliveryLine key={row.id} row={row} />
        ))}
      </ul>
    </TooltipProvider>
  );
}

function typeLabel(row: RecurringDeliveryLog) {
  return row.invoiceMode === "sale_invoice" ? "FBR sale invoice" : "Collections";
}

export function RecurringDeliveryHistoryPanel() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [status, setStatus] = useState<DeliveryStatusFilter>("all");
  const [channel, setChannel] = useState<DeliveryChannelFilter>("all");
  const [preset, setPreset] = useState<RangePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [billingMonth, setBillingMonth] = useState("all");

  const [page, setPage] = useState<RecurringDeliveryPage | null>(null);
  const [rows, setRows] = useState<RecurringDeliveryLog[]>([]);
  const [clientLimit, setClientLimit] = useState(50);
  const [serverSearchMode, setServerSearchMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    if (!serverSearchMode) return;
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query, serverSearchMode]);

  const filters = useMemo<DeliveryFilters>(
    () => ({
      status,
      channel,
      billingMonth: billingMonth === "all" ? undefined : billingMonth,
      ...(serverSearchMode ? { search: debouncedQuery } : {}),
      ...rangeFor(preset, customFrom, customTo),
    }),
    [status, channel, billingMonth, serverSearchMode, debouncedQuery, preset, customFrom, customTo],
  );

  // A new filter or refresh starts over from the first page. A slow older response never overwrites a newer one.
  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    setClientLimit(50);
    listRecurringDeliveries({ ...filters, offset: 0 })
      .then((result) => {
        if (id !== requestId.current) return;
        setPage(result);
        setRows(result.rows);
        if (!result.allRows && !serverSearchMode) {
          setServerSearchMode(true);
          setDebouncedQuery(query);
        } else if (result.allRows && serverSearchMode) {
          setServerSearchMode(false);
        }
      })
      .catch((err) => {
        if (id === requestId.current) setError(err instanceof Error ? err.message : "Could not load delivery history.");
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, reloadKey]);

  const allRows = page?.allRows;
  const clientFiltered = useMemo(() => {
    if (!allRows) return null;
    const needle = deferredQuery.trim().toLowerCase();
    if (!needle) return allRows;
    const tokens = needle.split(/\s+/).filter(Boolean);
    return allRows.filter((row) => {
      const haystack = [row.partyName, row.documentNo, row.recipient, row.message, row.billingMonth, row.channel, row.status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [allRows, deferredQuery]);

  const displayedRows = useMemo(
    () => (clientFiltered ? clientFiltered.slice(0, clientLimit) : rows),
    [clientFiltered, clientLimit, rows],
  );

  const loadMore = useCallback(() => {
    if (clientFiltered) {
      setClientLimit((current) => current + 50);
      return;
    }
    if (loadingMore) return;
    const id = requestId.current;
    setLoadingMore(true);
    listRecurringDeliveries({ ...filters, offset: rows.length })
      .then((result) => {
        if (id !== requestId.current) return;
        setPage(result);
        setRows((current) => {
          const seen = new Set(current.map((r) => r.id));
          return [...current, ...result.rows.filter((r) => !seen.has(r.id))];
        });
      })
      .catch((err) => {
        if (id === requestId.current) setError(err instanceof Error ? err.message : "Could not load more.");
      })
      .finally(() => setLoadingMore(false));
  }, [clientFiltered, filters, loadingMore, rows.length]);

  const months = useMemo(() => recentMonths(), []);
  const groups = useMemo(() => groupDeliveries(displayedRows), [displayedRows]);
  const total = clientFiltered ? clientFiltered.length : (page?.total ?? 0);
  const hasMore = displayedRows.length < total;
  const counts = page?.counts ?? { sent: 0, failed: 0, skipped: 0 };
  const dropdownClass = cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0");

  return (
    <section className="min-w-0">
      <CollectionsTableStickyBar>
        <div className="flex flex-wrap items-center gap-2">
          <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
            <PlatformSearchField
              value={query}
              onChange={setQuery}
              placeholder="Search customer or invoice…"
              aria-label="Search customer or invoice"
              inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
            />
          </div>
          <ErpDropdown
            value={status}
            onChange={(v) => setStatus(v as DeliveryStatusFilter)}
            options={[
              { value: "all", label: "Status · All", shortLabel: "Status" },
              { value: "sent", label: "Sent" },
              { value: "failed", label: "Failed" },
              { value: "skipped", label: "Skipped" },
            ]}
            className={dropdownClass}
            matchTriggerWidth
            compact
          />
          <ErpDropdown
            value={channel}
            onChange={(v) => setChannel(v as DeliveryChannelFilter)}
            options={[
              { value: "all", label: "Channel · Any", shortLabel: "Channel" },
              { value: "email", label: "Email" },
              { value: "whatsapp", label: "WhatsApp" },
            ]}
            className={dropdownClass}
            matchTriggerWidth
            compact
          />
          <ErpDropdown
            value={preset}
            onChange={(v) => setPreset(v as RangePreset)}
            options={[
              { value: "all", label: "Date · All time", shortLabel: "Date" },
              { value: "today", label: "Today" },
              { value: "7d", label: "Last 7 days" },
              { value: "30d", label: "Last 30 days" },
              { value: "month", label: "This month" },
              { value: "custom", label: "Custom range" },
            ]}
            className={dropdownClass}
            matchTriggerWidth
            compact
          />
          <ErpDropdown
            value={billingMonth}
            onChange={setBillingMonth}
            options={[
              { value: "all", label: "Billing month · All", shortLabel: "Month" },
              ...months.map((m) => ({ value: m, label: monthLabel(m) })),
            ]}
            className={dropdownClass}
            matchTriggerWidth
            compact
          />
          {preset === "custom" ? (
            <div className="flex w-full items-center gap-2 md:w-auto">
              <DatePickerField id="delivery-from" value={customFrom} onChange={setCustomFrom} className={cn(COLLECTIONS_TOOLBAR_CONTROL, "min-w-36 flex-1")} />
              <span className="text-xs text-muted-foreground">to</span>
              <DatePickerField id="delivery-to" value={customTo} onChange={setCustomTo} className={cn(COLLECTIONS_TOOLBAR_CONTROL, "min-w-36 flex-1")} />
            </div>
          ) : null}
          <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
          <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground tabular-nums">
            <span className="text-[var(--color-success-ink)]">{counts.sent} sent</span>
            <span className={cn(counts.failed > 0 && "font-medium text-destructive")}>{counts.failed} failed</span>
            <span>{counts.skipped} skipped</span>
          </p>
          <Button
            variant="outline"
            aria-label="Refresh delivery history"
            title="Refresh delivery history"
            disabled={loading}
            onClick={() => setReloadKey((k) => k + 1)}
            className={COLLECTIONS_TOOLBAR_ICON_BTN}
          >
            <RefreshCw className={cn("size-4", loading && "animate-spin motion-reduce:animate-none")} aria-hidden />
          </Button>
        </div>
      </CollectionsTableStickyBar>

      {error ? (
        <CollectionsTableStateBox className="border-destructive/30 px-4 py-3 text-xs text-destructive">{error}</CollectionsTableStateBox>
      ) : loading && displayedRows.length === 0 ? (
        <RecurringTableSkeleton variant="invoices" rows={6} label="Loading delivery history" />
      ) : displayedRows.length === 0 ? (
        <CollectionsTableStateBox className="px-6 py-12 text-center">
          <Send className="mx-auto mb-2.5 size-7 text-muted-foreground" strokeWidth={1.5} />
          <p className="text-sm font-medium">No deliveries found</p>
          <p className="mt-1 text-xs text-muted-foreground">Emails and WhatsApp messages sent for recurring invoices appear here.</p>
        </CollectionsTableStateBox>
      ) : (
        <>
          <CollectionsTableBodyShell minWidth={860} ariaLabel="Recurring invoice delivery history">
            <thead className={COLLECTIONS_TABLE_THEAD}>
              <tr>
                <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "px-4")}>Sent</th>
                <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48")}>Customer</th>
                <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Invoice</th>
                <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-80")}>Deliveries</th>
                <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-36")}>By</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => {
                const row = group.first;
                const at = sentAtLabel(row.createdAt);
                const by = byLabel(row);
                return (
                  <tr key={group.key} className={collectionsTableRowClass(false)}>
                    <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap px-4")}>
                      <p className="text-sm tabular-nums">{at.date}</p>
                      <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">{at.time}</p>
                    </td>
                    <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64")}>
                      <div className="flex items-center gap-3">
                        <PartyAvatar name={row.partyName} phone="" />
                        <span className="min-w-0">
                          <span className="line-clamp-2 font-medium leading-5">{row.partyName || "—"}</span>
                          <span className="block text-[11px] text-muted-foreground">{typeLabel(row)}</span>
                        </span>
                      </div>
                    </td>
                    <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                      <p className="font-medium">{row.documentNo || "—"}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{monthLabel(row.billingMonth)}</p>
                    </td>
                    <td className={cn(COLLECTIONS_TABLE_CELL, "min-w-80")}>
                      <DeliveryList rows={group.rows} />
                    </td>
                    <td className={cn(COLLECTIONS_TABLE_CELL, "text-xs")}>
                      <p className="font-medium text-foreground">{by.primary}</p>
                      <p className="mt-0.5 text-muted-foreground">{by.secondary}</p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </CollectionsTableBodyShell>

          <PlatformMobileCardList className="rounded-t-none border-t-0">
            {groups.map((group) => {
              const row = group.first;
              const at = sentAtLabel(row.createdAt);
              const by = byLabel(row);
              return (
                <div key={group.key} className="space-y-3 p-4 text-xs">
                  <div className="flex items-start gap-3">
                    <PartyAvatar name={row.partyName} phone="" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{row.partyName || "—"}</p>
                      <p className="mt-0.5 text-muted-foreground">
                        {row.documentNo || "—"} · {monthLabel(row.billingMonth)} · {typeLabel(row)}
                      </p>
                    </div>
                  </div>
                  <p className="text-muted-foreground tabular-nums">
                    {at.date}, {at.time} · {by.primary} · {by.secondary}
                  </p>
                  <DeliveryList rows={group.rows} className="rounded-xl bg-[var(--color-field)]/60 p-3" />
                </div>
              );
            })}
          </PlatformMobileCardList>

          <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Showing {displayedRows.length} of {total} {total === 1 ? "delivery" : "deliveries"}
            </span>
            {hasMore ? (
              <Button variant="outline" onClick={loadMore} disabled={loadingMore} className="min-h-11 gap-2 rounded-xl px-4 text-xs font-semibold">
                {loadingMore ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
                Load {Math.min(DELIVERY_PAGE_SIZE, total - displayedRows.length)} more
              </Button>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
