"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UserCheck, X } from "lucide-react";
import { loadDashboardWhatsAppDay } from "@/actions/dashboard-whatsapp";
import { useI18n } from "@/components/language-provider";
import { reachedRate } from "@/components/collections/whatsapp-billing/history-stats";
import { AppLink } from "@/components/loading/app-link";
import { WhatsAppMonoIcon } from "@/components/ui/whatsapp-mono-icon";
import { formatDayKeyLabel, karachiDayKey } from "@/lib/collections/whatsapp-billing/schedule";
import { buildSevenDaySeries } from "@/lib/collections/whatsapp-billing/seven-day";
import type { BillingLogSummary } from "@/lib/collections/whatsapp-billing/types";
import type { WhatsAppInsightData } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";
import {
  INNER_CHIP,
  INNER_PANEL,
  RadialRing,
  SegmentedBar,
  useFitCount,
  WidgetEmptyState,
  type WidgetRenderContext,
} from "./widget-primitives";

const EMPTY_SUMMARY: BillingLogSummary = {
  total: 0,
  queued: 0,
  sent: 0,
  delivered: 0,
  read: 0,
  failed: 0,
  unreachable: 0,
  amountReminded: 0,
};

/** A bar the user picked. `forData` ties it to one dashboard load, so a refresh drops it. */
type DaySelection = {
  forData: WhatsAppInsightData;
  day: string;
  status: "loading" | "ready" | "error";
  summary?: BillingLogSummary;
};

