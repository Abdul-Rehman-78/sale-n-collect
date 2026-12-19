"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { AppLink } from "@/components/loading/app-link";
import { KpiSparkline } from "@/components/ui/area-chart-kpi-card";
import { useI18n } from "@/components/language-provider";
import { formatActiveDuration } from "@/lib/activity/format";
import { pkr } from "@/lib/format";
import { formatStorageBytes } from "@/lib/storage-quota/evaluate";
import type { InsightsAttentionItem, InsightsHubState, InsightsWidgetId } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

type TileTone = "lime" | "white" | "violet" | "ink";

const TILE_TONE_CLASS: Record<TileTone, string> = {
  lime: "erp-card-tone-lime border-transparent bg-[var(--color-lime)] text-[var(--color-ink)]",
  white: "border-[var(--color-border-subtle)] bg-card text-[var(--color-ink)]",
  violet: "erp-card-tone-violet border-transparent bg-[var(--color-violet-soft)] text-[var(--color-ink)]",
  ink: "border-transparent bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]",
};

type HeroSegment = {
  label: string;
  pct: number;
  colorClass: string;
};

type HeroTile = {
  id: string;
  widgetId: InsightsWidgetId;
  tone: TileTone;
  title: string;
  value: string;
  delta?: number | null;
  footerLeft: string;
  footerRight?: string;
  sparkline?: Array<{ value: number }>;
  sparkColor?: string;
  segments?: HeroSegment[];
};

