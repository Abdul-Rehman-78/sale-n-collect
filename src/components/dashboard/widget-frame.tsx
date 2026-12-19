"use client";

import { Component, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, Minus, RotateCcw } from "lucide-react";
import { AppLink } from "@/components/loading/app-link";
import { useI18n } from "@/components/language-provider";
import type { DashboardGridItem, DashboardWidgetTone } from "@/lib/dashboard/types";
import { DASHBOARD_WIDGET_REGISTRY } from "@/lib/dashboard/widget-registry";
import { cn } from "@/lib/utils";

function WidgetErrorText() {
  const { t } = useI18n();
  return <p className="font-medium text-destructive">{t("dashboard.w.displayError")}</p>;
}

class WidgetErrorBoundary extends Component<
  { children: ReactNode; onRetry?: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full flex-col items-start justify-center gap-2 rounded-2xl bg-destructive/[0.06] p-3 text-xs">
          <WidgetErrorText />
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRetry?.();
            }}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-card px-3 font-semibold text-foreground shadow-2xs transition-transform active:scale-[0.96]"
          >
            <RotateCcw className="size-3" aria-hidden />
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const SURFACE_TONES: Record<DashboardWidgetTone, string> = {
  white: "bg-card text-[var(--color-ink)]",
  lime: "erp-card-tone-lime bg-[var(--color-lime)] text-[var(--color-ink)]",
  violet: "erp-card-tone-violet bg-[var(--color-violet-soft)] text-[var(--color-ink)]",
  ink: "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]",
  forest: "bg-[var(--color-forest)] text-[var(--color-on-forest)]",
};

export type WidgetFrameProps = {
  item: DashboardGridItem;
  toneOverride?: DashboardWidgetTone;
  titleOverride?: string;
  editing: boolean;
  isDragging?: boolean;
  isResizing?: boolean;
  isHighlighted?: boolean;
  liveResizeDims?: { w: number; h: number } | null;
  mobileMode?: boolean;
  mobileCompact?: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onStartDrag?: (e: ReactPointerEvent<HTMLElement>, item: DashboardGridItem) => void;
  onStartResize?: (e: ReactPointerEvent<HTMLButtonElement>, item: DashboardGridItem) => void;
  onQuickResize?: (id: string, w: number, h: number) => void;
  onRemove?: (id: string) => void;
  onMobileMove?: (id: string, direction: "up" | "down") => void;
  onKeyboardMove?: (id: string, dx: number, dy: number) => void;
  onKeyboardResize?: (id: string, dw: number, dh: number) => void;
  onRetry?: () => void;
  children: ReactNode;
};

