"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Plus, Search, X } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import {
  DASHBOARD_MODULE_GROUPS,
  type DashboardModuleGroup,
  type DashboardWidgetId,
} from "@/lib/dashboard/types";
import {
  listPermittedDashboardWidgets,
  type DashboardWidgetMeta,
} from "@/lib/dashboard/widget-registry";
import { cn } from "@/lib/utils";

function WidgetSchematicPreview({ meta }: { meta: DashboardWidgetMeta }) {
  const dark = meta.tone === "ink" || meta.tone === "forest";
  const surface =
    meta.tone === "lime"
      ? "bg-[var(--color-lime)]"
      : meta.tone === "violet"
        ? "bg-[var(--color-violet-soft)]"
        : meta.tone === "ink"
          ? "bg-[var(--color-ink-solid)]"
          : meta.tone === "forest"
            ? "bg-[var(--color-forest)]"
            : "bg-card border border-[var(--color-border-subtle)]";

  const bar = dark ? "bg-white/25" : "bg-[var(--color-ink)]/15";
  const accent =
    meta.tone === "forest" || meta.tone === "ink"
      ? "bg-[var(--color-lime)]"
      : meta.tone === "violet"
        ? "bg-[var(--color-violet-deep)]"
        : "bg-[var(--color-forest)]";

  return (
    <div
      aria-hidden
      className={cn(
        "flex h-12 w-14 shrink-0 flex-col justify-between rounded-xl p-1.5 sm:h-16 sm:w-24 sm:rounded-2xl sm:p-2.5",
        surface
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <span className={cn("h-1.5 w-10 rounded-full", bar)} />
        <span className={cn("size-2.5 rounded-full", accent)} />
      </div>

      {meta.skeletonKind === "bar-chart" ? (
        <div className="flex h-7 items-end gap-1">
          {[35, 65, 50, 90, 70, 55].map((pct, i) => (
            <span
              key={i}
              style={{ height: `${pct}%` }}
              className={cn("flex-1 rounded-t-[2px]", i === 3 ? accent : bar)}
            />
          ))}
        </div>
      ) : meta.skeletonKind === "ranked-list" ? (
        <div className="flex flex-col gap-1">
          {[78, 56, 40].map((w, i) => (
            <div key={i} className="flex items-center gap-1">
              <span className={cn("size-2 rounded-full", bar)} />
              <span className={cn("h-1.5 rounded-full", i === 0 ? accent : bar)} style={{ width: `${w}%` }} />
            </div>
          ))}
        </div>
      ) : meta.skeletonKind === "ageing-bars" ? (
        <div className="flex flex-col gap-1">
          {[85, 55, 35].map((w, i) => (
            <div key={i} className="h-1.5 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10">
              <div
                style={{ width: `${w}%` }}
                className={cn("h-full rounded-full", i === 2 ? "bg-destructive" : accent)}
              />
            </div>
          ))}
        </div>
      ) : meta.skeletonKind === "pipeline-steps" ? (
        <div className="grid grid-cols-3 gap-1">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex h-6 flex-col justify-end rounded-md bg-black/6 p-1 dark:bg-white/8">
              <span className={cn("h-1 rounded-full", accent)} style={{ width: `${90 - i * 20}%` }} />
            </div>
          ))}
        </div>
      ) : meta.skeletonKind === "cta-card" ? (
        <div className="flex gap-1">
          <span className="h-4 flex-1 rounded-md bg-[var(--color-lime)]" />
          <span className="h-4 flex-1 rounded-md bg-white/20" />
        </div>
      ) : meta.skeletonKind === "queue-card" ? (
        <div className="grid grid-cols-2 gap-1">
          <span className={cn("h-5 rounded-md", bar)} />
          <span className={cn("h-5 rounded-md", accent, "opacity-75")} />
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className={cn("h-2.5 w-14 rounded-md", dark ? "bg-white/80" : "bg-[var(--color-ink)]/75")} />
          <svg viewBox="0 0 60 12" className="h-2.5 w-full" fill="none">
            <path
              d="M1 10 C12 9, 18 4, 28 6 S46 2, 59 3"
              stroke={dark ? "#d9edbf" : meta.tone === "violet" ? "#6b47dc" : "#274b3f"}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      )}
    </div>
  );
}

