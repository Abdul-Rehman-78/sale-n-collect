"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Check,
  Command,
  FileDown,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { saveInsightsHubLayout } from "@/actions/insights-hub";
import { AppHeaderSlot } from "@/components/app-header-slot";
import { useErpAssistantChrome } from "@/components/erp-assistant-chrome";
import { ReportExportDialog } from "@/components/insights/report-export-dialog";
import { useI18n } from "@/components/language-provider";
import { AppLink } from "@/components/loading/app-link";
import { useSetMobileHeaderActions } from "@/components/mobile-header-actions";
import { useLiveCommandSearch } from "@/components/ui/command-palette/use-live-command-search";
import {
  INSIGHTS_COMMAND_EVENT,
  openCommandPalette,
  type InsightsCommandAction,
} from "@/lib/command-palette-bridge";
import { DEFAULT_INSIGHTS_LAYOUT, sanitizeInsightsLayout } from "@/lib/insights-hub/layout-prefs";
import {
  computeWidgetSignals,
  INSIGHTS_WIDGET_REGISTRY,
  listPermittedWidgetIds,
  orderWidgetsDynamically,
  type WidgetSignal,
} from "@/lib/insights-hub/registry";
import { searchInsightsHub } from "@/lib/insights-hub/search";
import {
  INSIGHTS_RANGE_PRESETS,
  type InsightsDomainId,
  type InsightsHubState,
  type InsightsHubTier2Response,
  type InsightsLayoutPreference,
  type InsightsRangePreset,
  type InsightsWidgetId,
} from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";
import type { FinancialYear } from "@/types/database";
import { DynamicBentoGrid } from "./dynamic-bento-grid";
import { ExecutivePulseHero } from "./executive-pulse-hero";
import { InsightInspectSheet } from "./insight-inspect-sheet";
import { InsightsDomainTiles } from "./insights-domain-tiles";
import { HeroPulseSkeleton } from "./insights-hub-skeleton";
import { InsightsSearchBox } from "./insights-search-box";
import { QuietModulesShelf } from "./quiet-modules-shelf";

const TIER2_IDS: readonly InsightsWidgetId[] = ["whatsapp", "email", "activity"];

function layoutsEqual(a: InsightsLayoutPreference, b: InsightsLayoutPreference): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// A range the user already loaded is shown at once. Once it is older than this, it refreshes quietly in the background.
const RANGE_STALE_MS = 2 * 60_000;
// The Refresh button stays disabled this long after a use. The server enforces its own cooldown as well.
const REFRESH_COOLDOWN_MS = 10_000;

