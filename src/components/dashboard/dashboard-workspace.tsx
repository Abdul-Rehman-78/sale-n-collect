"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useReducedMotion } from "framer-motion";
import { LayoutGrid, Plus, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import {
  resetPersonalDashboardLayout,
  saveCompanyDefaultDashboardLayout,
  savePersonalDashboardLayout,
} from "@/actions/dashboard-layout";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { DashboardPeriodToggle, useDashboardPeriod } from "@/components/dashboard-period";
import { useI18n } from "@/components/language-provider";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import type { DashboardPeriod } from "@/lib/dashboard-metrics";
import { DASHBOARD_PERIOD_LOADING_MS } from "@/lib/dashboard-period-transition";
import {
  compactVertically,
  findOpenSlot,
  swapItemsInReadingOrder,
} from "@/lib/dashboard/grid-engine";
import {
  areLayoutsEqual,
  DASHBOARD_SKELETON_STORAGE_KEY,
  toSkeletonFootprint,
} from "@/lib/dashboard/layout-schema";
import { buildPresetLayout } from "@/lib/dashboard/presets";
import {
  DASHBOARD_GRID_COLS,
  type DashboardDataSlice,
  type DashboardGridItem,
  type DashboardInitialPayload,
  type DashboardLayoutConfig,
  type DashboardLayoutMeta,
  type DashboardPresetId,
  type DashboardSliceStateMap,
  type DashboardWidgetId,
} from "@/lib/dashboard/types";
import {
  DASHBOARD_WIDGET_REGISTRY,
  extractRequiredSlices,
} from "@/lib/dashboard/widget-registry";
import { cn } from "@/lib/utils";
import { DashboardEditDock } from "./dashboard-edit-dock";
import { DashboardGridCanvas } from "./dashboard-grid-canvas";
import { PresetSwitcher } from "./preset-switcher";
import { WidgetGalleryDrawer } from "./widget-gallery-drawer";
import { DashboardGridSkeleton } from "./widget-skeletons";
import { DashboardWidgetRenderer } from "./widgets/widget-renderer";

function persistSkeletonFootprint(items: readonly DashboardGridItem[]) {
  try {
    window.localStorage.setItem(
      DASHBOARD_SKELETON_STORAGE_KEY,
      JSON.stringify(toSkeletonFootprint(items))
    );
  } catch {
    // Ignore storage quota or privacy restrictions
  }
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function hasAllRequiredSlices(
  items: readonly DashboardGridItem[],
  slices: DashboardSliceStateMap
): boolean {
  const required = extractRequiredSlices(items);
  if (required.length === 0) return true;
  return required.every((slice) => {
    const entry = slices[slice];
    return Boolean(entry && entry.status !== "loading");
  });
}

export function DashboardWorkspace({
  initial,
}: {
  initial: DashboardInitialPayload;
}) {
  const { t } = useI18n();
  const reducedMotion = Boolean(useReducedMotion());
  const { period, pending: periodPending } = useDashboardPeriod();
  const setMobileHeaderActions = useSetMobileHeaderActions();

  // Only show entry skeleton when initial slices aren't already hydrated from the server.
  // Otherwise loading.tsx already displayed the skeleton while RSC streamed, and a second
  // 450ms skeleton here causes a visible double-load flicker.
  const initialReady = hasAllRequiredSlices(initial.layout.items, initial.slices);
  const [entering, setEntering] = useState(!initialReady);
  const chartsReady = useIsClient();

  // Saved vs Draft layout + Undo/Redo history
  const [savedLayout, setSavedLayout] = useState<DashboardLayoutConfig>(initial.layout);
  const [draftLayout, setDraftLayout] = useState<DashboardLayoutConfig>(initial.layout);
  const [layoutMeta, setLayoutMeta] = useState<DashboardLayoutMeta>(initial.layoutMeta);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [highlightedWidgetId, setHighlightedWidgetId] = useState<DashboardWidgetId | null>(null);

  const [undoStack, setUndoStack] = useState<DashboardLayoutConfig[]>([]);
  const [redoStack, setRedoStack] = useState<DashboardLayoutConfig[]>([]);

  // Per-period client slice cache — no polling; fetches only missing slices on demand
  const sliceCacheRef = useRef<Map<DashboardPeriod, DashboardSliceStateMap>>(
    new Map([[initial.period, initial.slices]])
  );
  const [activeSlices, setActiveSlices] = useState<DashboardSliceStateMap>(initial.slices);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const activeLayout = editing ? draftLayout : savedLayout;
  const dirty = useMemo(() => !areLayoutsEqual(draftLayout, savedLayout), [draftLayout, savedLayout]);

  const placedWidgetIds = useMemo(
    () => new Set<DashboardWidgetId>(activeLayout.items.map((i) => i.widgetId)),
    [activeLayout.items]
  );

  // Persist lightweight skeleton footprint for zero-jump repeat entries
  useEffect(() => {
    persistSkeletonFootprint(savedLayout.items);
  }, [savedLayout.items]);

  // Release entry skeleton when slices weren't preloaded on the server
  useEffect(() => {
    if (!entering) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) {
      setEntering(false);
      return;
    }
    const timer = window.setTimeout(() => setEntering(false), DASHBOARD_PERIOD_LOADING_MS);
    const onChange = () => {
      if (media.matches) {
        window.clearTimeout(timer);
        setEntering(false);
      }
    };
    media.addEventListener("change", onChange);
    return () => {
      window.clearTimeout(timer);
      media.removeEventListener("change", onChange);
    };
  }, [entering]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  /** Fetches only the missing (or forced) data slices for `targetPeriod` without flickering already-loaded slices. */
  const ensureSlicesLoaded = useCallback(
    async (
      targetPeriod: DashboardPeriod,
      required: readonly DashboardDataSlice[],
      forceFresh = false
    ) => {
      const existingForPeriod = sliceCacheRef.current.get(targetPeriod) ?? {};
      const missing = forceFresh
        ? [...required]
        : required.filter((slice) => {
            const entry = existingForPeriod[slice];
            return !entry || entry.status === "error";
          });

      if (missing.length === 0) {
        setActiveSlices(existingForPeriod);
        return;
      }

      // Mark only the missing slices as loading so already-loaded widgets do not re-render as loading
      const loadingPatch: DashboardSliceStateMap = { ...existingForPeriod };
      for (const slice of missing) {
        loadingPatch[slice] = { status: "loading" };
      }
      setActiveSlices(loadingPatch);

      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      try {
        const params = new URLSearchParams({
          period: targetPeriod,
          slices: missing.join(","),
        });
        if (forceFresh) params.set("fresh", "1");

        const res = await fetch(`/api/dashboard/widgets?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (controller.signal.aborted) return;

        if (!res.ok) {
          throw new Error("Could not refresh dashboard widgets.");
        }
        const payload = (await res.json()) as {
          period: DashboardPeriod;
          slices: DashboardSliceStateMap;
        };
        if (controller.signal.aborted) return;

        const merged: DashboardSliceStateMap = {
          ...(sliceCacheRef.current.get(targetPeriod) ?? {}),
          ...payload.slices,
        };
        sliceCacheRef.current.set(targetPeriod, merged);
        setActiveSlices(merged);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const failed: DashboardSliceStateMap = { ...(sliceCacheRef.current.get(targetPeriod) ?? {}) };
        for (const slice of missing) {
          if (!failed[slice] || failed[slice]?.status === "loading") {
            failed[slice] = {
              status: "error",
              message: err instanceof Error ? err.message : "Could not load widget data.",
            };
          }
        }
        setActiveSlices(failed);
      }
    },
    []
  );

  // Sync data slices whenever period or active widget set changes
  const requiredSlicesKey = useMemo(
    () => extractRequiredSlices(activeLayout.items).sort().join(","),
    [activeLayout.items]
  );

  useEffect(() => {
    const slices = requiredSlicesKey
      ? (requiredSlicesKey.split(",") as DashboardDataSlice[])
      : [];
    if (slices.length === 0) return;
    void ensureSlicesLoaded(period, slices, false);
  }, [period, requiredSlicesKey, ensureSlicesLoaded]);

  const pushDraft = useCallback((next: DashboardLayoutConfig) => {
    setDraftLayout((prev) => {
      if (areLayoutsEqual(prev, next)) return prev;
      setUndoStack((stack) => [...stack.slice(-24), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleEnterEdit = useCallback(() => {
    setDraftLayout(savedLayout);
    setUndoStack([]);
    setRedoStack([]);
    setEditing(true);
  }, [savedLayout]);

  const handleCancelEdit = useCallback(() => {
    setDraftLayout(savedLayout);
    setUndoStack([]);
    setRedoStack([]);
    setGalleryOpen(false);
    setEditing(false);
  }, [savedLayout]);

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setDraftLayout((cur) => {
        setRedoStack((r) => [...r, cur]);
        return previous;
      });
      return stack.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setDraftLayout((cur) => {
        setUndoStack((u) => [...u, cur]);
        return next;
      });
      return stack.slice(0, -1);
    });
  }, []);

  const handleCommitItems = useCallback(
    (nextItems: DashboardGridItem[]) => {
      pushDraft({
        ...draftLayout,
        customized: true,
        items: nextItems,
      });
    },
    [draftLayout, pushDraft]
  );

  const handleRemoveWidget = useCallback(
    (id: string) => {
      const remaining = draftLayout.items.filter((i) => i.id !== id);
      pushDraft({
        ...draftLayout,
        customized: true,
        items: compactVertically(remaining, DASHBOARD_GRID_COLS),
      });
    },
    [draftLayout, pushDraft]
  );

  const handleMobileMove = useCallback(
    (id: string, direction: "up" | "down") => {
      pushDraft({
        ...draftLayout,
        customized: true,
        items: swapItemsInReadingOrder(draftLayout.items, id, direction, DASHBOARD_GRID_COLS),
      });
    },
    [draftLayout, pushDraft]
  );

  const handleTidy = useCallback(() => {
    pushDraft({
      ...draftLayout,
      items: compactVertically(draftLayout.items, DASHBOARD_GRID_COLS),
    });
  }, [draftLayout, pushDraft]);

  const highlightWidget = useCallback((widgetId: DashboardWidgetId) => {
    setHighlightedWidgetId(widgetId);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedWidgetId(null), 2200);
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`dash-widget-${widgetId}`);
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      el?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    });
  }, []);

  const handleAddWidget = useCallback(
    (widgetId: DashboardWidgetId) => {
      if (draftLayout.items.some((i) => i.widgetId === widgetId)) {
        highlightWidget(widgetId);
        return;
      }
      const meta = DASHBOARD_WIDGET_REGISTRY[widgetId];
      if (!meta) return;
      const slot = findOpenSlot(
        draftLayout.items,
        meta.defaultSize.w,
        meta.defaultSize.h,
        DASHBOARD_GRID_COLS
      );
      const added: DashboardGridItem = {
        id: widgetId,
        widgetId,
        x: slot.x,
        y: slot.y,
        w: meta.defaultSize.w,
        h: meta.defaultSize.h,
      };
      pushDraft({
        ...draftLayout,
        customized: true,
        items: [...draftLayout.items, added],
      });
      highlightWidget(widgetId);
    },
    [draftLayout, pushDraft, highlightWidget]
  );

  const handleSavePersonal = useCallback(async () => {
    if (!dirty) {
      setEditing(false);
      setGalleryOpen(false);
      return;
    }
    setSaving(true);
    try {
      const res = await savePersonalDashboardLayout(draftLayout);
      if (res.ok) {
        setSavedLayout(res.layout);
        setDraftLayout(res.layout);
        setLayoutMeta(res.meta);
        setEditing(false);
        setGalleryOpen(false);
        toast.success(t("dashboard.toast.savedPersonal"));
      } else {
        toast.error(res.message);
      }
    } finally {
      setSaving(false);
    }
  }, [dirty, draftLayout, t]);

  const handleSaveCompanyDefault = useCallback(async () => {
    setSaving(true);
    try {
      const res = await saveCompanyDefaultDashboardLayout(draftLayout);
      if (res.ok) {
        setSavedLayout(res.layout);
        setDraftLayout(res.layout);
        setLayoutMeta(res.meta);
        setEditing(false);
        setGalleryOpen(false);
        toast.success(t("dashboard.toast.savedCompany"));
      } else {
        toast.error(res.message);
      }
    } finally {
      setSaving(false);
    }
  }, [draftLayout, t]);

  const handleResetToCompanyDefault = useCallback(async () => {
    setSaving(true);
    try {
      const res = await resetPersonalDashboardLayout();
      if (res.ok) {
        setSavedLayout(res.layout);
        setDraftLayout(res.layout);
        setLayoutMeta(res.meta);
        setUndoStack([]);
        setRedoStack([]);
        toast.success(t("dashboard.toast.resetDefault"));
      } else {
        toast.error(res.message);
      }
    } finally {
      setSaving(false);
    }
  }, [t]);

  /** Applies a preset — directly persists in View mode (with instant Undo toast), or updates draft in Edit mode. */
  const handleSelectPreset = useCallback(
    async (presetId: DashboardPresetId) => {
      const next = buildPresetLayout(presetId, initial.capabilities);
      if (editing) {
        pushDraft(next);
        return;
      }

      const previous = savedLayout;
      setSavedLayout(next);
      setDraftLayout(next);

      const res = await savePersonalDashboardLayout(next);
      if (res.ok) {
        setSavedLayout(res.layout);
        setDraftLayout(res.layout);
        setLayoutMeta(res.meta);
        toast.success(t("dashboard.toast.presetApplied"), {
          action: {
            label: t("dashboard.edit.undo"),
            onClick: () => {
              setSavedLayout(previous);
              setDraftLayout(previous);
              void savePersonalDashboardLayout(previous);
            },
          },
        });
      } else {
        setSavedLayout(previous);
        setDraftLayout(previous);
        toast.error(res.message);
      }
    },
    [editing, initial.capabilities, pushDraft, savedLayout, t]
  );

  const handleRetryWidget = useCallback(
    (widgetId: DashboardWidgetId) => {
      const meta = DASHBOARD_WIDGET_REGISTRY[widgetId];
      if (!meta) return;
      void ensureSlicesLoaded(period, meta.dataSlices, true);
    },
    [ensureSlicesLoaded, period]
  );

  // Keyboard shortcuts while customizing
  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSavePersonal();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing, handleSavePersonal, handleUndo, handleRedo]);

  // Clear mobile header slot on the dashboard so Customize / Add / Done aren't duplicated with the page controls
  useEffect(() => {
    if (!setMobileHeaderActions) return;
    setMobileHeaderActions(null);
    return () => setMobileHeaderActions(null);
  }, [setMobileHeaderActions]);

  const initialFootprint = useMemo(
    () => toSkeletonFootprint(savedLayout.items),
    [savedLayout.items]
  );

  return (
    <div className="flex min-w-0 flex-col gap-3.5 pb-16 md:gap-4 md:pb-0" aria-busy={entering || periodPending}>
      {/* Desktop App Header Controls (alongside DashboardPeriodToggle in AppShell) */}
      <AppHeaderSlot>
        <div className="flex items-center gap-2">
          {!editing ? (
            <PresetSwitcher
              activePresetId={savedLayout.presetId}
              customized={savedLayout.customized}
              capabilities={initial.capabilities}
              onSelectPreset={(presetId) => void handleSelectPreset(presetId)}
            />
          ) : null}

          <button
            type="button"
            onClick={editing ? handleCancelEdit : handleEnterEdit}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-[background-color,color,transform] active:scale-[0.96]",
              editing
                ? "border-transparent bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                : "border-[var(--color-border-subtle)] bg-card text-foreground hover:bg-[var(--color-field)]"
            )}
          >
            <LayoutGrid className="size-3.5" aria-hidden />
            <span>{editing ? t("dashboard.edit.editingBadge") : t("dashboard.edit.customize")}</span>
          </button>
        </div>
      </AppHeaderSlot>

      {/* Mobile Period + Preset Row */}
      <div className="flex flex-col gap-2.5 md:hidden">
        <DashboardPeriodToggle className="w-full" />
        {!editing ? (
          <div className="flex items-center justify-between gap-2">
            <PresetSwitcher
              activePresetId={savedLayout.presetId}
              customized={savedLayout.customized}
              capabilities={initial.capabilities}
              compact
              align="start"
              onSelectPreset={(presetId) => void handleSelectPreset(presetId)}
            />
            <button
              type="button"
              onClick={handleEnterEdit}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] bg-card px-3 text-xs font-semibold text-foreground active:scale-[0.96]"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden />
              <span>{t("dashboard.edit.customize")}</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Sticky edit dock (customize mode) */}
      {editing ? (
        <DashboardEditDock
          activePresetId={draftLayout.presetId}
          customized={draftLayout.customized}
          dirty={dirty}
          saving={saving}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          layoutMeta={layoutMeta}
          capabilities={initial.capabilities}
          onOpenGallery={() => setGalleryOpen(true)}
          onSelectPreset={(presetId) => void handleSelectPreset(presetId)}
          onTidy={handleTidy}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onResetToCompanyDefault={() => void handleResetToCompanyDefault()}
          onCancel={handleCancelEdit}
          onSavePersonal={() => void handleSavePersonal()}
          onSaveCompanyDefault={() => void handleSaveCompanyDefault()}
        />
      ) : null}

      {/* Layout-matched skeleton or live grid */}
      {entering ? (
        <DashboardGridSkeleton withPeriodControl={false} footprint={initialFootprint} />
      ) : activeLayout.items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-dashed border-[var(--color-border-subtle)] bg-card px-6 py-16 text-center">
          <p className="text-base font-semibold text-balance text-foreground">
            {t("dashboard.emptyBoard.title")}
          </p>
          <p className="max-w-sm text-xs text-pretty text-muted-foreground">
            {t("dashboard.emptyBoard.hint")}
          </p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!editing) handleEnterEdit();
                setGalleryOpen(true);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--color-forest)] px-5 text-xs font-semibold text-white transition-transform active:scale-[0.96]"
            >
              <Plus className="size-4" aria-hidden />
              <span>{t("dashboard.edit.addWidget")}</span>
            </button>
          </div>
        </div>
      ) : (
        <DashboardGridCanvas
          items={activeLayout.items}
          editing={editing}
          highlightedWidgetId={highlightedWidgetId}
          onCommitItems={handleCommitItems}
          onRemoveWidget={handleRemoveWidget}
          onMobileMove={handleMobileMove}
          onRetryWidget={handleRetryWidget}
          renderWidget={(item, { tier, isMobile }) => (
            <DashboardWidgetRenderer
              item={item}
              tier={tier}
              isMobile={isMobile}
              period={period}
              chartsReady={chartsReady}
              reducedMotion={reducedMotion}
              slices={activeSlices}
              capabilities={initial.capabilities}
              forceLoading={periodPending}
              onRetryWidget={handleRetryWidget}
            />
          )}
        />
      )}

      {/* Slide-over widget gallery */}
      <WidgetGalleryDrawer
        open={galleryOpen}
        capabilities={initial.capabilities}
        placedWidgetIds={placedWidgetIds}
        onClose={() => setGalleryOpen(false)}
        onAddWidget={handleAddWidget}
        onFocusWidget={highlightWidget}
      />
    </div>
  );
}
