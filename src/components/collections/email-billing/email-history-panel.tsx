"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { loadEmailBillingLog, retryEmailBillingMessage } from "@/actions/email-billing";
import { DatePickerField } from "@/components/date-picker-field";
import { CollectionsBone } from "@/components/collections/collections-route-skeleton";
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
  CollectionsTableBodyShell,
  CollectionsTablePagination,
  CollectionsTableStateBox,
  CollectionsTableStickyBar,
  collectionsTableRowClass,
} from "@/components/collections/collections-table";
import { EmailStatus } from "@/components/collections/email-billing/email-queue";
import { PartyAvatar } from "@/components/collections/party-avatar";
import { useTr } from "@/components/email-center/org/org-primitives";
import { formatActivityClock } from "@/components/email-center/org/view-model";
import { PlatformSearchField } from "@/components/platform/platform-search-field";
import { PlatformMobileCardList, PlatformTableShell } from "@/components/platform/platform-table";
import { Button } from "@/components/ui/button";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Kpi } from "@/components/ui/kpi";
import type { BillingLogFilters } from "@/lib/collections/whatsapp-billing/filters";
import { EMAIL_STATUS_LABEL, type EmailBillingLogResult, type EmailBillingLogRow } from "@/lib/collections/email-billing/types";

import { cn } from "@/lib/utils";
import { BillingButton, BillingDrawer, BillingRowMenu, BillingState, errorText } from "../whatsapp-billing/billing-ui";

const DEFAULT_LOG: BillingLogFilters = { all: true, from: "", to: "", status: "", q: "", templateId: "", source: "", page: 1, pageSize: 25 };

const HISTORY_DATE_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Karachi",
});

function formatLogDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : HISTORY_DATE_FMT.format(date);
}

function HistoryRowsSkeleton({ count }: { count: number }) {
  const rows = Array.from({ length: count }, (_, index) => index);
  return (
    <div role="status" aria-busy="true" aria-label="Loading email history">
      <span className="sr-only">Loading email history</span>
      <div aria-hidden>
        <div className="hidden overflow-hidden rounded-b-[var(--radius-card)] border border-t-0 border-[var(--color-border-subtle)] bg-card md:block">
          <PlatformTableShell embedded minWidth={800} className="scrollbar-hide">
            <thead className={COLLECTIONS_TABLE_THEAD}>
              <tr>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48 pl-4 md:pl-5")}>Party</th>
                <th className={COLLECTIONS_TABLE_HEAD}>Invoice</th>
                <th className={COLLECTIONS_TABLE_HEAD}>Email</th>
                <th className={COLLECTIONS_TABLE_HEAD}>Sent</th>
                <th className={cn(COLLECTIONS_TABLE_HEAD, "pr-4 text-right md:pr-5")}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((index) => (
                <tr key={index} className="border-t border-[var(--color-border-subtle)]">
                  <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64 pl-4 md:pl-5")}>
                    <div className="flex min-w-0 items-center gap-3">
                      <CollectionsBone className="size-9 shrink-0 rounded-full!" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <CollectionsBone className={cn("h-3.5 max-w-full", index % 2 ? "w-32" : "w-40")} />
                        <CollectionsBone className="h-2.5 w-36 max-w-full" />
                      </div>
                    </div>
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <CollectionsBone className="h-3.5 w-24 max-w-full" />
                    <CollectionsBone className="mt-2 h-2.5 w-40 max-w-full" />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <CollectionsBone className="h-5 w-16 rounded-full!" />
                    <CollectionsBone className="mt-2 h-2.5 w-24" />
                  </td>
                  <td className={COLLECTIONS_TABLE_CELL}>
                    <CollectionsBone className="h-3.5 w-24" />
                    <CollectionsBone className="mt-2 h-2.5 w-20" />
                  </td>
                  <td className={cn(COLLECTIONS_TABLE_CELL, "pr-4 md:pr-5")}>
                    <CollectionsBone className="ml-auto h-2 w-5 rounded-full!" />
                  </td>
                </tr>
              ))}
            </tbody>
          </PlatformTableShell>
        </div>
        <PlatformMobileCardList className="rounded-t-none border-t-0">
          {rows.map((index) => (
            <article key={index} className="space-y-3 p-4">
              <div className="flex items-start gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <CollectionsBone className="size-9 shrink-0 rounded-full!" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <CollectionsBone className="h-3.5 w-32 max-w-full" />
                    <CollectionsBone className="h-3 w-36 max-w-full" />
                  </div>
                </div>
                <CollectionsBone className="h-8 w-8 shrink-0 rounded-full!" />
              </div>
              <div className="flex h-5 items-center justify-between gap-2">
                <CollectionsBone className="h-5 w-16 rounded-full!" />
                <CollectionsBone className="h-3 w-24 max-w-[50%]" />
              </div>
            </article>
          ))}
        </PlatformMobileCardList>
      </div>
    </div>
  );
}