export function WidgetFrame({
  item,
  toneOverride,
  titleOverride,
  editing,
  isDragging = false,
  isResizing = false,
  isHighlighted = false,
  liveResizeDims = null,
  mobileMode = false,
  mobileCompact = false,
  canMoveUp = false,
  canMoveDown = false,
  onStartDrag,
  onStartResize,
  onQuickResize,
  onRemove,
  onMobileMove,
  onKeyboardMove,
  onKeyboardResize,
  onRetry,
  children,
}: WidgetFrameProps) {
  const { t, dir } = useI18n();
  const meta = DASHBOARD_WIDGET_REGISTRY[item.widgetId];
  const tone = toneOverride ?? meta.tone;
  const darkSurface = tone === "ink" || tone === "forest";
  const tintedSurface = tone === "lime" || tone === "violet";
  const title =
    titleOverride ??
    t(meta.titleKey as Parameters<typeof t>[0]) ??
    meta.defaultTitle;

  const activeW = liveResizeDims?.w ?? item.w;
  const activeH = liveResizeDims?.h ?? item.h;

  function handleKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    if (!editing) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      onRemove?.(item.id);
      return;
    }
    const rtlMul = dir === "rtl" ? -1 : 1;
    if (e.shiftKey) {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        onKeyboardResize?.(item.id, 1 * rtlMul, 0);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onKeyboardResize?.(item.id, -1 * rtlMul, 0);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        onKeyboardResize?.(item.id, 0, 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        onKeyboardResize?.(item.id, 0, -1);
      }
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onKeyboardMove?.(item.id, 1 * rtlMul, 0);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onKeyboardMove?.(item.id, -1 * rtlMul, 0);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      onKeyboardMove?.(item.id, 0, 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      onKeyboardMove?.(item.id, 0, -1);
    }
  }

  return (
    <article
      id={`dash-widget-${item.id}`}
      data-widget-id={item.widgetId}
      data-editing={editing ? "true" : "false"}
      data-dragging={isDragging ? "true" : "false"}
      data-resizing={isResizing ? "true" : "false"}
      data-highlighted={isHighlighted ? "true" : "false"}
      data-interactive={!editing ? "true" : "false"}
      data-mobile={mobileMode ? "true" : undefined}
      data-mobile-compact={mobileMode && mobileCompact ? "true" : undefined}
      tabIndex={editing ? 0 : undefined}
      onKeyDown={handleKeyDown}
      onPointerDown={(e) => {
        if (!editing || mobileMode) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest("button, a, [data-no-drag='true']")) return;
        onStartDrag?.(e, item);
      }}
      aria-label={title}
      className={cn(
        "dash-widget-card group relative flex w-full min-h-0 min-w-0 flex-col overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-forest)]",
        mobileMode ? (mobileCompact ? "h-full p-3.5" : "p-4") : "h-full p-4",
        SURFACE_TONES[tone]
      )}
    >
      {/* Header row — remove badge sits inline on the leading edge in Customize mode so it never overlaps titles */}
      <header
        className={cn(
          "flex min-h-6 shrink-0 items-center justify-between gap-2",
          mobileMode && mobileCompact ? "mb-2" : "mb-2.5"
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {editing ? (
            <button
              type="button"
              data-no-drag="true"
              onClick={() => onRemove?.(item.id)}
              aria-label={`${t("dashboard.edit.removeWidget")} ${title}`}
              title={t("dashboard.edit.removeWidget")}
              className={cn(
                "dash-hit-40 flex size-5.5 shrink-0 items-center justify-center rounded-full shadow-2xs transition-[background-color,transform] active:scale-[0.96]",
                darkSurface
                  ? "bg-white/20 text-white hover:bg-destructive hover:text-white"
                  : "bg-[var(--color-ink-solid)]/85 text-white hover:bg-destructive"
              )}
            >
              <Minus className="size-3 stroke-[2.6]" aria-hidden />
            </button>
          ) : null}

          <h2
            title={title}
            className={cn(
              "min-w-0 font-semibold tracking-[-0.01em]",
              mobileMode && mobileCompact
                ? "line-clamp-2 text-[12.5px] leading-snug text-balance"
                : "truncate whitespace-nowrap text-[13.5px]",
              darkSurface
                ? "text-white/92"
                : tintedSurface
                  ? "text-[var(--color-ink)]"
                  : "text-[var(--color-ink-2)]"
            )}
          >
            {title}
          </h2>
        </div>

        {editing ? (
          <div className="flex shrink-0 items-center gap-1" data-no-drag="true">
            {mobileMode ? (
              <>
                <button
                  type="button"
                  disabled={!canMoveUp}
                  onClick={() => onMobileMove?.(item.id, "up")}
                  aria-label={t("dashboard.w.moveUp")}
                  className={cn(
                    "flex size-9 items-center justify-center rounded-xl border text-xs transition-transform active:scale-[0.96] disabled:opacity-35",
                    darkSurface
                      ? "border-white/20 bg-white/10 text-white"
                      : "border-[var(--color-border-subtle)] bg-card text-foreground"
                  )}
                >
                  <ArrowUp className="size-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  onClick={() => onMobileMove?.(item.id, "down")}
                  aria-label={t("dashboard.w.moveDown")}
                  className={cn(
                    "flex size-9 items-center justify-center rounded-xl border text-xs transition-transform active:scale-[0.96] disabled:opacity-35",
                    darkSurface
                      ? "border-white/20 bg-white/10 text-white"
                      : "border-[var(--color-border-subtle)] bg-card text-foreground"
                  )}
                >
                  <ArrowDown className="size-3.5" aria-hidden />
                </button>
              </>
            ) : (
              <div
                className={cn(
                  "inline-flex items-center rounded-full p-0.5 text-[10px] font-semibold",
                  darkSurface
                    ? "bg-white/14 text-white/80"
                    : "bg-[color-mix(in_oklab,var(--color-ink)_7%,transparent)] text-[var(--color-ink-2)]"
                )}
              >
                {meta.sizePresets.map((preset) => {
                  const selected = activeW === preset.w && activeH === preset.h;
                  return (
                    <button
                      key={preset.code}
                      type="button"
                      onClick={() => onQuickResize?.(item.id, preset.w, preset.h)}
                      title={`${preset.label} (${preset.w}×${preset.h})`}
                      className={cn(
                        "flex h-5 min-w-5 items-center justify-center rounded-full px-1 transition-[background-color,color,transform] active:scale-[0.96]",
                        selected
                          ? darkSurface
                            ? "bg-white text-[var(--color-ink-solid)]"
                            : "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                          : darkSurface
                            ? "hover:text-white"
                            : "hover:text-[var(--color-ink)]"
                      )}
                    >
                      {preset.code}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <AppLink
            href={meta.sourceHref}
            aria-label={t("dashboard.w.openWidget", { title: title })}
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-full opacity-70 transition-[opacity,background-color,transform] group-hover:opacity-100 active:scale-[0.96]",
              mobileMode && "dash-hit-40",
              darkSurface
                ? "text-white/80 hover:bg-white/15 hover:text-white"
                : tintedSurface
                  ? "text-[var(--color-ink)]/75 hover:bg-black/8 hover:text-[var(--color-ink)]"
                  : "text-[var(--color-ink-3)] hover:bg-[var(--color-field)] hover:text-[var(--color-ink)]"
            )}
          >
            <ArrowUpRight className="size-3.5" aria-hidden />
          </AppLink>
        )}
      </header>

      {/* Body content — pointer-events disabled during edit drag so clicks don't navigate */}
      <div className={cn("relative flex min-h-0 min-w-0 flex-1 flex-col", editing && "pointer-events-none")}>
        <WidgetErrorBoundary onRetry={onRetry}>{children}</WidgetErrorBoundary>
      </div>

      {/* Live dimension pill during corner drag resize */}
      {isResizing && liveResizeDims ? (
        <div
          aria-live="polite"
          className="pointer-events-none absolute end-9 bottom-3 z-30 rounded-full bg-[var(--color-ink-solid)] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-[var(--color-on-ink)] shadow-md"
        >
          {liveResizeDims.w} × {liveResizeDims.h}
        </div>
      ) : null}

      {/* Corner resize grip */}
      {editing && !mobileMode ? (
        <button
          type="button"
          data-no-drag="true"
          onPointerDown={(e) => onStartResize?.(e, item)}
          aria-label={t("dashboard.w.resizeWidget", { title: title })}
          title={t("dashboard.w.dragCorner")}
          className="dash-resize-handle group/grip"
        >
          <svg
            viewBox="0 0 18 18"
            className={cn(
              "size-4 transition-opacity",
              dir === "rtl" && "-scale-x-100",
              darkSurface
                ? "text-white/55 group-hover/grip:text-white"
                : "text-[var(--color-ink)]/35 group-hover/grip:text-[var(--color-forest)]"
            )}
            fill="none"
            aria-hidden
          >
            <path
              d="M15 5.5C15 10.7467 10.7467 15 5.5 15"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </button>
      ) : null}
    </article>
  );
}
