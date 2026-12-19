"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MessageCircle, UserCheck, X } from "lucide-react";
import { loadInsightsWhatsAppDay } from "@/actions/insights-hub";
import { AppLink } from "@/components/loading/app-link";
import { reachedRate } from "@/components/collections/whatsapp-billing/history-stats";
import { nf, percentOf, STATUS_FILL, STATUS_PILL, type HistoryStatusKey } from "@/components/collections/whatsapp-billing/history-status";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import { formatDayKeyLabel, karachiDayKey } from "@/lib/collections/whatsapp-billing/schedule";
import { buildSevenDaySeries } from "@/lib/collections/whatsapp-billing/seven-day";
import {
  WHATSAPP_STATUS_LABEL,
  type BillingLogRow,
  type BillingLogStats,
} from "@/lib/collections/whatsapp-billing/types";
import type { InsightsWidgetSize, WhatsAppInsightData } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

const FUNNEL_KEYS: HistoryStatusKey[] = ["read", "delivered", "sent", "queued", "failed"];

type DayFilterState = {
  forData: WhatsAppInsightData;
  selectedDay: string | null;
  dayData: { day: string; stats: BillingLogStats; recentLogs: BillingLogRow[] } | null;
  dayLoading: boolean;
  dayError: string | null;
};

export function WhatsAppDeliveryWidget({
  data,
  size,
  searchQuery,
  onInspect,
}: {
  data: WhatsAppInsightData;
  size: InsightsWidgetSize;
  searchQuery: string;
  onInspect: () => void;
}) {
  const [nowMs] = useState(() => Date.now());
  const today = useMemo(() => karachiDayKey(new Date(nowMs)), [nowMs]);

  const [dayState, setDayState] = useState<DayFilterState>(() => ({
    forData: data,
    selectedDay: null,
    dayData: null,
    dayLoading: false,
    dayError: null,
  }));

  const dayCacheRef = useRef<Map<string, { stats: BillingLogStats; recentLogs: BillingLogRow[] }>>(new Map());
  const reqSeqRef = useRef(0);

  useEffect(() => {
    dayCacheRef.current.clear();
    reqSeqRef.current += 1;
  }, [data]);

  const isCurrentData = dayState.forData === data;
  const selectedDay = isCurrentData ? dayState.selectedDay : null;
  const dayData = isCurrentData ? dayState.dayData : null;
  const dayLoading = isCurrentData ? dayState.dayLoading : false;
  const dayError = isCurrentData ? dayState.dayError : null;

  async function handleSelectDay(day: string) {
    if (selectedDay === day) {
      reqSeqRef.current += 1;
      setDayState({
        forData: data,
        selectedDay: null,
        dayData: null,
        dayLoading: false,
        dayError: null,
      });
      return;
    }

    const cached = dayCacheRef.current.get(day);
    if (cached) {
      reqSeqRef.current += 1;
      setDayState({
        forData: data,
        selectedDay: day,
        dayData: { day, stats: cached.stats, recentLogs: cached.recentLogs },
        dayLoading: false,
        dayError: null,
      });
      return;
    }

    const seq = ++reqSeqRef.current;
    setDayState({
      forData: data,
      selectedDay: day,
      dayData: null,
      dayLoading: true,
      dayError: null,
    });

    try {
      const res = await loadInsightsWhatsAppDay(day);
      if (seq !== reqSeqRef.current) return;
      if (res.ok) {
        dayCacheRef.current.set(day, { stats: res.stats, recentLogs: res.recentLogs });
        setDayState({
          forData: data,
          selectedDay: day,
          dayData: { day, stats: res.stats, recentLogs: res.recentLogs },
          dayLoading: false,
          dayError: null,
        });
      } else {
        setDayState({
          forData: data,
          selectedDay: day,
          dayData: null,
          dayLoading: false,
          dayError: res.message,
        });
      }
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setDayState({
        forData: data,
        selectedDay: day,
        dayData: null,
        dayLoading: false,
        dayError: err instanceof Error ? err.message : "Could not load WhatsApp delivery logs for this day.",
      });
    }
  }

  const activeStats = selectedDay && dayData?.day === selectedDay ? dayData.stats : data.stats;
  const activeLogs = selectedDay && dayData?.day === selectedDay ? dayData.recentLogs : data.recentLogs;
  const { summary, byTemplate } = activeStats;
  const cadenceSourceWeek = dayData?.stats.week?.length ? dayData.stats.week : data.stats.week;
  const showCadence =
    data.stats.week.length > 0 || data.stats.summary.total > 0 || data.recentLogs.length > 0;
  const cadence = useMemo(
    () => (showCadence ? buildSevenDaySeries(cadenceSourceWeek, today) : []),
    [showCadence, cadenceSourceWeek, today]
  );

  const selectedDayLabel = selectedDay
    ? selectedDay === today
      ? "Today"
      : formatDayKeyLabel(selectedDay)
    : null;

  const total = summary.total;
  const reached = reachedRate(summary);
  const maxWeek = Math.max(1, ...cadence.map((d) => d.total));
  const visibleLogs = activeLogs.slice(0, size === "compact" ? 3 : 5);

  const reachTone =
    reached === null
      ? "text-muted-foreground"
      : reached === 0 && summary.failed > 0
        ? "text-destructive"
        : reached < 60
          ? "text-[var(--color-warning-ink)]"
          : "text-[var(--color-success-ink)]";

  return (
    <div className="flex flex-col gap-3">
      {/* Funnel headline + segmented bar */}
      <div className="rounded-2xl bg-[var(--color-field)] p-3.5">
        {dayLoading ? (
          <div role="status" aria-busy="true">
            <span className="sr-only">Loading day telemetry…</span>
            <div aria-hidden className="flex items-start justify-between gap-3">
              <div>
                <div className="erp-ld-bone h-3 w-28 rounded-md" />
                <div className="erp-ld-bone mt-2 h-7 w-16 rounded-lg" />
              </div>
              <div className="flex flex-col items-end">
                <div className="erp-ld-bone h-3 w-24 rounded-md" />
                <div className="erp-ld-bone mt-2 h-7 w-14 rounded-lg" />
              </div>
            </div>
            <div aria-hidden className="erp-ld-bone mt-3 h-3 w-full rounded-full" />
            <div aria-hidden className="mt-3 grid grid-cols-3 gap-1.5 @xs:grid-cols-5">
              {FUNNEL_KEYS.map((key) => (
                <div key={key} className="rounded-xl bg-card px-1.5 py-2">
                  <div className="erp-ld-bone mx-auto h-2.5 w-10 rounded-md" />
                  <div className="erp-ld-bone mx-auto mt-2 h-3.5 w-6 rounded-md" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs text-muted-foreground">
                  Messages logged
                  {selectedDayLabel ? (
                    <span className="font-medium text-foreground"> · {selectedDayLabel}</span>
                  ) : null}
                </span>
                <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-[var(--color-ink)]">
                  {nf(total)}
                </p>
              </div>
              <div className="text-end">
                <span className="text-xs text-muted-foreground">Reached handset</span>
                <p className={cn("mt-1 text-2xl font-bold tracking-tight tabular-nums", reachTone)}>
                  {reached === null ? "—" : `${reached}%`}
                </p>
              </div>
            </div>

            {/* Segmented funnel bar matching HistoryStats */}
            <div
              role="img"
              aria-label={`WhatsApp funnel: ${total} messages`}
              className="mt-3 flex h-3 gap-[2px] overflow-hidden rounded-full bg-card"
            >
              {total > 0
                ? FUNNEL_KEYS.filter((k) => summary[k] > 0).map((key) => (
                    <div
                      key={key}
                      className={cn("min-w-1", STATUS_FILL[key])}
                      style={{ flexGrow: summary[key], flexBasis: 0 }}
                    />
                  ))
                : null}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1.5 text-center @xs:grid-cols-5">
              {FUNNEL_KEYS.map((key) => {
                const count = summary[key];
                return (
                  <div key={key} className="rounded-xl bg-card px-1.5 py-2">
                    <span className="flex items-center justify-center gap-1 text-[10px] font-medium text-muted-foreground">
                      <span className={cn("size-1.5 rounded-xs", STATUS_FILL[key])} aria-hidden />
                      <span className="truncate">{WHATSAPP_STATUS_LABEL[key]}</span>
                    </span>
                    <span className={cn("mt-1 block text-xs font-bold tabular-nums", key === "failed" && count > 0 && "text-destructive")}>
                      {nf(count)}
                    </span>
                    {count > 0 && total > 0 ? (
                      <span className="block text-[10px] text-muted-foreground tabular-nums">
                        {percentOf(count, total)}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* 7-day strip & Templates / Inbox split */}
      <div className={cn("grid items-start gap-3", size === "wide" ? "grid-cols-1 @2xl:grid-cols-12" : "grid-cols-1")}>
        {cadence.length > 0 ? (
          <div className={cn("rounded-2xl border border-[var(--color-border-subtle)] p-3.5", size === "wide" ? "@2xl:col-span-5" : "")}>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground">7-day send cadence</span>
              <div className="flex items-center gap-2">
                {selectedDayLabel && selectedDay ? (
                  <button
                    type="button"
                    onClick={() => void handleSelectDay(selectedDay)}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--color-success-tint)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-success-ink)] transition-colors hover:opacity-85"
                    aria-label={`Clear ${selectedDayLabel} filter`}
                  >
                    {selectedDayLabel}
                    <X className="size-3" aria-hidden />
                  </button>
                ) : null}
                <button type="button" onClick={onInspect} className="text-[11px] font-medium text-muted-foreground hover:text-foreground">
                  Delivery logs →
                </button>
              </div>
            </div>
            <div role="group" aria-label="Select a day from the last 7 days" className="flex items-stretch gap-1.5">
              {cadence.map((day) => {
                const selected = selectedDay === day.day;
                const [weekday = "", dayOfMonth = ""] = formatDayKeyLabel(day.day).split(" ");
                const label = day.day === today ? "Today" : weekday;
                const barHeight = day.total && maxWeek ? Math.max(10, Math.round((day.total / maxWeek) * 48)) : 4;
                return (
                  <button
                    key={day.day}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${day.day === today ? "Today" : formatDayKeyLabel(day.day)}, ${nf(day.total)} messages`}
                    onClick={() => void handleSelectDay(day.day)}
                    className={cn(
                      "flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-end gap-1.5 rounded-2xl px-1 py-2 transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                      selected
                        ? "bg-[var(--color-success-tint)] ring-2 ring-[var(--color-forest)] dark:ring-primary"
                        : "bg-[var(--color-field)] hover:bg-muted"
                    )}
                  >
                    <span className={cn("text-[11px] font-semibold tabular-nums", !selected && "text-muted-foreground")}>
                      {nf(day.total)}
                    </span>
                    <div className="flex h-12 w-full items-end justify-center">
                      <span
                        aria-hidden
                        className={cn(
                          "block w-[70%] max-w-6 rounded-md transition-[height] duration-300 motion-reduce:transition-none",
                          selected
                            ? "bg-[var(--color-forest)] dark:bg-primary"
                            : day.total > 0
                              ? "bg-[var(--color-forest)]/45 dark:bg-primary/45"
                              : "bg-[var(--color-border-subtle)]"
                        )}
                        style={{ height: barHeight }}
                      />
                    </div>
                    <span className="flex flex-col items-center gap-px leading-tight">
                      <span
                        className={cn(
                          "text-[9.5px] font-semibold tracking-wide uppercase",
                          selected ? "text-[var(--color-success-ink)]" : "text-muted-foreground"
                        )}
                      >
                        {label}
                      </span>
                      <span className="text-xs font-bold tabular-nums">{dayOfMonth}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className={cn("flex flex-col gap-3", size === "wide" && cadence.length > 0 ? "@2xl:col-span-7" : "@2xl:col-span-12")}>
          {data.inbox.available ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--color-border-subtle)] bg-card px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <MessageCircle className="size-4 text-[var(--color-forest)] dark:text-[var(--color-lime)]" aria-hidden />
                <span className="font-semibold text-foreground">
                  {data.inbox.openConversations} inbox chats
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {data.inbox.unreadCount} unread
                </span>
              </div>
              <div className="flex items-center gap-2">
                {data.inbox.needsHumanCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-warning-tint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-warning-ink)]">
                    <UserCheck className="size-3" aria-hidden />
                    {data.inbox.needsHumanCount} need human
                  </span>
                ) : null}
                <AppLink href="/whatsapp/inbox" className="font-semibold text-foreground hover:underline">
                  Inbox →
                </AppLink>
              </div>
            </div>
          ) : null}

          {dayLoading ? (
            <div role="status" aria-busy="true" className="rounded-2xl bg-[var(--color-field)] p-3">
              <span className="sr-only">Loading day logs…</span>
              <div aria-hidden className="flex flex-col gap-2">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="flex items-center justify-between gap-2">
                    <div className="erp-ld-bone h-3.5 w-3/5 rounded-md" />
                    <div className="erp-ld-bone h-5 w-14 rounded-full" />
                  </div>
                ))}
              </div>
            </div>
          ) : dayError && selectedDay ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
              <span className="min-w-0 truncate">{dayError}</span>
              <button
                type="button"
                onClick={() => void handleSelectDay(selectedDay)}
                className="shrink-0 rounded-full bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {byTemplate.length > 0 && size !== "compact" ? (
                <div className="flex flex-wrap gap-1.5">
                  {byTemplate.slice(0, 4).map((tpl) => (
                    <span
                      key={tpl.key}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-field)] px-2.5 py-1 text-[11px] font-medium text-foreground"
                    >
                      <HighlightedText text={tpl.name} query={searchQuery} />
                      <span className="tabular-nums text-muted-foreground">{nf(tpl.total)}</span>
                    </span>
                  ))}
                </div>
              ) : null}

              {visibleLogs.length > 0 ? (
                <div className="rounded-2xl bg-[var(--color-field)] p-3">
                  <ul className="flex flex-col gap-1.5">
                    {visibleLogs.map((log) => (
                      <li key={log.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate font-medium text-foreground">
                          <HighlightedText text={log.partyName || log.phone} query={searchQuery} />
                          {log.invoiceNo ? (
                            <span className="ms-1.5 text-[11px] text-muted-foreground">
                              (<HighlightedText text={log.invoiceNo} query={searchQuery} />)
                            </span>
                          ) : null}
                        </span>
                        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold", STATUS_PILL[log.status])}>
                          {WHATSAPP_STATUS_LABEL[log.status]}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : selectedDay && selectedDayLabel ? (
                <div className="rounded-2xl bg-[var(--color-field)] px-3.5 py-3 text-xs text-muted-foreground">
                  No messages logged on {selectedDayLabel}.
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
