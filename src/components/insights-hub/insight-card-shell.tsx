"use client";

import type { ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowUpRight,
  EyeOff,
  GripVertical,
  Loader2,
  Maximize2,
  Pin,
  PinOff,
  RefreshCw,
} from "lucide-react";
import { AppLink } from "@/components/loading/app-link";
import { HighlightedText } from "@/components/ui/command-palette/highlighted-text";
import { useI18n } from "@/components/language-provider";
import { INSIGHTS_WIDGET_REGISTRY, type WidgetSignal } from "@/lib/insights-hub/registry";
import type { InsightsDomainId, InsightsWidgetId, InsightsWidgetSize } from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";

const DOMAIN_DOT: Record<InsightsDomainId, string> = {
  finance: "bg-[var(--color-forest)] dark:bg-[var(--color-lime)]",
  cashflow: "bg-[#5B38C8] dark:bg-[#9B83F0]",
  comms: "bg-[#258246] dark:bg-emerald-400",
  workspace: "bg-[#17201B] dark:bg-white/80",
  operations: "bg-[#D9631A]",
};

const BADGE_STYLE: Record<NonNullable<WidgetSignal["badgeTone"]>, string> = {
  neutral: "bg-[var(--color-field)] text-muted-foreground",
  good: "bg-[var(--color-success-tint)] text-[#244A1B] dark:bg-emerald-950/70 dark:text-emerald-300",
  warn: "bg-[var(--color-warning-tint)] text-[var(--color-warning-ink)] dark:bg-amber-950/70 dark:text-amber-300",
  danger: "bg-destructive/12 text-destructive",
};

const NEXT_SIZE: Record<InsightsWidgetSize, InsightsWidgetSize> = {
  compact: "standard",
  standard: "wide",
  wide: "compact",
};

const SPAN_CLASS: Record<InsightsWidgetSize, string> = {
  compact: "md:col-span-6 xl:col-span-4",
  standard: "md:col-span-6 xl:col-span-6",
  wide: "md:col-span-12 xl:col-span-12",
};