export function CommsWhatsAppDeliveryWidget({
  data,
  ctx,
}: {
  data: WhatsAppInsightData;
  ctx: WidgetRenderContext;
}) {
  const { t } = useI18n();
  const [nowMs] = useState(() => Date.now());
  const today = useMemo(() => karachiDayKey(new Date(nowMs)), [nowMs]);

  const [selection, setSelection] = useState<DaySelection | null>(null);
  const dayCacheRef = useRef(new Map<string, BillingLogSummary>());
  const requestSeqRef = useRef(0);

  useEffect(() => {
    dayCacheRef.current.clear();
    requestSeqRef.current += 1;
  }, [data]);

  const active = selection && selection.forData === data ? selection : null;
  const selectedDay = active?.day ?? null;
  const figuresFailed = active?.status === "error";
  // Without a pick the left panel shows the dashboard period. A pick shows that day. While a day loads, the period
  // numbers stay on screen dimmed. A failed day shows dashes, never the period numbers.
  const summary: BillingLogSummary = figuresFailed ? EMPTY_SUMMARY : (active?.summary ?? data.stats.summary);
  const busy = active?.status === "loading";
  const figure = (value: number) => (figuresFailed ? "—" : String(value));

  const reached = summary.delivered + summary.read;
  const reachPct = reachedRate(summary) ?? 0;
  const hasWeekBars = data.stats.week.some((w) => w.total > 0);
  const cadence = useMemo(() => buildSevenDaySeries(data.stats.week, today), [data.stats.week, today]);
  const maxDay = Math.max(1, ...cadence.map((d) => d.total));
  const isWide = !ctx.isMobile && ctx.cols >= 6;
  const showLogsList = !hasWeekBars && data.recentLogs.length > 0 && (ctx.isMobile || isWide || ctx.rows >= 4);

  const {
    containerRef: logsRef,
    visibleCount: logsVisible,
    slotHeight: logSlotHeight,
  } = useFitCount({
    totalCount: showLogsList ? data.recentLogs.length : 0,
    minRowHeight: 36,
    gap: 6,
    fallbackCount: isWide ? 3 : 2,
    minCount: 1,
  });
  const recentLogs = data.recentLogs.slice(0, logsVisible);
  const logRoomy = logSlotHeight >= 46;

  // Picking a bar again, or the chip, clears it. Each pick loads that day once; the cache is dropped when `data` changes.
  const selectDay = useCallback(
    (day: string) => {
      if (selectedDay === day) {
        requestSeqRef.current += 1;
        setSelection(null);
        return;
      }

      const cached = dayCacheRef.current.get(day);
      if (cached) {
        requestSeqRef.current += 1;
        setSelection({ forData: data, day, status: "ready", summary: cached });
        return;
      }

      const seq = ++requestSeqRef.current;
      setSelection({ forData: data, day, status: "loading" });
      loadDashboardWhatsAppDay(day)
        .then((res) => {
          if (seq !== requestSeqRef.current) return;
          if (res.ok) {
            dayCacheRef.current.set(day, res.summary);
            setSelection({ forData: data, day, status: "ready", summary: res.summary });
          } else {
            setSelection({ forData: data, day, status: "error" });
          }
        })
        .catch(() => {
          if (seq !== requestSeqRef.current) return;
          setSelection({ forData: data, day, status: "error" });
        });
    },
    [data, selectedDay]
  );

  const clearDay = useCallback(() => {
    requestSeqRef.current += 1;
    setSelection(null);
  }, []);

  if (data.stats.summary.total === 0 && !data.inbox.available) {
    return (
      <WidgetEmptyState
        title={t("dashboard.w.noWhatsapp")}
        hint={t("dashboard.w.noWhatsappHint")}
        ctaLabel={t("dashboard.w.whatsappBilling")}
        ctaHref="/collections/whatsapp"
      />
    );
  }

  const selectedDayLabel = selectedDay
    ? selectedDay === today
      ? t("dashboard.w.today")
      : formatDayKeyLabel(selectedDay)
    : null;

  const ringColor =
    summary.total > 0 && reachPct === 0
      ? "#d93a3d"
      : reachPct >= 75
        ? "var(--color-forest)"
        : "#d9631a";

  const reachLabel = selectedDayLabel ? `Reach rate · ${selectedDayLabel}` : "Reach rate";
  const statusText = figuresFailed
    ? t("dashboard.w.dayLoadFailed")
    : summary.failed > 0
      ? t("dashboard.w.failedCount", { count: summary.failed })
      : t("dashboard.w.deliveryHealthy");

  const handoffChip = data.inbox.available ? (
    <AppLink
      href="/whatsapp/inbox"
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-transform active:scale-[0.96]",
        data.inbox.needsHumanCount > 0
          ? "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)]"
          : "bg-[var(--color-field)] text-foreground"
      )}
    >
      <UserCheck className="size-3.5" aria-hidden />
      <span>
        {data.inbox.needsHumanCount > 0
          ? t("dashboard.w.handoff", { count: data.inbox.needsHumanCount })
          : t("dashboard.w.unread", { count: data.inbox.unreadCount })}
      </span>
    </AppLink>
  ) : null;

  const funnelSegments = [
    { key: "read", value: summary.read, color: "#3e9b3a", title: `${t("dashboard.w.read")}: ${summary.read}` },
    { key: "delivered", value: summary.delivered, color: "var(--color-forest)", title: `${t("dashboard.w.delivered")}: ${summary.delivered}` },
    { key: "sent", value: summary.sent + summary.queued, color: "#9a9993", title: `${t("dashboard.w.sentQueued")}: ${summary.sent + summary.queued}` },
    { key: "failed", value: summary.failed + summary.unreachable, color: "#d93a3d", title: `${t("dashboard.w.failed")}: ${summary.failed + summary.unreachable}` },
  ];

  const statTiles = [
    { label: t("dashboard.w.read"), value: summary.read, dot: "bg-[#3e9b3a]", tone: "bg-[var(--color-success-tint)]/70", isFailed: false },
    { label: t("dashboard.w.delivered"), value: summary.delivered, dot: "bg-[var(--color-forest)]", tone: "bg-[var(--color-field)]", isFailed: false },
    {
      label: t("dashboard.w.failed"),
      value: summary.failed,
      dot: "bg-destructive",
      tone: summary.failed > 0 ? "bg-destructive/10" : "bg-[var(--color-field)]",
      isFailed: true,
    },
  ];

  // Wide layout: hero ring + three stat tiles that fill the whole column height
  const wideLeftBlock = (
    <div
      aria-busy={busy || undefined}
      className={cn("flex h-full min-h-0 flex-col justify-between gap-2.5 overflow-hidden transition-opacity", busy && "opacity-60")}
    >
      <div className="flex min-h-0 flex-1 items-center gap-4">
        <RadialRing
          percent={reachPct}
          size={ctx.rows >= 4 ? 108 : 88}
          strokeWidth={ctx.rows >= 4 ? 10 : 9}
          color={ringColor}
          trackColor="var(--color-field)"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="truncate text-[11px] font-medium uppercase tracking-[0.05em] text-muted-foreground">
            {reachLabel}
          </p>
          <p className="truncate text-[clamp(1.2rem,3.4cqi,1.6rem)] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[var(--color-ink)]">
            {figure(reached)}
            <span className="text-muted-foreground"> / {figure(summary.total)}</span>
          </p>
          {handoffChip}
        </div>
      </div>

      <SegmentedBar height={8} segments={funnelSegments} />

      <div className="grid shrink-0 grid-cols-3 gap-2">
        {statTiles.map((tile) => (
          <div key={tile.label} className={cn(INNER_CHIP, "flex min-w-0 flex-col gap-0.5 px-2 py-2", tile.tone)}>
            <span className="flex min-w-0 items-center gap-1 whitespace-nowrap text-[10px] leading-none text-muted-foreground">
              <span className={cn("size-1.5 shrink-0 rounded-full", tile.dot)} aria-hidden />
              <span className="min-w-0 truncate">{tile.label}</span>
            </span>
            <span
              className={cn(
                "block text-base font-bold leading-tight tabular-nums",
                tile.isFailed && tile.value > 0 ? "text-destructive" : "text-[var(--color-ink)]"
              )}
            >
              {figure(tile.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  const leftMetricBlock = (
    <div
      aria-busy={busy || undefined}
      className={cn("flex min-h-0 flex-col justify-between gap-2 overflow-hidden transition-opacity", busy && "opacity-60")}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <RadialRing
            percent={reachPct}
            size={isWide ? 54 : 44}
            strokeWidth={5}
            color={ringColor}
            trackColor="var(--color-field)"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tabular-nums text-[var(--color-ink)]">
              {figure(reached)} / {figure(summary.total)} reached
            </p>
            <p className="truncate text-[11px] tabular-nums text-muted-foreground">
              {selectedDayLabel ? `${selectedDayLabel} · ` : null}
              {statusText}
            </p>
          </div>
        </div>

        {handoffChip}
      </div>

      {/* Proportional delivery funnel ribbon with dot legend */}
      <div className="space-y-1.5">
        <SegmentedBar height={7} segments={funnelSegments} />
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[#3e9b3a]" aria-hidden />
            Read <strong className="text-foreground">{figure(summary.read)}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[var(--color-forest)]" aria-hidden />
            Delivered <strong className="text-foreground">{figure(summary.delivered)}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-destructive" aria-hidden />
            Failed{" "}
            <strong className={summary.failed > 0 ? "text-destructive" : "text-foreground"}>{figure(summary.failed)}</strong>
          </span>
        </div>
      </div>
    </div>
  );

  // Header for the cadence panel: title, the picked day (click to clear), and Open logs
  const cadenceHeader = (mobile: boolean) => (
    <div className={cn("flex shrink-0 items-center justify-between gap-2", mobile ? "text-xs" : "text-[11px]")}>
      <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
        <WhatsAppMonoIcon className="size-3.5 shrink-0 text-[var(--color-forest)]" />
        {hasWeekBars
          ? t("dashboard.w.cadence7")
          : showLogsList
            ? t("dashboard.w.latestAttempts")
            : t("dashboard.w.deliveryStatus")}
      </span>
      {selectedDay ? (
        <button
          type="button"
          onClick={clearDay}
          aria-label={t("dashboard.w.clearDay")}
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full bg-card font-semibold text-foreground shadow-2xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            mobile ? "min-h-11 px-3 text-[11px]" : "px-2 py-0.5 text-[10.5px]"
          )}
        >
          {selectedDayLabel}
          <X className="size-3" aria-hidden />
        </button>
      ) : null}
    </div>
  );

  // Seven day bars. Each bar is a button: click or Enter/Space picks that day, and the left panel follows it.
  const dayBars = (mobile: boolean) => (
    <div
      role="group"
      aria-label={t("dashboard.w.selectDay")}
      className={cn("flex items-end gap-1.5", mobile ? "h-[104px] pt-1" : "mt-2 min-h-0 flex-1")}
    >
      {cadence.map((d) => {
        const selected = selectedDay === d.day;
        const dayTitle = d.day === today ? t("dashboard.w.today") : formatDayKeyLabel(d.day);
        const pct = Math.max(d.total > 0 ? 18 : 8, Math.round((d.total / maxDay) * 100));
        const labelSize = mobile ? "text-[10px]" : "text-[9.5px]";
        return (
          <button
            key={d.day}
            type="button"
            aria-pressed={selected}
            aria-label={`${dayTitle}: ${d.total}`}
            title={`${dayTitle}: ${d.total}`}
            onClick={() => selectDay(d.day)}
            className={cn(
              "flex h-full min-w-0 flex-1 cursor-pointer flex-col rounded-lg transition-[opacity,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              mobile && "min-h-11",
              selected && "bg-card shadow-2xs ring-1 ring-[var(--color-border-subtle)]",
              selectedDay && !selected && "opacity-50"
            )}
          >
            <div className="flex h-full w-full flex-col items-center justify-end gap-1">
              {d.total > 0 ? (
                <span className={cn(labelSize, "font-semibold tabular-nums text-foreground")}>{d.total}</span>
              ) : null}
              <div
                aria-hidden
                className={cn(
                  "min-h-[4px] w-full max-w-7 rounded-t-md",
                  d.total > 0 ? "bg-[var(--color-forest)]" : "bg-[var(--color-border-subtle)]"
                )}
                style={{ height: `${pct}%` }}
              />
              <span
                className={cn(
                  labelSize,
                  "tabular-nums",
                  selected ? "font-semibold text-foreground" : "text-muted-foreground"
                )}
              >
                {d.day.length >= 10 ? d.day.slice(8, 10) : d.day}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );

  // Right / bottom panel; fits as many whole rows as the height allows
  const cadencePanel = (
    <div
      className={cn(
        INNER_PANEL,
        "flex min-h-0 flex-1 flex-col justify-between overflow-hidden bg-[var(--color-field)]/75 p-2.5"
      )}
    >
      {cadenceHeader(false)}

      {hasWeekBars ? (
        dayBars(false)
      ) : showLogsList ? (
        <div ref={logsRef} className="mt-1.5 min-h-0 flex-1 overflow-hidden">
          <ul className="flex h-full flex-col gap-1.5">
            {recentLogs.map((log) => (
              <li
                key={log.id}
                className={cn(
                  INNER_CHIP,
                  "flex min-h-0 flex-1 items-center justify-between gap-2 bg-card",
                  logRoomy ? "px-3 text-[12.5px]" : "px-2.5 text-[11.5px]"
                )}
              >
                <span className="truncate font-medium text-foreground">{log.partyName || log.phone}</span>
                <span
                  className={cn(
                    "shrink-0 rounded-full font-semibold capitalize",
                    logRoomy ? "px-2.5 py-0.5 text-[10.5px]" : "px-2 py-0.5 text-[10px]",
                    log.status === "failed" || log.status === "unreachable"
                      ? "bg-destructive/12 text-destructive"
                      : "bg-[var(--color-success-tint)] text-[var(--color-success-ink)]"
                  )}
                >
                  {log.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-1 flex min-h-0 flex-1 items-center justify-between gap-2 text-[11.5px]">
          <span className="truncate font-medium text-foreground">
            {summary.failed > 0 ? t("dashboard.w.failedWindow", { count: summary.failed }) : t("dashboard.w.noSends7")}
          </span>
          <AppLink
            href="/collections/whatsapp"
            className="shrink-0 rounded-full bg-card px-2.5 py-0.5 text-[10.5px] font-semibold text-foreground shadow-2xs hover:bg-muted"
          >
            Review
          </AppLink>
        </div>
      )}
    </div>
  );

  if (ctx.isMobile) {
    const mobileLogs = data.recentLogs.slice(0, 4);
    return (
      <div className="flex flex-col gap-3">
        {/* Top summary row: ring + reach count + inbox chip */}
        <div className="flex items-center justify-between gap-3">
          <div
            aria-busy={busy || undefined}
            className={cn("flex min-w-0 items-center gap-3 transition-opacity", busy && "opacity-60")}
          >
            <RadialRing percent={reachPct} size={52} strokeWidth={5} color={ringColor} trackColor="var(--color-field)" />
            <div className="min-w-0">
              <p className="text-[10.5px] font-medium uppercase tracking-[0.04em] text-muted-foreground">{reachLabel}</p>
              <p className="text-[18px] font-semibold leading-tight tracking-[-0.02em] tabular-nums text-[var(--color-ink)]">
                {figure(reached)}
                <span className="text-muted-foreground"> / {figure(summary.total)}</span>
              </p>
            </div>
          </div>
          {handoffChip}
        </div>

        {/* Full-width funnel ribbon + 3 readable stat tiles */}
        <div aria-busy={busy || undefined} className={cn("space-y-2 transition-opacity", busy && "opacity-60")}>
          <SegmentedBar height={8} segments={funnelSegments} />
          <div className="grid grid-cols-3 gap-2">
            {statTiles.map((tile) => (
              <div key={tile.label} className={cn(INNER_CHIP, "flex min-w-0 flex-col gap-0.5 px-2.5 py-2", tile.tone)}>
                <span className="flex min-w-0 items-center gap-1.5 text-[11px] leading-tight text-muted-foreground">
                  <span className={cn("size-1.5 shrink-0 rounded-full", tile.dot)} aria-hidden />
                  <span className="truncate">{tile.label}</span>
                </span>
                <span
                  className={cn(
                    "block text-base font-bold leading-tight tabular-nums",
                    tile.isFailed && tile.value > 0 ? "text-destructive" : "text-[var(--color-ink)]"
                  )}
                >
                  {figure(tile.value)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom cadence / latest attempts panel */}
        <div className={cn(INNER_PANEL, "flex flex-col gap-2 bg-[var(--color-field)]/75 p-3")}>
          {cadenceHeader(true)}

          {hasWeekBars ? (
            dayBars(true)
          ) : mobileLogs.length > 0 ? (
            <ul className="flex flex-col gap-1.5">
              {mobileLogs.map((log) => (
                <li
                  key={log.id}
                  className={cn(INNER_CHIP, "flex min-h-[40px] items-center justify-between gap-2 bg-card px-3 py-2 text-xs")}
                >
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                    {log.partyName || log.phone}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold capitalize",
                      log.status === "failed" || log.status === "unreachable"
                        ? "bg-destructive/12 text-destructive"
                        : "bg-[var(--color-success-tint)] text-[var(--color-success-ink)]"
                    )}
                  >
                    {log.status}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-foreground">
                {summary.failed > 0 ? t("dashboard.w.failedWindow", { count: summary.failed }) : t("dashboard.w.noSends7")}
              </span>
              <AppLink
                href="/collections/whatsapp"
                className="shrink-0 rounded-full bg-card px-3 py-1 text-[11px] font-semibold text-foreground shadow-2xs"
              >
                Review
              </AppLink>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (isWide) {
    return (
      <div className="grid h-full min-h-0 grid-cols-12 items-stretch gap-3 overflow-hidden">
        <div className="col-span-5 flex min-h-0 flex-col">{wideLeftBlock}</div>
        <div className="col-span-7 flex min-h-0 flex-col">{cadencePanel}</div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
      {leftMetricBlock}
      {cadencePanel}
    </div>
  );
}