function buildDynamicHeroTiles(state: InsightsHubState): HeroTile[] {
  const tiles: HeroTile[] = [];
  const w = state.widgets;

  // Slot 1 (Lime): Gross Sales -> fallback Collected Cash -> fallback Net Purchases
  if (w["sales-fbr"]?.status === "ok") {
    const d = w["sales-fbr"].data;
    tiles.push({
      id: "hero-sales",
      widgetId: "sales-fbr",
      tone: "lime",
      title: "Gross sales",
      value: pkr(d.grossSales),
      delta: d.salesDeltaPct,
      footerLeft: `${d.invoiceCount} posted`,
      footerRight: d.prevSales > 0 ? `Prev ${pkr(d.prevSales)}` : undefined,
      sparkline: d.sparkline,
      sparkColor: "#244A1B",
    });
  } else if (w.collections?.status === "ok") {
    const d = w.collections.data;
    const rate = d.billedTotal > 0 ? Math.min(100, Math.round((d.collectedOverall / d.billedTotal) * 100)) : 0;
    tiles.push({
      id: "hero-collected",
      widgetId: "collections",
      tone: "lime",
      title: "Collected cash",
      value: pkr(d.collectedInPeriod),
      footerLeft: `${rate}% recovered`,
      footerRight: `${pkr(d.billedTotal)} billed`,
      segments: [{ label: "Recovered", pct: rate, colorClass: "bg-[var(--color-forest)]" }],
    });
  } else if (w.purchases?.status === "ok") {
    const d = w.purchases.data;
    tiles.push({
      id: "hero-purchases-primary",
      widgetId: "purchases",
      tone: "lime",
      title: "Net purchases",
      value: pkr(d.netSpend),
      delta: d.spendDeltaPct,
      footerLeft: `${d.piCount} bills`,
      footerRight: `${pkr(d.payableAmount)} payable`,
      segments: [
        {
          label: "Open POs",
          pct: d.payableAmount > 0 ? Math.min(100, Math.round((d.openPoValue / d.payableAmount) * 100)) : 20,
          colorClass: "bg-[var(--color-forest)]",
        },
      ],
    });
  }

  // Slot 2 (White): Open Receivables -> fallback Purchases -> fallback WhatsApp Reach
  if (w.collections?.status === "ok") {
    const d = w.collections.data;
    const overduePct = d.totalOutstanding > 0 ? Math.min(100, Math.round((d.overdueAmount / d.totalOutstanding) * 100)) : 0;
    const dueSoonPct = d.totalOutstanding > 0 ? Math.min(100 - overduePct, Math.round((d.dueSoonAmount / d.totalOutstanding) * 100)) : 0;
    const currentPct = Math.max(0, 100 - overduePct - dueSoonPct);
    tiles.push({
      id: "hero-collections",
      widgetId: "collections",
      tone: "white",
      title: "Open receivables",
      value: pkr(d.totalOutstanding),
      footerLeft: d.overdueCount > 0 ? `${d.overdueCount} overdue · ${Math.round(d.overdueShare)}%` : `${d.openCount} open`,
      footerRight: d.collectedInPeriod > 0 ? `${pkr(d.collectedInPeriod)} collected` : undefined,
      segments:
        d.totalOutstanding > 0
          ? [
              { label: "Overdue", pct: overduePct, colorClass: "bg-destructive" },
              { label: "Due 7d", pct: dueSoonPct, colorClass: "bg-[#D9631A]" },
              { label: "Current", pct: currentPct, colorClass: "bg-[var(--color-forest)]" },
            ]
          : undefined,
    });
  } else if (w.purchases?.status === "ok" && !tiles.some((t) => t.widgetId === "purchases")) {
    const d = w.purchases.data;
    const overdueShare = d.payableAmount > 0 ? Math.min(100, Math.round((d.overdueAmount / d.payableAmount) * 100)) : 0;
    tiles.push({
      id: "hero-purchases",
      widgetId: "purchases",
      tone: "white",
      title: "Net purchases",
      value: pkr(d.netSpend),
      delta: d.spendDeltaPct,
      footerLeft: d.overdueCount > 0 ? `${d.overdueCount} aged >30d` : `${d.piCount} bills`,
      footerRight: `${pkr(d.payableAmount)} payable`,
      segments: [
        { label: "Aged >30d", pct: overdueShare, colorClass: "bg-[#D9631A]" },
        { label: "Current", pct: Math.max(0, 100 - overdueShare), colorClass: "bg-[#5B38C8]" },
      ],
    });
  } else if (w.whatsapp?.status === "ok") {
    const d = w.whatsapp.data;
    const reached = d.stats.summary.total
      ? Math.round(((d.stats.summary.delivered + d.stats.summary.read) / d.stats.summary.total) * 100)
      : 0;
    tiles.push({
      id: "hero-wa-white",
      widgetId: "whatsapp",
      tone: "white",
      title: "WhatsApp reach",
      value: d.stats.summary.total ? `${reached}%` : "0 msgs",
      footerLeft: `${d.stats.summary.read + d.stats.summary.delivered} reached`,
      footerRight: d.stats.summary.failed > 0 ? `${d.stats.summary.failed} failed` : undefined,
      segments: [{ label: "Reached", pct: reached, colorClass: "bg-[var(--color-forest)]" }],
    });
  }

  // Slot 3 (Lavender/Violet): Bank Reconciliation -> fallback WhatsApp -> fallback Email
  if (w["bank-rec"]?.status === "ok") {
    const d = w["bank-rec"].data;
    const hasPendingReview = d.pipeline.needsReview > 0 && d.dashboard.waitingCount === 0 && d.dashboard.creditCount === 0;
    const primaryVal = hasPendingReview
      ? `${d.pipeline.needsReview} to review`
      : d.dashboard.waitingCount > 0
        ? pkr(d.dashboard.waitingAmount)
        : `${d.dashboard.matchedPercent}% matched`;

    const totalStatements = Math.max(1, d.pipeline.uploaded || d.dashboard.statementCount);
    const appliedPct = Math.round((d.pipeline.applied / totalStatements) * 100);
    const reviewPct = Math.min(100 - appliedPct, Math.round((d.pipeline.needsReview / totalStatements) * 100));

    tiles.push({
      id: "hero-bank",
      widgetId: "bank-rec",
      tone: "violet",
      title: "Bank reconciliation",
      value: primaryVal,
      footerLeft: `${d.pipeline.applied}/${totalStatements} applied`,
      footerRight: d.pipeline.reviewRows > 0 ? `${d.pipeline.reviewRows} rows` : d.coverageGapDays > 0 ? `${d.coverageGapDays}d gap` : undefined,
      segments:
        d.dashboard.creditCount > 0
          ? [{ label: "Matched", pct: d.dashboard.matchedPercent, colorClass: "bg-[#5B38C8]" }]
          : [
              { label: "Applied", pct: appliedPct, colorClass: "bg-[#5B38C8]" },
              { label: "Needs review", pct: reviewPct, colorClass: "bg-[#D9631A]" },
            ],
    });
  } else if (w.whatsapp?.status === "ok" && !tiles.some((t) => t.widgetId === "whatsapp")) {
    const d = w.whatsapp.data;
    const reached = d.stats.summary.total
      ? Math.round(((d.stats.summary.delivered + d.stats.summary.read) / d.stats.summary.total) * 100)
      : 0;
    const failPct = d.stats.summary.total ? Math.round((d.stats.summary.failed / d.stats.summary.total) * 100) : 0;
    tiles.push({
      id: "hero-wa",
      widgetId: "whatsapp",
      tone: "violet",
      title: "WhatsApp delivery",
      value: d.stats.summary.total ? `${reached}% reached` : "No sends",
      footerLeft: `${d.stats.summary.total} sent`,
      footerRight: d.stats.summary.failed > 0 ? `${d.stats.summary.failed} failed` : undefined,
      segments: [
        { label: "Reached", pct: reached, colorClass: "bg-[var(--color-forest)]" },
        { label: "Failed", pct: failPct, colorClass: "bg-destructive" },
      ],
    });
  } else if (w.email?.status === "ok") {
    const d = w.email.data;
    const sentPct = d.totals.total > 0 ? Math.round((d.totals.deliveredOrSent / d.totals.total) * 100) : 0;
    tiles.push({
      id: "hero-email",
      widgetId: "email",
      tone: "violet",
      title: "Email activity",
      value: `${d.totals.deliveredOrSent} sent`,
      footerLeft: `${d.totals.total} logged`,
      footerRight: d.totals.failed > 0 ? `${d.totals.failed} failed` : undefined,
      segments: [{ label: "Delivered", pct: sentPct, colorClass: "bg-[#5B38C8]" }],
    });
  }

  // Slot 4 (Dark Ink): FBR Fiscalization -> fallback Storage -> fallback Team Activity -> fallback Operations
  if (w["sales-fbr"]?.status === "ok") {
    const d = w["sales-fbr"].data;
    const totalElig = Math.max(1, d.eligibleCount || d.fiscalizedCount + d.pendingFbrCount + d.failedFbrCount);
    const fiscPct = Math.round((d.fiscalizedCount / totalElig) * 100);
    const pendPct = Math.round((d.pendingFbrCount / totalElig) * 100);
    const failPct = Math.round((d.failedFbrCount / totalElig) * 100);
    tiles.push({
      id: "hero-fbr",
      widgetId: "sales-fbr",
      tone: "ink",
      title: "FBR fiscalization",
      value: `${d.fiscalizedRate}%`,
      footerLeft: `${d.fiscalizedCount}/${d.eligibleCount} fiscalized`,
      footerRight: d.failedFbrCount > 0 ? `${d.failedFbrCount} failed` : d.pendingFbrCount > 0 ? `${d.pendingFbrCount} pending` : undefined,
      segments: [
        { label: "Fiscalized", pct: fiscPct, colorClass: "bg-[var(--color-lime)]" },
        { label: "Pending", pct: pendPct, colorClass: "bg-amber-400" },
        { label: "Failed", pct: failPct, colorClass: "bg-red-400" },
      ],
    });
  } else if (w.storage?.status === "ok") {
    const d = w.storage.data;
    tiles.push({
      id: "hero-storage",
      widgetId: "storage",
      tone: "ink",
      title: "Storage footprint",
      value: formatStorageBytes(d.totalBytes),
      footerLeft: `Files ${formatStorageBytes(d.fileBytes)}`,
      footerRight: `DB ${formatStorageBytes(d.dbBytes)}`,
      segments: [
        {
          label: "Used",
          pct: d.percentUsed ?? 20,
          colorClass: d.level === "critical" || d.level === "full" ? "bg-red-400" : "bg-[var(--color-lime)]",
        },
      ],
    });
  } else if (w.activity?.status === "ok") {
    const d = w.activity.data;
    const seatPct = d.seats?.effectiveLimit ? Math.round((d.seats.usedSeats / d.seats.effectiveLimit) * 100) : 50;
    tiles.push({
      id: "hero-activity",
      widgetId: "activity",
      tone: "ink",
      title: "Team active time",
      value: formatActiveDuration(d.kpis.totalActiveSeconds),
      footerLeft: `${d.kpis.activeUsersCount} active`,
      footerRight: d.seats ? `${d.seats.usedSeats} seats` : undefined,
      segments: [{ label: "Active", pct: seatPct, colorClass: "bg-[var(--color-lime)]" }],
    });
  } else if (w.operations?.status === "ok") {
    const d = w.operations.data;
    const alerts =
      d.approvals.waitingOnYou +
      d.inventory.outOfStockCount +
      d.imports.salesNeedsReview +
      d.imports.purchaseNeedsReview;
    tiles.push({
      id: "hero-ops",
      widgetId: "operations",
      tone: "ink",
      title: "Operations queue",
      value: String(alerts),
      footerLeft: `${d.approvals.waitingOnYou} approvals`,
      footerRight: `${d.imports.salesNeedsReview + d.imports.purchaseNeedsReview} imports`,
      segments: [{ label: "Pending", pct: alerts > 0 ? Math.min(100, alerts * 12) : 0, colorClass: "bg-amber-400" }],
    });
  }

  return tiles.slice(0, 4);
}