export function InsightsHubWorkspace({
  initialState,
  initialLayout,
  financialYears,
  tenantId,
}: {
  initialState: InsightsHubState;
  initialLayout: InsightsLayoutPreference;
  financialYears: FinancialYear[];
  tenantId: string;
}) {
  const { t } = useI18n();
  const searchParams = useSearchParams();
  const setMobileHeaderActions = useSetMobileHeaderActions();
  const assistantChrome = useErpAssistantChrome();

  // Client per-range cache — NO background timers, NO polling, ONLY user-triggered or initial mount Tier 2
  const cacheRef = useRef<Map<InsightsRangePreset, InsightsHubState>>(
    new Map([[initialState.range.preset, initialState]])
  );

  const [hubState, setHubState] = useState<InsightsHubState>(initialState);
  const [selectedRange, setSelectedRange] = useState<InsightsRangePreset>(initialState.range.preset);
  const [rangeSwitching, setRangeSwitching] = useState(false);
  const [globalRefreshing, setGlobalRefreshing] = useState(false);
  const [refreshingWidgets, setRefreshingWidgets] = useState<Set<InsightsWidgetId>>(new Set());
  const rangeAbortRef = useRef<AbortController | null>(null);
  const [refreshCoolingDown, setRefreshCoolingDown] = useState(false);
  const refreshCooldownTimerRef = useRef<number | null>(null);

  const [savedLayout, setSavedLayout] = useState<InsightsLayoutPreference>(initialLayout);
  const [draftLayout, setDraftLayout] = useState<InsightsLayoutPreference>(initialLayout);
  const [editingLayout, setEditingLayout] = useState(false);
  const [layoutSaving, setLayoutSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);

  const [searchQuery, setSearchQuery] = useState(() => searchParams.get("q") ?? "");
  const [selectedDomain, setSelectedDomain] = useState<InsightsDomainId | "all">("all");
  const [inspectWidgetId, setInspectWidgetId] = useState<InsightsWidgetId | null>(null);
  const [highlightedWidgetId, setHighlightedWidgetId] = useState<InsightsWidgetId | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const resultsAnchorRef = useRef<HTMLDivElement>(null);
  const prevSearchingRef = useRef(false);
  const highlightTimerRef = useRef<number | null>(null);

  const permittedIds = useMemo(() => listPermittedWidgetIds(hubState.capabilities), [hubState.capabilities]);
  const layoutDirty = useMemo(() => !layoutsEqual(draftLayout, savedLayout), [draftLayout, savedLayout]);

  const triggerHighlight = useCallback((widgetId: InsightsWidgetId) => {
    setHighlightedWidgetId(widgetId);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedWidgetId(null);
    }, 2400);

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`insight-widget-${widgetId}`);
      el?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    });
  }, []);

  // Cleanup timers and in-flight range fetches on unmount
  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
      if (refreshCooldownTimerRef.current) window.clearTimeout(refreshCooldownTimerRef.current);
      rangeAbortRef.current?.abort();
    };
  }, []);

  // ONE-SHOT Tier 2 hydration on initial mount (strictly zero polling)
  useEffect(() => {
    const needsTier2 = TIER2_IDS.some((id) => initialState.widgets[id]?.status === "loading");
    if (!needsTier2) return;

    const controller = new AbortController();
    fetch(`/api/insights/hub?tier=2&range=${encodeURIComponent(initialState.range.preset)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? (res.json() as Promise<InsightsHubTier2Response>) : null))
      .then((payload) => {
        if (!payload || controller.signal.aborted) return;
        setHubState((prev) => {
          if (prev.range.preset !== payload.range.preset) return prev;
          const next: InsightsHubState = {
            ...prev,
            loadedAt: payload.loadedAt,
            widgets: { ...prev.widgets, ...payload.widgets },
          };
          cacheRef.current.set(next.range.preset, next);
          return next;
        });
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
      });

    return () => controller.abort();
  }, [initialState]);

  const handleSelectRange = useCallback(
    async (nextPreset: InsightsRangePreset) => {
      setSelectedRange(nextPreset);
      if (nextPreset === hubState.range.preset && !rangeSwitching && !globalRefreshing) return;

      const cached = cacheRef.current.get(nextPreset);
      if (cached) {
        rangeAbortRef.current?.abort();
        rangeAbortRef.current = null;
        setRangeSwitching(false);
        setHubState(cached);
        // Shown at once. Only a range older than RANGE_STALE_MS is refreshed, and it updates in place.
        const ageMs = Date.now() - Date.parse(cached.loadedAt);
        if (Number.isFinite(ageMs) && ageMs < RANGE_STALE_MS) return;
        const quietController = new AbortController();
        rangeAbortRef.current = quietController;
        try {
          const res = await fetch(`/api/insights/hub?tier=all&range=${encodeURIComponent(nextPreset)}`, {
            signal: quietController.signal,
            cache: "no-store",
          });
          if (quietController.signal.aborted || !res.ok) return;
          const payload = (await res.json()) as InsightsHubState;
          if (quietController.signal.aborted) return;
          cacheRef.current.set(nextPreset, payload);
          setHubState((prev) => (prev.range.preset === nextPreset ? payload : prev));
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
        } finally {
          if (rangeAbortRef.current === quietController) rangeAbortRef.current = null;
        }
        return;
      }

      rangeAbortRef.current?.abort();
      const controller = new AbortController();
      rangeAbortRef.current = controller;
      setRangeSwitching(true);

      try {
        const res = await fetch(`/api/insights/hub?tier=all&range=${encodeURIComponent(nextPreset)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (controller.signal.aborted) return;
        if (res.ok) {
          const payload = (await res.json()) as InsightsHubState;
          if (controller.signal.aborted) return;
          cacheRef.current.set(nextPreset, payload);
          setHubState(payload);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      } finally {
        if (rangeAbortRef.current === controller) {
          rangeAbortRef.current = null;
          setRangeSwitching(false);
        }
      }
    },
    [hubState.range.preset, rangeSwitching, globalRefreshing]
  );

  const handleGlobalRefresh = useCallback(async () => {
    const preset = selectedRange;
    rangeAbortRef.current?.abort();
    const controller = new AbortController();
    rangeAbortRef.current = controller;
    setGlobalRefreshing(true);
    try {
      const res = await fetch(`/api/insights/hub?tier=all&range=${encodeURIComponent(preset)}&fresh=1`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (controller.signal.aborted) return;
      if (res.ok) {
        const payload = (await res.json()) as InsightsHubState;
        if (controller.signal.aborted) return;
        cacheRef.current.set(preset, payload);
        setHubState(payload);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    } finally {
      if (rangeAbortRef.current === controller) {
        rangeAbortRef.current = null;
      }
      setGlobalRefreshing(false);
      setRefreshCoolingDown(true);
      if (refreshCooldownTimerRef.current) window.clearTimeout(refreshCooldownTimerRef.current);
      refreshCooldownTimerRef.current = window.setTimeout(() => {
        setRefreshCoolingDown(false);
        refreshCooldownTimerRef.current = null;
      }, REFRESH_COOLDOWN_MS);
    }
  }, [selectedRange]);

  const handleRefreshWidget = useCallback(
    async (widgetId: InsightsWidgetId) => {
      const preset = hubState.range.preset;
      setRefreshingWidgets((prev) => new Set(prev).add(widgetId));
      try {
        const res = await fetch(
          `/api/insights/hub?widget=${encodeURIComponent(widgetId)}&range=${encodeURIComponent(preset)}&fresh=1`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const payload = (await res.json()) as {
            loadedAt: string;
            widgets: Partial<InsightsHubState["widgets"]>;
          };
          setHubState((prev) => {
            if (prev.range.preset !== preset) return prev;
            const next: InsightsHubState = {
              ...prev,
              loadedAt: payload.loadedAt,
              widgets: { ...prev.widgets, ...payload.widgets },
            };
            cacheRef.current.set(preset, next);
            return next;
          });
        }
      } finally {
        setRefreshingWidgets((prev) => {
          const copy = new Set(prev);
          copy.delete(widgetId);
          return copy;
        });
      }
    },
    [hubState.range.preset]
  );

  const handleSaveLayout = useCallback(async () => {
    setLayoutSaving(true);
    try {
      const res = await saveInsightsHubLayout(draftLayout);
      if (res.ok) {
        setSavedLayout(res.layout);
        setDraftLayout(res.layout);
        setSavedFlash(true);
        setEditingLayout(false);
        window.setTimeout(() => setSavedFlash(false), 2600);
      }
    } finally {
      setLayoutSaving(false);
    }
  }, [draftLayout]);

  const handleDiscardLayout = useCallback(() => {
    setDraftLayout(savedLayout);
  }, [savedLayout]);

  const handleResetLayout = useCallback(() => {
    setDraftLayout(sanitizeInsightsLayout({ ...DEFAULT_INSIGHTS_LAYOUT }));
  }, []);

  // Compute live signals & dynamic smart ordering
  const signalsById = useMemo(() => {
    const out: Partial<Record<InsightsWidgetId, WidgetSignal>> = {};
    for (const id of permittedIds) {
      out[id] = computeWidgetSignals(id, hubState.widgets[id]);
    }
    return out;
  }, [permittedIds, hubState.widgets]);

  const ordered = useMemo(
    () => orderWidgetsDynamically(permittedIds, signalsById, draftLayout),
    [permittedIds, signalsById, draftLayout]
  );

  // Instant cross-domain + inner-record search
  const searchResult = useMemo(
    () => searchInsightsHub(searchQuery, permittedIds, hubState),
    [searchQuery, permittedIds, hubState]
  );
  const searching = searchQuery.trim().length > 0;

  // Live workspace record lookup when typing >= 2 chars (one debounced fetch via useLiveCommandSearch — zero polling)
  const liveWorkspace = useLiveCommandSearch({
    open: searchQuery.trim().length >= 2,
    query: searchQuery,
    scope: "all",
    mode: "erp",
    cacheScope: tenantId,
  });

  // Auto-scroll to results on entering search (Access Control UX)
  useEffect(() => {
    const wasSearching = prevSearchingRef.current;
    prevSearchingRef.current = searching;
    if (!wasSearching && searching && resultsAnchorRef.current) {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      resultsAnchorRef.current.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
    }
  }, [searching]);

  // URL deep link (?focus=widgetId & ?q=term)
  const focusParam = searchParams.get("focus") as InsightsWidgetId | null;
  const focusedOverride = focusParam && permittedIds.includes(focusParam) ? focusParam : null;
  useEffect(() => {
    if (!focusedOverride) return;
    setSelectedDomain("all");
    setSearchQuery("");
    triggerHighlight(focusedOverride);
  }, [focusedOverride, triggerHighlight]);

  // Two-way ⌘K Insights command listener
  useEffect(() => {
    function onCommand(event: Event) {
      const detail = (event as CustomEvent<{ action: InsightsCommandAction }>).detail;
      if (!detail) return;
      switch (detail.action) {
        case "customize":
          setEditingLayout((prev) => !prev);
          break;
        case "toggle-mode":
          setDraftLayout((prev) => ({ ...prev, mode: prev.mode === "smart" ? "custom" : "smart" }));
          break;
        case "refresh":
          void handleGlobalRefresh();
          break;
        case "reset-layout":
          handleResetLayout();
          break;
        case "export-report":
          if (hubState.capabilities.canGenerateReport) setExportOpen(true);
          break;
      }
    }
    window.addEventListener(INSIGHTS_COMMAND_EVENT, onCommand);
    return () => window.removeEventListener(INSIGHTS_COMMAND_EVENT, onCommand);
  }, [handleGlobalRefresh, handleResetLayout, hubState.capabilities.canGenerateReport]);

  // Final list of widgets rendered in the bento grid
  const visibleIds = useMemo(() => {
    if (searching) {
      return searchResult.widgetIds;
    }
    let base = ordered.visible;
    if (focusedOverride && !base.includes(focusedOverride)) {
      base = [focusedOverride, ...base];
    }
    if (selectedDomain === "all") return base;
    return base.filter((id) => INSIGHTS_WIDGET_REGISTRY[id].domain === selectedDomain);
  }, [searching, searchResult.widgetIds, ordered.visible, focusedOverride, selectedDomain]);

  const quietIds = useMemo(() => {
    if (searching || selectedDomain !== "all") return [];
    return ordered.quiet.filter((id) => id !== focusedOverride);
  }, [searching, selectedDomain, ordered.quiet, focusedOverride]);

  const handleJumpToWidget = useCallback(
    (widgetId: InsightsWidgetId) => {
      setSelectedDomain("all");
      setSearchQuery("");
      // If quiet or hidden in Smart mode, pin or unhide so it appears smoothly
      if (ordered.quiet.includes(widgetId) || ordered.hidden.includes(widgetId)) {
        setDraftLayout((prev) => ({
          ...prev,
          pinned: prev.pinned.includes(widgetId) ? prev.pinned : [...prev.pinned, widgetId],
          hidden: prev.hidden.filter((h) => h !== widgetId),
        }));
      }
      triggerHighlight(widgetId);
    },
    [ordered.quiet, ordered.hidden, triggerHighlight]
  );

  const handlePinQuietWidget = useCallback((widgetId: InsightsWidgetId) => {
    setDraftLayout((prev) => ({
      ...prev,
      pinned: prev.pinned.includes(widgetId) ? prev.pinned : [...prev.pinned, widgetId],
      hidden: prev.hidden.filter((h) => h !== widgetId),
    }));
  }, []);

  // Register compact mobile header actions inside AppShell
  useEffect(() => {
    if (!setMobileHeaderActions) return;
    setMobileHeaderActions(
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void handleGlobalRefresh()}
          disabled={globalRefreshing || refreshCoolingDown}
          aria-label={t("insightsHub.refresh")}
          className="flex size-9 items-center justify-center rounded-xl border border-[var(--color-border-subtle)] bg-card text-foreground"
        >
          {globalRefreshing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => setEditingLayout((v) => !v)}
          aria-label={t("insightsHub.customize")}
          className={cn(
            "flex size-9 items-center justify-center rounded-xl border border-[var(--color-border-subtle)]",
            editingLayout ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]" : "bg-card text-foreground"
          )}
        >
          {editingLayout ? <Check className="size-4" aria-hidden /> : <SlidersHorizontal className="size-4" aria-hidden />}
        </button>
        {hubState.capabilities.canGenerateReport ? (
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            aria-label={t("insightsHub.exportReport")}
            className="flex size-9 items-center justify-center rounded-xl border border-[var(--color-border-subtle)] bg-card text-foreground"
          >
            <FileDown className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
    );
    return () => setMobileHeaderActions(null);
  }, [
    setMobileHeaderActions,
    handleGlobalRefresh,
    globalRefreshing,
    refreshCoolingDown,
    editingLayout,
    hubState.capabilities.canGenerateReport,
    t,
  ]);

  const liveRecordCount =
    liveWorkspace.data.documents.length +
    liveWorkspace.data.parties.length +
    liveWorkspace.data.receivables.length +
    liveWorkspace.data.items.length +
    liveWorkspace.data.conversations.length;

  return (
    <div className="flex flex-col gap-4">
      {/* Desktop App Header Slot */}
      <AppHeaderSlot>
        <div className="flex min-w-0 w-full flex-wrap items-center justify-end gap-2">
          <InsightsSearchBox
            query={searchQuery}
            onChange={setSearchQuery}
            autoFocusDesktop
            className="min-w-[10rem] flex-1 max-w-xs 2xl:w-64 2xl:flex-none"
          />

          <div
            role="radiogroup"
            aria-label="Insights period"
            className="inline-flex h-10 shrink-0 items-center rounded-full border border-[var(--color-border-subtle)] bg-card p-1"
          >
            {INSIGHTS_RANGE_PRESETS.map((preset) => {
              const active = selectedRange === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => void handleSelectRange(preset)}
                  className={cn(
                    "h-8 whitespace-nowrap rounded-full px-3 text-xs font-semibold transition-colors",
                    active
                      ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t(`insightsHub.range.${preset}` as Parameters<typeof t>[0])}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void handleGlobalRefresh()}
            disabled={globalRefreshing || refreshCoolingDown}
            title={t("insightsHub.refresh")}
            aria-label={t("insightsHub.refresh")}
            className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[var(--color-border-subtle)] bg-card text-foreground transition-colors hover:bg-[var(--color-field)] disabled:opacity-50"
          >
            {globalRefreshing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
          </button>

          <button
            type="button"
            onClick={() => setEditingLayout((v) => !v)}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-colors",
              editingLayout
                ? "border-transparent bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                : "border-[var(--color-border-subtle)] bg-card text-foreground hover:bg-[var(--color-field)]"
            )}
          >
            <SlidersHorizontal className="size-3.5" aria-hidden />
            <span>{editingLayout ? t("insightsHub.doneCustomizing") : t("insightsHub.customize")}</span>
          </button>

          {hubState.capabilities.canGenerateReport ? (
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--color-forest)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-95"
            >
              <FileDown className="size-3.5" aria-hidden />
              <span>{t("insightsHub.exportReport")}</span>
            </button>
          ) : null}
        </div>
      </AppHeaderSlot>

      {/* Mobile Search & Period Controls */}
      <div className="flex flex-col gap-2.5 md:hidden">
        <InsightsSearchBox query={searchQuery} onChange={setSearchQuery} />
        <div
          role="radiogroup"
          aria-label="Insights period"
          className="grid grid-cols-4 gap-1 rounded-2xl border border-[var(--color-border-subtle)] bg-card p-1"
        >
          {INSIGHTS_RANGE_PRESETS.map((preset) => {
            const active = selectedRange === preset;
            return (
              <button
                key={preset}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => void handleSelectRange(preset)}
                className={cn(
                  "min-h-10 rounded-xl text-xs font-semibold transition-colors",
                  active
                    ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                    : "text-muted-foreground"
                )}
              >
                {t(`insightsHub.range.${preset}` as Parameters<typeof t>[0])}
              </button>
            );
          })}
        </div>
      </div>

      {/* Domain Lens Filter Strip (Access Control style) */}
      <InsightsDomainTiles
        selectedDomain={selectedDomain}
        onSelectDomain={setSelectedDomain}
        permittedIds={permittedIds}
        signalsById={signalsById}
        searching={searching}
      />

      {/* Executive Pulse Hero or Shimmer Skeleton while switching period/refreshing */}
      {!searching ? (
        rangeSwitching || globalRefreshing ? (
          <HeroPulseSkeleton />
        ) : (
          <ExecutivePulseHero
            state={hubState}
            attentionItems={ordered.attentionItems}
            onJumpToWidget={handleJumpToWidget}
          />
        )
      ) : null}

      <div ref={resultsAnchorRef}>
        {visibleIds.length > 0 ? (
          <DynamicBentoGrid
            state={hubState}
            visibleIds={visibleIds}
            hiddenIds={ordered.hidden}
            permittedIds={permittedIds}
            signalsById={signalsById}
            layout={draftLayout}
            layoutDirty={layoutDirty}
            layoutSaving={layoutSaving}
            savedFlash={savedFlash}
            editingLayout={editingLayout}
            refreshingWidgets={refreshingWidgets}
            loadingAll={rangeSwitching || globalRefreshing}
            highlightedWidgetId={highlightedWidgetId}
            searchQuery={searchQuery}
            matchedItemsByWidget={searchResult.matchedItemsByWidget}
            onLayoutChange={setDraftLayout}
            onSaveLayout={handleSaveLayout}
            onDiscardLayout={handleDiscardLayout}
            onResetLayout={handleResetLayout}
            onRefreshWidget={(id) => void handleRefreshWidget(id)}
            onInspectWidget={setInspectWidgetId}
          />
        ) : searching ? (
          <div className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card px-6 py-12 text-center">
            <p className="text-lg font-bold text-foreground">
              {t("insightsHub.noMatchesTitle")} “{searchQuery.trim()}”
            </p>
            <p className="max-w-md text-sm text-muted-foreground">{t("insightsHub.noMatchesHint")}</p>
            <div className="mt-1 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="inline-flex h-11 items-center rounded-full border border-[var(--color-border-subtle)] px-5 text-sm font-semibold hover:bg-[var(--color-field)]"
              >
                {t("insightsHub.clearSearch")}
              </button>
              <button
                type="button"
                onClick={() => openCommandPalette({ query: searchQuery })}
                className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[var(--color-ink-solid)] px-5 text-sm font-semibold text-[var(--color-on-ink)]"
              >
                <Command className="size-4" aria-hidden />
                <span>{t("insightsHub.searchEverywhere")}</span>
              </button>
              {hubState.capabilities.canAskAi && assistantChrome?.allowed ? (
                <button
                  type="button"
                  onClick={() => assistantChrome.askQuestion(searchQuery)}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full bg-[var(--color-forest)] px-5 text-sm font-semibold text-white"
                >
                  <Sparkles className="size-4" aria-hidden />
                  <span>{t("insightsHub.askAi")}</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {/* Live Workspace Records Strip during search (linked to ⌘K search index) */}
      {searching && (liveWorkspace.loading || liveRecordCount > 0) ? (
        <section
          aria-label={t("insightsHub.liveWorkspaceMatches")}
          className="erp-cmdk-card rounded-2xl p-4 sm:p-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">{t("insightsHub.liveWorkspaceMatches")}</h2>
              {liveWorkspace.loading ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-hidden /> : null}
            </div>
            <button
              type="button"
              onClick={() => openCommandPalette({ query: searchQuery })}
              className="erp-cmdk-pill inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold"
            >
              <span>{t("insightsHub.openCmdK")}</span>
            </button>
          </div>
          {liveRecordCount > 0 ? (
            <div className="flex flex-wrap gap-2">
              {liveWorkspace.data.documents.slice(0, 4).map((doc) => (
                <AppLink
                  key={`doc-${doc.id}`}
                  href={doc.href}
                  className="erp-cmdk-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium"
                >
                  <span className="font-semibold">{doc.number}</span>
                  <span className="text-muted-foreground">· {doc.partyName}</span>
                </AppLink>
              ))}
              {liveWorkspace.data.parties.slice(0, 3).map((p) => (
                <AppLink
                  key={`party-${p.id}`}
                  href={p.href}
                  className="erp-cmdk-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium"
                >
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-muted-foreground">· {p.kind}</span>
                </AppLink>
              ))}
              {liveWorkspace.data.receivables.slice(0, 3).map((r) => (
                <AppLink
                  key={`rec-${r.id}`}
                  href={r.href}
                  className="erp-cmdk-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium"
                >
                  <span className="font-semibold">{r.referenceNo}</span>
                  <span className="text-muted-foreground">· {r.partyName}</span>
                </AppLink>
              ))}
              {liveWorkspace.data.items.slice(0, 3).map((item) => (
                <AppLink
                  key={`item-${item.id}`}
                  href={item.href}
                  className="erp-cmdk-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium"
                >
                  <span className="font-semibold">{item.name}</span>
                  {item.sku ? <span className="text-muted-foreground">· {item.sku}</span> : null}
                </AppLink>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Compact Quiet Modules Shelf in Smart mode */}
      <QuietModulesShelf quietIds={quietIds} onPinToBoard={handlePinQuietWidget} />

      {/* Slide-over Quick-Inspect Sheet */}
      <InsightInspectSheet
        widgetId={inspectWidgetId}
        rangePreset={hubState.range.preset}
        onClose={() => setInspectWidgetId(null)}
      />

      {/* Business Report Export Dialog (keeps main.ai.report alive) */}
      {hubState.capabilities.canGenerateReport ? (
        <ReportExportDialog
          open={exportOpen}
          onOpenChange={setExportOpen}
          financialYears={financialYears}
          canGenerateReport={hubState.capabilities.canGenerateReport}
          canUseAi={hubState.capabilities.canAskAi}
        />
      ) : null}
    </div>
  );
}