export function WidgetGalleryDrawer({
  open,
  capabilities,
  placedWidgetIds,
  onClose,
  onAddWidget,
  onFocusWidget,
}: {
  open: boolean;
  capabilities: InsightsHubCapabilities;
  placedWidgetIds: ReadonlySet<DashboardWidgetId>;
  onClose: () => void;
  onAddWidget: (widgetId: DashboardWidgetId) => void;
  onFocusWidget: (widgetId: DashboardWidgetId) => void;
}) {
  const { t, dir } = useI18n();
  const [query, setQuery] = useState("");
  const [activeModule, setActiveModule] = useState<DashboardModuleGroup | "all">("all");
  const searchRef = useRef<HTMLInputElement>(null);

  const permitted = useMemo(() => listPermittedDashboardWidgets(capabilities), [capabilities]);

  const availableModules = useMemo(() => {
    const present = new Set(permitted.map((w) => w.module));
    return DASHBOARD_MODULE_GROUPS.filter((m) => present.has(m));
  }, [permitted]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return permitted.filter((meta) => {
      if (activeModule !== "all" && meta.module !== activeModule) return false;
      if (!q) return true;
      const title = (t(meta.titleKey as Parameters<typeof t>[0]) || meta.defaultTitle).toLowerCase();
      const desc = (t(meta.descriptionKey as Parameters<typeof t>[0]) || meta.defaultDescription).toLowerCase();
      return (
        title.includes(q) ||
        desc.includes(q) ||
        meta.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [permitted, activeModule, query, t]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => searchRef.current?.focus(), 140);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const slideX = dir === "rtl" ? "-100%" : "100%";

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence initial={false}>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={t("dashboard.gallery.title")}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 isolate bg-black/10 supports-backdrop-filter:backdrop-blur-xs"
          />

          <motion.aside
            initial={{ x: slideX }}
            animate={{ x: 0 }}
            exit={{ x: slideX }}
            transition={{ type: "spring", duration: 0.34, bounce: 0 }}
            className="relative z-10 flex h-full w-full max-w-[468px] flex-col bg-card shadow-2xl md:rounded-s-[28px]"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] px-5 py-2.5">
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-balance text-[var(--color-ink)]">
                  {t("dashboard.gallery.title")}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t("dashboard.gallery.close")}
                className="flex size-9 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-foreground transition-[background-color,transform] hover:bg-[var(--color-field)] active:scale-[0.96] md:size-8"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            {/* Search + Module Tabs */}
            <div className="flex flex-col gap-3 border-b border-[var(--color-border-subtle)] px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <input
                  ref={searchRef}
                  type="search"
                  dir="auto"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("dashboard.gallery.searchPlaceholder")}
                  className="h-10 w-full rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-field)] ps-10 pe-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-[var(--color-forest)] focus:outline-none"
                />
              </div>

              <div className="scrollbar-hide -mx-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto ps-4 pe-6 sm:-mx-5 sm:gap-1 sm:px-5">
                <button
                  type="button"
                  onClick={() => setActiveModule("all")}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-semibold transition-[background-color,color,transform] active:scale-[0.96]",
                    activeModule === "all"
                      ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                      : "bg-[var(--color-field)] text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t("dashboard.gallery.filterAll")}
                </button>
                {availableModules.map((mod) => (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => setActiveModule(mod)}
                    className={cn(
                      "inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-semibold transition-[background-color,color,transform] active:scale-[0.96]",
                      activeModule === mod
                        ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                        : "bg-[var(--color-field)] text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t(`dashboard.gallery.module.${mod}` as Parameters<typeof t>[0])}
                  </button>
                ))}
              </div>
            </div>

            {/* Widget List */}
            <div className="scrollbar-hide flex-1 overflow-y-auto px-5 py-4">
              {filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                  <p className="text-sm font-semibold text-foreground">{t("dashboard.gallery.emptyTitle")}</p>
                  <p className="text-xs text-pretty text-muted-foreground">
                    {t("dashboard.gallery.emptyHint")}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {filtered.map((meta) => {
                    const added = placedWidgetIds.has(meta.id);
                    const title = t(meta.titleKey as Parameters<typeof t>[0]) || meta.defaultTitle;
                    const desc =
                      t(meta.descriptionKey as Parameters<typeof t>[0]) || meta.defaultDescription;

                    return (
                      <div
                        key={meta.id}
                        className={cn(
                          "flex items-center gap-3 rounded-[20px] border p-3 transition-[border-color,background-color] sm:gap-3.5",
                          added
                            ? "border-[var(--color-forest)]/25 bg-[var(--color-selection-tint)]/50"
                            : "border-[var(--color-border-subtle)] bg-card hover:bg-[var(--color-field)]/60"
                        )}
                      >
                        <WidgetSchematicPreview meta={meta} />

                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-semibold leading-snug text-foreground sm:truncate sm:text-sm">{title}</p>
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-pretty text-muted-foreground">
                            {desc}
                          </p>
                          <div className="mt-2 hidden flex-wrap items-center gap-1 md:flex">
                            {meta.sizePresets.map((sz) => (
                              <span
                                key={sz.code}
                                className="rounded-md bg-[var(--color-field)] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground"
                              >
                                {sz.code}
                              </span>
                            ))}
                          </div>
                        </div>

                        {added ? (
                          <button
                            type="button"
                            onClick={() => {
                              onFocusWidget(meta.id);
                              onClose();
                            }}
                            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--color-forest)]/30 bg-card px-3 text-xs font-semibold text-[var(--color-forest)] transition-transform active:scale-[0.96] dark:text-[var(--color-lime)]"
                          >
                            <Check className="size-3.5" aria-hidden />
                            <span>{t("dashboard.gallery.added")}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onAddWidget(meta.id)}
                            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-[var(--color-ink-solid)] px-3.5 text-xs font-semibold text-[var(--color-on-ink)] transition-[opacity,transform] hover:opacity-92 active:scale-[0.96]"
                          >
                            <Plus className="size-3.5" aria-hidden />
                            <span>{t("dashboard.gallery.add")}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