export function EmailHistoryPanel({ canSend, refreshKey }: { canSend: boolean; refreshKey: number }) {
  const t = useTr();
  const [filters, setFilters] = useState<BillingLogFilters>(DEFAULT_LOG);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [rawData, setRawData] = useState<EmailBillingLogResult | null>(null);
  const [serverPaginated, setServerPaginated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<EmailBillingLogRow | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const retryInFlight = useRef(false);
  const loadVersion = useRef(0);
  const write = useCallback((patch: Partial<BillingLogFilters>) => {
    setFilters((current) => ({ ...current, ...patch, page: Object.keys(patch).every((k) => k === "page") ? patch.page ?? 1 : 1 }));
  }, []);
  const serverKey = useMemo(
    () =>
      serverPaginated
        ? JSON.stringify(filters)
        : JSON.stringify({ from: filters.from, to: filters.to, status: filters.status }),
    [serverPaginated, filters],
  );
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoading(true);
    setError("");
    try {
      const parsed = JSON.parse(serverKey) as Partial<BillingLogFilters>;
      const result = await loadEmailBillingLog(serverPaginated ? parsed : { ...DEFAULT_LOG, ...parsed });
      if (version !== loadVersion.current) return;
      setRawData(result);
      if (!result.allRows && !serverPaginated) {
        setServerPaginated(true);
      } else if (result.allRows && serverPaginated) {
        setServerPaginated(false);
      }
    } catch (err) {
      if (version === loadVersion.current) setError(errorText(err));
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [serverKey, serverPaginated]);
  useEffect(() => {
    void load();
    return () => { loadVersion.current += 1; };
  }, [load, refreshKey]);
  useEffect(() => {
    if (!serverPaginated) return;
    const timer = window.setTimeout(() => { if (query !== filters.q) write({ q: query }); }, 250);
    return () => window.clearTimeout(timer);
  }, [query, filters.q, write, serverPaginated]);

  const data = useMemo<EmailBillingLogResult | null>(() => {
    if (!rawData?.allRows) return rawData;
    const needle = deferredQuery.trim().toLowerCase();
    const filtered = !needle
      ? rawData.allRows
      : rawData.allRows.filter((row) => {
          const tokens = needle.split(/\s+/).filter(Boolean);
          const haystack = [row.partyName, row.invoiceNo, row.email, row.subject, row.status, row.error]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return tokens.every((token) => haystack.includes(token));
        });
    const total = filtered.length;
    const pageCount = Math.max(1, Math.ceil(total / filters.pageSize));
    const safePage = Math.min(Math.max(1, filters.page), pageCount);
    const start = (safePage - 1) * filters.pageSize;
    return {
      ...rawData,
      rows: filtered.slice(start, start + filters.pageSize),
      total,
    };
  }, [rawData, deferredQuery, filters.page, filters.pageSize]);

  async function retry(id: string) {
    if (retryInFlight.current) return;
    retryInFlight.current = true;
    setRetryingId(id);
    try {
      const result = await retryEmailBillingMessage(id);
      if (result.status === "sent") toast.success("Email sent.");
      else toast.error(result.error || "Could not resend this email.");
      if (detail?.id === id) setDetail(null);
      await load();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      retryInFlight.current = false;
      setRetryingId(null);
    }
  }

  const rows = data?.rows ?? [];
  const hasFilters = Boolean(query.trim() || filters.q || filters.status || filters.from || filters.to);
  const statusOptions = [
    { value: "", label: "All statuses" },
    { value: "sent", label: t("emailOrg.status.sent") },
    { value: "queued", label: t("emailOrg.status.queued") },
    { value: "failed", label: t("emailOrg.status.failed") },
  ];
  const activeChips: { label: string; clear: Partial<BillingLogFilters> }[] = [
    ...(filters.status ? [{ label: `Status · ${EMAIL_STATUS_LABEL[filters.status as keyof typeof EMAIL_STATUS_LABEL] ?? filters.status}`, clear: { status: "" } }] : []),
    ...(filters.from ? [{ label: `From · ${formatLogDate(`${filters.from}T12:00:00Z`)}`, clear: { from: "" } }] : []),
    ...(filters.to ? [{ label: `To · ${formatLogDate(`${filters.to}T12:00:00Z`)}`, clear: { to: "" } }] : []),
  ];
  const rowActions = (row: EmailBillingLogRow) => [
    { label: "Email details", onClick: () => setDetail(row) },
    ...(canSend && row.retryable ? [{ label: t("emailOrg.common.retry"), onClick: () => void retry(row.id) }] : []),
  ];

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label="Email delivery history">
      <div className="mx-auto grid w-full grid-cols-1 gap-3 md:max-w-[calc(75%-0.1875rem)] md:grid-cols-3" aria-busy={loading}>
        <Kpi tone="hero" label="Reminded today" prefix="Rs" value={data ? data.summary.amountReminded.toLocaleString("en-PK", { maximumFractionDigits: 0 }) : "—"} caption="Outstanding balance emailed" state={loading && !data ? "loading" : "default"} />
        <Kpi tone="neutral" label="Sent today" value={data ? data.summary.sentToday.toLocaleString("en-PK") : "—"} caption="Accepted by the mail provider" state={loading && !data ? "loading" : "default"} />
        <Kpi tone="risk" litWhen={data?.summary.failed} label="Failed today" value={data ? data.summary.failed.toLocaleString("en-PK") : "—"} caption="Can be retried" state={loading && !data ? "loading" : "default"} />
      </div>

      <div className="min-w-0" aria-busy={loading}>
        <CollectionsTableStickyBar>
          <div className="flex flex-wrap items-center gap-2">
            <div className={COLLECTIONS_TOOLBAR_SEARCH_WRAP}>
              <PlatformSearchField
                value={query}
                onChange={setQuery}
                placeholder="Search party, invoice or email"
                aria-label="Search email history"
                inputClassName={COLLECTIONS_TOOLBAR_SEARCH_INPUT}
              />
            </div>
            <ErpDropdown
              aria-label={t("emailOrg.activity.filterLabel")}
              value={filters.status}
              options={statusOptions}
              onChange={(status) => write({ status })}
              className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-auto min-w-28 flex-1 md:flex-none md:shrink-0")}
              matchTriggerWidth
              compact
            />
            <div className="w-36 max-md:w-[calc(50%-0.25rem)]">
              <label className="sr-only" htmlFor="email-log-from">From date</label>
              <DatePickerField
                id="email-log-from"
                value={filters.from}
                onChange={(from) => write({ from })}
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-full justify-between border-[var(--color-control-border)] bg-card font-normal")}
              />
            </div>
            <div className="w-36 max-md:w-[calc(50%-0.25rem)]">
              <label className="sr-only" htmlFor="email-log-to">To date</label>
              <DatePickerField
                id="email-log-to"
                value={filters.to}
                onChange={(to) => write({ to })}
                className={cn(COLLECTIONS_TOOLBAR_CONTROL, "w-full justify-between border-[var(--color-control-border)] bg-card font-normal")}
              />
            </div>
            <span aria-hidden className={COLLECTIONS_TOOLBAR_DIVIDER} />
            <Button
              variant="outline"
              aria-label="Refresh history"
              title="Refresh history"
              disabled={loading}
              onClick={() => void load()}
              className={COLLECTIONS_TOOLBAR_ICON_BTN}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin motion-reduce:animate-none")} aria-hidden />
            </Button>
          </div>
          {activeChips.length ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeChips.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-lg bg-muted px-2.5 text-xs focus-visible:outline-2 focus-visible:outline-ring md:min-h-9"
                  onClick={() => write(chip.clear)}
                  aria-label={`Remove filter ${chip.label}`}
                >
                  <span className="truncate">{chip.label}</span>
                  <X className="size-3 shrink-0" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => write({ status: "", from: "", to: "" })}
                className="min-h-11 cursor-pointer px-2 text-xs text-muted-foreground hover:text-foreground md:min-h-9"
              >
                Clear filters
              </button>
            </div>
          ) : null}
        </CollectionsTableStickyBar>

        {error ? (
          <CollectionsTableStateBox>
            <BillingState error title="Could not load history" detail={error} onRetry={() => void load()} />
          </CollectionsTableStateBox>
        ) : data && !data.schemaReady ? (
          <CollectionsTableStateBox>
            <BillingState title="Email billing is unavailable" detail="Apply the email billing migration on this database, then refresh." />
          </CollectionsTableStateBox>
        ) : loading ? (
          <HistoryRowsSkeleton count={Math.min(filters.pageSize, Math.max(rows.length, 6))} />
        ) : !rows.length ? (
          <CollectionsTableStateBox>
            <BillingState
              title={hasFilters ? t("emailOrg.activity.noMatch") : "No emails yet"}
              detail={hasFilters ? "Change or clear your filters to see more emails." : "Reminders you send will be listed here."}
            />
          </CollectionsTableStateBox>
        ) : (
          <>
            <CollectionsTableBodyShell minWidth={800} ariaLabel="Email delivery history">
              <thead className={COLLECTIONS_TABLE_THEAD}>
                <tr>
                  <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "min-w-48 pl-4 md:pl-5")}>Party</th>
                  <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Invoice</th>
                  <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Email</th>
                  <th scope="col" className={COLLECTIONS_TABLE_HEAD}>Sent</th>
                  <th scope="col" className={cn(COLLECTIONS_TABLE_HEAD, "pr-4 text-right md:pr-5")}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const timestamp = row.sentAt ?? row.createdAt;
                  return (
                    <tr key={row.id} className={collectionsTableRowClass(false)}>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-64 pl-4 md:pl-5")}>
                        <button
                          type="button"
                          onClick={() => setDetail(row)}
                          className={cn(COLLECTIONS_ROW_FOCUS, "flex min-h-11 w-full items-center gap-3 text-left hover:underline")}
                        >
                          <PartyAvatar name={row.partyName || row.email} />
                          <span className="min-w-0 space-y-1">
                            <span className="line-clamp-2 block font-medium leading-5">{row.partyName || "—"}</span>
                            <span className="block break-all text-[11px] text-muted-foreground">{row.email}</span>
                          </span>
                        </button>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-72")}>
                        <button
                          type="button"
                          onClick={() => setDetail(row)}
                          className={cn(COLLECTIONS_ROW_FOCUS, "block text-left text-sm font-medium whitespace-nowrap hover:underline")}
                        >
                          {row.invoiceNo || "—"}
                        </button>
                        {row.subject ? (
                          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground" title={row.subject}>
                            {row.subject}
                          </p>
                        ) : null}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "max-w-60")}>
                        <EmailStatus status={row.status} />
                        {row.error ? (
                          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-destructive" title={row.error}>
                            {row.error}
                          </p>
                        ) : row.delivery?.host ? (
                          <p className="mt-1 truncate text-[11px] leading-relaxed text-muted-foreground">
                            {row.delivery.host}
                          </p>
                        ) : null}
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "whitespace-nowrap")}>
                        <p className="text-sm tabular-nums">{formatLogDate(timestamp)}</p>
                        <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                          <time dateTime={timestamp}>{formatActivityClock(timestamp)}</time>
                          {row.triggeredBy ? ` · ${row.triggeredBy}` : ""}
                        </p>
                      </td>
                      <td className={cn(COLLECTIONS_TABLE_CELL, "pr-4 text-right md:pr-5")}>
                        <BillingRowMenu label={`Actions for ${row.invoiceNo || row.email}`} disabled={retryingId !== null} actions={rowActions(row)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </CollectionsTableBodyShell>
            <PlatformMobileCardList className="rounded-t-none border-t-0">
              {rows.map((row) => {
                const timestamp = row.sentAt ?? row.createdAt;
                return (
                  <article key={row.id} className="space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => setDetail(row)}
                        className={cn(COLLECTIONS_ROW_FOCUS, "flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left")}
                      >
                        <PartyAvatar name={row.partyName || row.email} />
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-medium">{row.partyName || "—"}</span>
                          <span className="mt-1 block break-all text-xs text-muted-foreground">
                            {[row.invoiceNo, row.email].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </button>
                      <BillingRowMenu label={`Actions for ${row.invoiceNo || row.email}`} disabled={retryingId !== null} actions={rowActions(row)} />
                    </div>
                    {row.subject ? <p className="line-clamp-2 text-xs text-muted-foreground">{row.subject}</p> : null}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <EmailStatus status={row.status} />
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {formatLogDate(timestamp)} · <time dateTime={timestamp}>{formatActivityClock(timestamp)}</time>
                        {row.triggeredBy ? ` · ${row.triggeredBy}` : ""}
                      </span>
                    </div>
                    {row.error || (canSend && row.retryable) ? (
                      <div className={cn("space-y-2", row.error && "rounded-xl bg-destructive/10 px-3 py-2.5")}>
                        {row.error ? <p className="text-xs leading-relaxed break-words text-destructive">{row.error}</p> : null}
                        {canSend && row.retryable ? (
                          <BillingButton disabled={retryingId !== null} onClick={() => void retry(row.id)}>
                            <RotateCcw className={cn("size-4", retryingId === row.id && "animate-spin motion-reduce:animate-none")} aria-hidden />
                            {t("emailOrg.common.retry")}
                          </BillingButton>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </PlatformMobileCardList>
          </>
        )}

        {data?.schemaReady && data.total > 0 ? (
          <CollectionsTablePagination
            page={filters.page}
            pageSize={filters.pageSize}
            total={data.total}
            onPage={(page) => { if (!loading) write({ page }); }}
            onPageSize={(value) => write({ pageSize: Number(value) })}
            disabled={loading}
            pageSizeLabel="History rows per page"
          />
        ) : null}
      </div>

      <BillingDrawer
        center
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.invoiceNo || "Email details"}
        description={detail?.partyName || detail?.email}
        footer={
          detail && canSend && detail.retryable ? (
            <div className="flex justify-end">
              <BillingButton primary disabled={retryingId !== null} onClick={() => void retry(detail.id)}>
                <RotateCcw className={cn("size-4", retryingId === detail.id && "animate-spin motion-reduce:animate-none")} aria-hidden />
                {t("emailOrg.common.retry")}
              </BillingButton>
            </div>
          ) : undefined
        }
      >
        {detail ? (
          <div className="space-y-6">
            <div className="rounded-2xl bg-muted p-4">
              <p className="text-xs text-muted-foreground">Subject</p>
              <p className="mt-1.5 text-sm font-medium break-words text-foreground">{detail.subject || "—"}</p>
            </div>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Status</dt>
                <dd><EmailStatus status={detail.status} /></dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Recipient</dt>
                <dd className="text-right break-all">{detail.email}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Sent</dt>
                <dd className="text-right tabular-nums">
                  {formatLogDate(detail.sentAt ?? detail.createdAt)} · {formatActivityClock(detail.sentAt ?? detail.createdAt)}
                </dd>
              </div>
              {detail.triggeredBy ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Triggered by</dt>
                  <dd className="text-right">{detail.triggeredBy}</dd>
                </div>
              ) : null}
              {detail.delivery?.host ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Mail host</dt>
                  <dd className="text-right break-all">{detail.delivery.host}</dd>
                </div>
              ) : null}
            </dl>
            {detail.error ? (
              <div className="rounded-2xl bg-destructive/10 p-3.5 text-xs leading-relaxed break-words text-destructive">
                {detail.error}
              </div>
            ) : null}
          </div>
        ) : null}
      </BillingDrawer>
    </section>
  );
}