function HeroStatTile({
  tile,
  mounted,
  className,
  onClick,
}: {
  tile: HeroTile;
  mounted: boolean;
  className?: string;
  onClick: () => void;
}) {
  const onDark = tile.tone === "ink";
  const onTinted = tile.tone === "lime" || tile.tone === "violet";
  const mutedText = onDark
    ? "text-white/75"
    : onTinted
      ? "text-[var(--color-ink)]/75"
      : "text-[var(--color-ink-2)]";
  const trackBg = onDark
    ? "bg-white/15"
    : onTinted
      ? "bg-[color-mix(in_oklab,var(--color-ink)_10%,transparent)]"
      : "bg-[var(--color-field)]";

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "@container group flex h-full w-full min-w-0 flex-col justify-between gap-2.5 rounded-[var(--radius-card)] border p-4 text-start transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.99] motion-reduce:transform-none",
        TILE_TONE_CLASS[tile.tone],
        className
      )}
    >
      {/* Top headline + value */}
      <div className="min-w-0">
        <p className={cn("text-[12.5px] font-medium leading-tight", onDark ? "text-white/90" : mutedText)}>
          {tile.title}
        </p>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
          <span className="text-[22px] font-semibold leading-none tracking-[-0.03em] tabular-nums @xs:text-[25px]">
            {tile.value}
          </span>
          {tile.delta !== undefined && tile.delta !== null ? (
            <span
              className={cn(
                "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                onDark ? "bg-white/15 text-white" : "bg-[color-mix(in_oklab,var(--color-ink)_9%,transparent)] text-[var(--color-ink)]"
              )}
            >
              {tile.delta > 0 ? (
                <TrendingUp className="size-3" aria-hidden />
              ) : tile.delta < 0 ? (
                <TrendingDown className="size-3" aria-hidden />
              ) : null}
              {tile.delta > 0 ? "+" : ""}
              {tile.delta}%
            </span>
          ) : null}
        </div>
      </div>

      {/* Bottom Visualization + Single Footer Line */}
      <div className="flex flex-col gap-2">
        {tile.sparkline && tile.sparkline.length > 1 ? (
          mounted ? (
            <KpiSparkline
              data={tile.sparkline}
              color={tile.sparkColor ?? "var(--color-forest)"}
              gradientId={`hub-hero-${tile.id}`}
              height={26}
              isAnimationActive={false}
            />
          ) : (
            <div className={cn("h-[26px] w-full rounded-xl", trackBg)} />
          )
        ) : tile.segments ? (
          <div className={cn("flex h-2 w-full gap-[2px] overflow-hidden rounded-full", trackBg)}>
            {tile.segments
              .filter((s) => s.pct > 0)
              .map((seg) => (
                <div
                  key={seg.label}
                  className={cn("h-full min-w-1.5 rounded-full", seg.colorClass)}
                  style={{ width: `${seg.pct}%` }}
                  title={`${seg.label}: ${seg.pct}%`}
                />
              ))}
          </div>
        ) : null}

        <div className={cn("flex items-center justify-between gap-2 text-[11px] leading-none tabular-nums", mutedText)}>
          <span className="truncate">{tile.footerLeft}</span>
          {tile.footerRight ? <span className="shrink-0 font-medium">{tile.footerRight}</span> : null}
        </div>
      </div>
    </button>
  );
}

