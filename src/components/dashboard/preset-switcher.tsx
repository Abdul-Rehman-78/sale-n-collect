"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { GeminiMark } from "@/components/ui/gemini-mark";
import { useI18n } from "@/components/language-provider";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import {
  buildPresetLayout,
  listAvailableDashboardPresets,
  type DashboardPresetMeta,
} from "@/lib/dashboard/presets";
import type { DashboardPresetId } from "@/lib/dashboard/types";
import { DASHBOARD_WIDGET_REGISTRY } from "@/lib/dashboard/widget-registry";
import { cn } from "@/lib/utils";

const MINI_SURFACE: Record<string, string> = {
  lime: "bg-[var(--color-lime)]",
  violet: "bg-[var(--color-violet-soft)]",
  ink: "bg-[var(--color-ink-solid)]",
  forest: "bg-[var(--color-forest)]",
  white:
    "bg-white shadow-[0_0.5px_1.5px_rgba(19,19,19,0.09)] dark:bg-[#242428] dark:ring-1 dark:ring-white/8",
};

const MINI_BAR_HEIGHTS = [38, 62, 48, 86, 68] as const;

function PresetMiniCanvas({
  preset,
  capabilities,
}: {
  preset: DashboardPresetMeta;
  capabilities: InsightsHubCapabilities;
}) {
  const previewItems = useMemo(() => {
    const layout = buildPresetLayout(preset.id, capabilities);
    // Keep the top 3 visual bands (y < 9) so every thumbnail looks balanced and proportional
    const visible = layout.items.filter((item) => item.y < 9);
    const items = visible.length > 0 ? visible : layout.items.slice(0, 6);
    const totalRows = Math.max(6, ...items.map((item) => item.y + item.h));
    return { items, totalRows };
  }, [preset.id, capabilities]);

  return (
    <div
      aria-hidden
      style={{
        gridTemplateRows: `repeat(${previewItems.totalRows}, minmax(0, 1fr))`,
      }}
      className="grid aspect-[16/10] w-full grid-cols-12 gap-[3px] overflow-hidden rounded-[9px] bg-[var(--color-canvas)] p-1.5 ring-1 ring-inset ring-black/[0.05] dark:ring-white/[0.07]"
    >
      {previewItems.items.map((slot) => {
        const meta = DASHBOARD_WIDGET_REGISTRY[slot.widgetId];
        const tone = meta?.tone ?? "white";
        const kind = meta?.skeletonKind ?? "kpi-spark";
        const dark = tone === "ink" || tone === "forest";
        const isChart = kind === "bar-chart" && slot.h >= 3;
        const isList = (kind === "ranked-list" || kind === "ageing-bars") && slot.h >= 3;
        const isSteps = (kind === "pipeline-steps" || kind === "queue-card") && slot.h >= 3;

        const barAccent =
          meta?.module === "purchases"
            ? "bg-[var(--color-violet-deep)]/75"
            : "bg-[var(--color-forest)]/80";

        return (
          <div
            key={slot.id}
            style={{
              gridColumn: `${slot.x + 1} / span ${slot.w}`,
              gridRow: `${slot.y + 1} / span ${slot.h}`,
            }}
            className={cn(
              "flex flex-col justify-between overflow-hidden rounded-[4px] p-[3px]",
              MINI_SURFACE[tone]
            )}
          >
            {isChart ? (
              <>
                <span className="h-[2px] w-1/3 rounded-full bg-black/15 dark:bg-white/20" />
                <div className="flex flex-1 items-end gap-[2px] pt-[3px]">
                  {MINI_BAR_HEIGHTS.map((pct, i) => (
                    <span
                      key={i}
                      style={{ height: `${pct}%` }}
                      className={cn(
                        "flex-1 rounded-t-[1.5px]",
                        i === 3 ? barAccent : "bg-black/10 dark:bg-white/14"
                      )}
                    />
                  ))}
                </div>
              </>
            ) : isList ? (
              <div className="flex h-full flex-col justify-center gap-[2.5px]">
                {[76, 58, 42].map((w, i) => (
                  <div key={i} className="flex items-center gap-[2px]">
                    <span className="size-[3px] shrink-0 rounded-full bg-black/15 dark:bg-white/20" />
                    <span
                      style={{ width: `${w}%` }}
                      className={cn(
                        "h-[2px] rounded-full",
                        i === 0 ? barAccent : "bg-black/12 dark:bg-white/15"
                      )}
                    />
                  </div>
                ))}
              </div>
            ) : isSteps ? (
              <div className="grid h-full grid-cols-3 gap-[2px]">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className={cn(
                      "rounded-[2px]",
                      i === 2
                        ? "bg-[var(--color-forest)]/22"
                        : "bg-black/[0.06] dark:bg-white/[0.09]"
                    )}
                  />
                ))}
              </div>
            ) : (
              <div className="flex h-full flex-col justify-between">
                <span
                  className={cn(
                    "h-[2px] w-2/5 rounded-full",
                    dark ? "bg-white/30" : "bg-black/15 dark:bg-white/20"
                  )}
                />
                <span
                  className={cn(
                    "h-[3px] w-3/5 rounded-full",
                    dark ? "bg-white/75" : "bg-black/35 dark:bg-white/45"
                  )}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function PresetSwitcher({
  activePresetId,
  customized,
  capabilities,
  compact = false,
  align = "end",
  onSelectPreset,
}: {
  activePresetId: DashboardPresetId | null;
  customized: boolean;
  capabilities: InsightsHubCapabilities;
  compact?: boolean;
  align?: "start" | "end";
  onSelectPreset: (presetId: DashboardPresetId) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [shiftX, setShiftX] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const presets = listAvailableDashboardPresets(capabilities);
  const activeMeta = presets.find((p) => p.id === activePresetId) ?? presets[0];

  useLayoutEffect(() => {
    if (!open) {
      setShiftX(0);
      return;
    }
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 12;
    if (rect.right > window.innerWidth - margin) {
      setShiftX(window.innerWidth - margin - rect.right);
    } else if (rect.left < margin) {
      setShiftX(margin - rect.left);
    } else {
      setShiftX(0);
    }
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (presets.length === 0) return null;

  const activeLabel = activeMeta
    ? t(activeMeta.titleKey as Parameters<typeof t>[0]) || activeMeta.defaultTitle
    : t("dashboard.presets.title");

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border border-[#E1E1F0] bg-card bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.14),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.10),transparent_60%)] text-xs font-semibold text-foreground shadow-xs transition-[border-color,filter,transform] hover:border-[#CFCFE8] hover:brightness-[0.98] active:scale-[0.96] dark:border-border/80 dark:bg-[radial-gradient(90%_70%_at_0%_0%,rgba(80,125,245,0.18),transparent_60%),radial-gradient(70%_60%_at_100%_0%,rgba(235,110,140,0.12),transparent_60%)] dark:hover:brightness-110",
          compact ? "h-9 px-3" : "h-9 px-3.5"
        )}
      >
        <GeminiMark className="size-4 shrink-0" />
        <span className="max-w-[9.5rem] truncate">{activeLabel}</span>
        {customized ? (
          <span
            className="size-1.5 shrink-0 rounded-full bg-[var(--color-forest)] dark:bg-[var(--color-lime)]"
            title={t("dashboard.presets.customized")}
          />
        ) : null}
        <ChevronDown
          className={cn("size-3.5 text-muted-foreground transition-transform duration-150", open && "rotate-180")}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          ref={menuRef}
          role="menu"
          style={shiftX ? { transform: `translateX(${shiftX}px)` } : undefined}
          className={cn(
            "absolute top-full z-50 mt-2 w-[376px] max-w-[calc(100vw-1.5rem)] rounded-[22px] border border-[var(--color-border-subtle)] bg-popover p-2.5 shadow-[0_18px_48px_-12px_rgba(19,19,19,0.18),0_2px_8px_rgba(19,19,19,0.06)]",
            align === "start" ? "start-0" : "end-0"
          )}
        >
          {/* Single-line header */}
          <div className="flex items-center justify-between gap-2 px-1.5 pb-2 pt-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              {t("dashboard.presets.menuTitle")}
            </span>
            {customized ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-selection-tint)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-forest)] dark:text-[var(--color-lime)]">
                <span className="size-1.5 rounded-full bg-current" aria-hidden />
                {t("dashboard.presets.customized")}
              </span>
            ) : (
              <span className="text-[10.5px] font-medium tabular-nums text-muted-foreground">
                {presets.length}
              </span>
            )}
          </div>

          {/* 2×2 mini layout thumbnail grid */}
          <div className={cn("grid gap-2", presets.length === 1 ? "grid-cols-1" : "grid-cols-2")}>
            {presets.map((preset) => {
              const isSelected = activePresetId === preset.id && !customized;
              const title = t(preset.titleKey as Parameters<typeof t>[0]) || preset.defaultTitle;
              const desc =
                t(preset.descriptionKey as Parameters<typeof t>[0]) || preset.defaultDescription;
              const widgetCount = buildPresetLayout(preset.id, capabilities).items.length;

              return (
                <button
                  key={preset.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  title={desc}
                  onClick={() => {
                    setOpen(false);
                    onSelectPreset(preset.id);
                  }}
                  className={cn(
                    "group flex flex-col rounded-[14px] border p-1.5 text-start transition-[background-color,border-color,box-shadow,transform] active:scale-[0.98]",
                    isSelected
                      ? "border-[var(--color-forest)]/45 bg-[var(--color-selection-tint)]/75 ring-1 ring-[var(--color-forest)]/20 dark:border-[var(--color-lime)]/45 dark:ring-[var(--color-lime)]/20"
                      : "border-[var(--color-border-subtle)]/80 bg-[var(--color-field)]/45 hover:border-[var(--color-ink)]/18 hover:bg-[var(--color-field)]/90"
                  )}
                >
                  <PresetMiniCanvas preset={preset} capabilities={capabilities} />

                  <div className="flex items-center justify-between gap-1.5 px-1 pb-0.5 pt-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold leading-tight tracking-[-0.01em] text-foreground">
                        {title}
                      </p>
                      <p className="mt-0.5 truncate text-[10.5px] leading-tight tabular-nums text-muted-foreground">
                        {widgetCount} widgets
                      </p>
                    </div>
                    {isSelected ? (
                      <span
                        aria-hidden
                        className="flex size-4 shrink-0 items-center justify-center rounded-full bg-[var(--color-forest)] text-white dark:bg-[var(--color-lime)] dark:text-[var(--color-ink-solid)]"
                      >
                        <Check className="size-2.5 stroke-[3]" />
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