export function InsightCardShell({
  widgetId,
  size,
  signal,
  pinned,
  editingLayout,
  refreshing,
  loading = false,
  highlighted,
  searchQuery,
  matchedItems,
  useGridSpan = true,
  onRefreshWidget,
  onInspectWidget,
  onCycleSize,
  onTogglePin,
  onHideWidget,
  children,
}: {
  widgetId: InsightsWidgetId;
  size: InsightsWidgetSize;
  signal: WidgetSignal | undefined;
  pinned: boolean;
  editingLayout: boolean;
  refreshing: boolean;
  loading?: boolean;
  highlighted: boolean;
  searchQuery: string;
  matchedItems?: string[];
  useGridSpan?: boolean;
  onRefreshWidget: (id: InsightsWidgetId) => void;
  onInspectWidget: (id: InsightsWidgetId) => void;
  onCycleSize: (id: InsightsWidgetId, nextSize: InsightsWidgetSize) => void;
  onTogglePin: (id: InsightsWidgetId) => void;
  onHideWidget: (id: InsightsWidgetId) => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const meta = INSIGHTS_WIDGET_REGISTRY[widgetId];

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: widgetId, disabled: !editingLayout });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <article
      ref={setNodeRef}
      id={`insight-widget-${widgetId}`}
      data-widget-id={widgetId}
      style={style}
      className={cn(
        "@container flex w-full min-w-0 flex-col gap-3.5 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5 transition-[box-shadow,border-color] duration-200",
        useGridSpan && SPAN_CLASS[size],
        isDragging && "z-20 opacity-90 shadow-xl ring-2 ring-[var(--color-forest)]",
        highlighted && "border-[var(--color-forest)] ring-2 ring-[var(--color-forest)]/40"
      )}
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {editingLayout ? (
              <button
                type="button"
                aria-label={`Drag ${meta.title}`}
                {...attributes}
                {...listeners}
                className="flex size-8 shrink-0 cursor-grab items-center justify-center rounded-xl bg-[var(--color-field)] text-muted-foreground hover:text-foreground active:cursor-grabbing"
              >
                <GripVertical className="size-4" aria-hidden />
              </button>
            ) : (
              <span className={cn("size-2.5 shrink-0 rounded-full", DOMAIN_DOT[meta.domain])} aria-hidden />
            )}
            <h2 className="min-w-0 truncate text-[16px] font-semibold tracking-tight text-[var(--color-ink)]">
              <HighlightedText text={meta.title} query={searchQuery} />
            </h2>
            {loading ? (
              <span aria-hidden className="erp-ld-bone h-5 w-16 shrink-0 rounded-full!" />
            ) : signal?.badgeLabel ? (
              <span
                className={cn(
                  "inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums",
                  BADGE_STYLE[signal.badgeTone ?? "neutral"]
                )}
              >
                {signal.badgeLabel}
              </span>
            ) : null}
            {pinned && !editingLayout ? (
              <Pin className="size-3.5 shrink-0 text-[var(--color-forest)] dark:text-[var(--color-lime)]" aria-hidden />
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {editingLayout ? (
            <>
              <button
                type="button"
                onClick={() => onCycleSize(widgetId, NEXT_SIZE[size])}
                className="inline-flex h-8 items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-field)] px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted"
                title="Change card width"
              >
                {t(`insightsHub.size.${size}` as Parameters<typeof t>[0])}
              </button>
              <button
                type="button"
                onClick={() => onTogglePin(widgetId)}
                aria-label={pinned ? t("insightsHub.unpin") : t("insightsHub.pinToBoard")}
                title={pinned ? t("insightsHub.unpin") : t("insightsHub.pinToBoard")}
                className={cn(
                  "flex size-8 items-center justify-center rounded-full border border-[var(--color-border-subtle)] transition-colors",
                  pinned
                    ? "bg-[var(--color-forest)] text-white"
                    : "bg-card text-muted-foreground hover:bg-[var(--color-field)] hover:text-foreground"
                )}
              >
                {pinned ? <PinOff className="size-3.5" aria-hidden /> : <Pin className="size-3.5" aria-hidden />}
              </button>
              <button
                type="button"
                onClick={() => onHideWidget(widgetId)}
                aria-label={t("insightsHub.hideCard")}
                title={t("insightsHub.hideCard")}
                className="flex size-8 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <EyeOff className="size-3.5" aria-hidden />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onRefreshWidget(widgetId)}
                disabled={refreshing}
                aria-label={`${t("insightsHub.refresh")} ${meta.title}`}
                title={t("insightsHub.refresh")}
                className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--color-field)] hover:text-foreground disabled:opacity-50"
              >
                {refreshing ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <RefreshCw className="size-3.5" aria-hidden />
                )}
              </button>
              <button
                type="button"
                onClick={() => onInspectWidget(widgetId)}
                aria-label={`${t("insightsHub.inspect")} ${meta.title}`}
                title={t("insightsHub.inspect")}
                className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--color-field)] hover:text-foreground"
              >
                <Maximize2 className="size-3.5" aria-hidden />
              </button>
              <AppLink
                href={meta.sourceHref}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-field)] px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <span className="max-sm:hidden">{t("insightsHub.openModule")}</span>
                <ArrowUpRight className="size-3.5" aria-hidden />
              </AppLink>
            </>
          )}
        </div>
      </header>

      {/* Matched inner-record hints during search */}
      {searchQuery.trim() && matchedItems && matchedItems.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-[var(--color-field)] px-3 py-2 text-xs">
          <span className="font-medium text-muted-foreground">Matches:</span>
          {matchedItems.map((hit) => (
            <span
              key={hit}
              className="rounded-full bg-card px-2 py-0.5 font-medium text-foreground shadow-2xs"
            >
              <HighlightedText text={hit} query={searchQuery} />
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-col gap-3.5">{children}</div>
    </article>
  );
}