export function ExecutivePulseHero({
  state,
  attentionItems,
  onJumpToWidget,
}: {
  state: InsightsHubState;
  attentionItems: InsightsAttentionItem[];
  onJumpToWidget: (widgetId: InsightsWidgetId) => void;
}) {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const heroTiles = buildDynamicHeroTiles(state);
  const topAlerts = attentionItems.slice(0, 4);

  if (topAlerts.length === 0) {
    const healthyCols =
      heroTiles.length <= 1
        ? "grid-cols-1"
        : heroTiles.length === 2
          ? "grid-cols-1 sm:grid-cols-2"
          : heroTiles.length === 3
            ? "grid-cols-1 sm:grid-cols-3"
            : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4";

    return (
      <section aria-label={t("insightsHub.heroTitle")} className="flex flex-col gap-3">
        <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card px-5 py-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-success-tint)] text-[#244A1B] dark:text-emerald-300">
            <CheckCircle2 className="size-4" aria-hidden />
          </span>
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="font-heading text-base font-semibold tracking-[-0.02em] text-[var(--color-ink)] md:text-lg">
              {t("insightsHub.heroTitle")}
            </h1>
            <span className="text-xs text-muted-foreground">· {t("insightsHub.heroHealthy")}</span>
          </div>
        </div>

        {heroTiles.length > 0 ? (
          <div className={cn("grid gap-3", healthyCols)}>
            {heroTiles.map((tile) => (
              <HeroStatTile
                key={tile.id}
                tile={tile}
                mounted={mounted}
                onClick={() => onJumpToWidget(tile.widgetId)}
              />
            ))}
          </div>
        ) : null}
      </section>
    );
  }

  const alertTilesGridClass =
    heroTiles.length <= 1
      ? "grid-cols-1"
      : heroTiles.length === 2
        ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-1"
        : "grid-cols-1 sm:grid-cols-2";

  return (
    <section
      aria-label={t("insightsHub.heroTitle")}
      className="grid grid-cols-1 gap-3.5 xl:grid-cols-12 xl:items-stretch"
    >
      {/* Left: Compact Company Overview + 1-line Attention Alerts */}
      <div className="flex flex-col justify-start gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 xl:col-span-5">
        <h1 className="font-heading text-lg font-semibold tracking-[-0.02em] text-[var(--color-ink)]">
          {t("insightsHub.heroTitle")}
        </h1>

        <ul className="flex flex-col gap-1.5">
          {topAlerts.map((item) => (
            <li
              key={item.id}
              className={cn(
                "flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 transition-colors",
                item.severity === "danger"
                  ? "border-destructive/25 bg-destructive/[0.06]"
                  : "border-amber-500/25 bg-amber-500/[0.07]"
              )}
            >
              <button
                type="button"
                onClick={() => onJumpToWidget(item.widgetId)}
                className="flex min-w-0 flex-1 items-center gap-2 text-start"
              >
                <AlertTriangle
                  className={cn(
                    "size-4 shrink-0",
                    item.severity === "danger" ? "text-destructive" : "text-[var(--color-warning-ink)]"
                  )}
                  aria-hidden
                />
                <span className="truncate text-[13px] font-semibold leading-tight text-foreground">
                  {item.title}
                </span>
              </button>
              <AppLink
                href={item.href}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-card px-2.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-[var(--color-field)]"
              >
                <span>{item.ctaLabel}</span>
                <ArrowUpRight className="size-3" aria-hidden />
              </AppLink>
            </li>
          ))}
        </ul>
      </div>

      {/* Right: Compact 4 Hero Stat Cards */}
      <div className={cn("grid gap-3 xl:col-span-7", alertTilesGridClass)}>
        {heroTiles.map((tile, index) => (
          <HeroStatTile
            key={tile.id}
            tile={tile}
            mounted={mounted}
            className={heroTiles.length === 3 && index === 0 ? "sm:col-span-2" : undefined}
            onClick={() => onJumpToWidget(tile.widgetId)}
          />
        ))}
      </div>
    </section>
  );
}
