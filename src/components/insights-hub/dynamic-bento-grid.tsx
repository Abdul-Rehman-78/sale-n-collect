"use client";

import { useMemo } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { Eye, RotateCcw, Sparkles, SlidersHorizontal } from "lucide-react";
import { DirtyPill, MobileSaveBar, SavedToast } from "@/components/access/access-ui";
import { useI18n } from "@/components/language-provider";
import { planSmartBentoLayout } from "@/lib/insights-hub/layout-solver";
import {
  INSIGHTS_WIDGET_REGISTRY,
  resolveEffectiveWidgetSize,
  type WidgetSignal,
} from "@/lib/insights-hub/registry";
import { applyInsightsPreset } from "@/lib/insights-hub/layout-prefs";
import {
  INSIGHTS_PRESET_IDS,
  INSIGHTS_WIDGET_IDS,
  type InsightsHubState,
  type InsightsLayoutPreference,
  type InsightsPresetId,
  type InsightsWidgetId,
  type InsightsWidgetSize,
  type WidgetResult,
} from "@/lib/insights-hub/types";
import { cn } from "@/lib/utils";
import { InsightCardShell } from "./insight-card-shell";
import { WidgetCardBodySkeleton } from "./insights-hub-skeleton";
import { ActivityWidget } from "./widgets/activity-widget";
import { BankRecWidget } from "./widgets/bank-rec-widget";
import { CollectionsWidget } from "./widgets/collections-widget";
import { EmailDeliveryWidget } from "./widgets/email-delivery-widget";
import { OperationsWidget } from "./widgets/operations-widget";
import { PurchasesWidget } from "./widgets/purchases-widget";
import { SalesFbrWidget } from "./widgets/sales-fbr-widget";
import { StorageWidget } from "./widgets/storage-widget";
import { WhatsAppDeliveryWidget } from "./widgets/whatsapp-delivery-widget";

function WidgetBody({
  widgetId,
  result,
  size,
  searchQuery,
  loading = false,
  onRetry,
  onInspect,
}: {
  widgetId: InsightsWidgetId;
  result: WidgetResult<unknown> | undefined;
  size: InsightsWidgetSize;
  searchQuery: string;
  loading?: boolean;
  onRetry: () => void;
  onInspect: () => void;
}) {
  if (loading || !result || result.status === "loading") {
    return <WidgetCardBodySkeleton widgetId={widgetId} size={size} />;
  }

  if (result.status === "error") {
    return (
      <div className="flex flex-col items-start gap-2.5 rounded-2xl border border-destructive/20 bg-destructive/[0.05] p-4 text-xs">
        <p className="font-medium text-destructive">{result.message}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex h-8 items-center rounded-full border border-[var(--color-border-subtle)] bg-card px-3 font-semibold text-foreground hover:bg-[var(--color-field)]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (result.status === "forbidden") return null;

  switch (widgetId) {
    case "sales-fbr":
      return (
        <SalesFbrWidget
          data={result.data as Extract<InsightsHubState["widgets"]["sales-fbr"], { status: "ok" }>["data"]}
          size={size}
          searchQuery={searchQuery}
          onInspect={onInspect}
        />
      );
    case "purchases":
      return (
        <PurchasesWidget
          data={result.data as Extract<InsightsHubState["widgets"]["purchases"], { status: "ok" }>["data"]}
          size={size}
          searchQuery={searchQuery}
          onInspect={onInspect}
        />
      );
    case "collections":
      return (
        <CollectionsWidget
          data={result.data as Extract<InsightsHubState["widgets"]["collections"], { status: "ok" }>["data"]}
          size={size}
          searchQuery={searchQuery}
          onInspect={onInspect}
        />
      );
    case "bank-rec":
      return (
        <BankRecWidget
          data={result.data as Extract<InsightsHubState["widgets"]["bank-rec"], { status: "ok" }>["data"]}
          size={size}
          searchQuery={searchQuery}
          onInspect={onInspect}
        />
      );
    case "whatsapp":
      return (
        <WhatsAppDeliveryWidget
          data={result.data as Extract<InsightsHubState["widgets"]["whatsapp"], { status: "ok" }>["data"]}
          size={size}
          searchQuery={searchQuery}
          onInspect={onInspect}
        />
      );
    case "email":
      return (
        <EmailDeliveryWidget
          data={result.data as Extract<InsightsHubState["widgets"]["email"], { status: "ok" }>["data"]}
          size={size}
          searchQuery={searchQuery}
          onInspect={onInspect}
        />
      );
    case "storage":
      return (
        <StorageWidget
          data={result.data as Extract<InsightsHubState["widgets"]["storage"], { status: "ok" }>["data"]}
          size={size}
          searchQuery={searchQuery}
          onInspect={onInspect}
        />
      );
    case "activity":
      return (
        <ActivityWidget
          data={result.data as Extract<InsightsHubState["widgets"]["activity"], { status: "ok" }>["data"]}
          size={size}
          searchQuery={searchQuery}
          onInspect={onInspect}
        />
      );
    case "operations":
      return (
        <OperationsWidget
          data={result.data as Extract<InsightsHubState["widgets"]["operations"], { status: "ok" }>["data"]}
          size={size}
          searchQuery={searchQuery}
          onInspect={onInspect}
        />
      );
  }
}

export function DynamicBentoGrid({
  state,
  visibleIds,
  hiddenIds,
  permittedIds,
  signalsById,
  layout,
  layoutDirty,
  layoutSaving,
  savedFlash,
  editingLayout,
  refreshingWidgets,
  loadingAll = false,
  highlightedWidgetId,
  searchQuery,
  matchedItemsByWidget,
  onLayoutChange,
  onSaveLayout,
  onDiscardLayout,
  onResetLayout,
  onRefreshWidget,
  onInspectWidget,
}: {
  state: InsightsHubState;
  visibleIds: readonly InsightsWidgetId[];
  hiddenIds: readonly InsightsWidgetId[];
  permittedIds: readonly InsightsWidgetId[];
  signalsById: Partial<Record<InsightsWidgetId, WidgetSignal>>;
  layout: InsightsLayoutPreference;
  layoutDirty: boolean;
  layoutSaving: boolean;
  savedFlash: boolean;
  editingLayout: boolean;
  refreshingWidgets: ReadonlySet<InsightsWidgetId>;
  loadingAll?: boolean;
  highlightedWidgetId: InsightsWidgetId | null;
  searchQuery: string;
  matchedItemsByWidget: Partial<Record<InsightsWidgetId, string[]>>;
  onLayoutChange: (next: InsightsLayoutPreference) => void;
  onSaveLayout: () => void;
  onDiscardLayout: () => void;
  onResetLayout: () => void;
  onRefreshWidget: (id: InsightsWidgetId) => void;
  onInspectWidget: (id: InsightsWidgetId) => void;
}) {
  const { t } = useI18n();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const sortableIds = useMemo(() => [...visibleIds], [visibleIds]);

  const effectiveSizeById = useMemo(() => {
    const map: Partial<Record<InsightsWidgetId, InsightsWidgetSize>> = {};
    for (const id of visibleIds) {
      map[id] = resolveEffectiveWidgetSize(id, state.widgets[id], layout);
    }
    return map;
  }, [visibleIds, state.widgets, layout]);

  // Partition cards into smart balanced masonry bands when not dragging in Customize mode
  const bands = useMemo(
    () => planSmartBentoLayout(visibleIds, state, layout),
    [visibleIds, state, layout]
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const activeId = active.id as InsightsWidgetId;
    const overId = over.id as InsightsWidgetId;

    // Build complete order preserving hidden/quiet items seamlessly
    const baseOrder = [...layout.order];
    for (const id of INSIGHTS_WIDGET_IDS) {
      if (!baseOrder.includes(id)) baseOrder.push(id);
    }
    const oldIndex = baseOrder.indexOf(activeId);
    const newIndex = baseOrder.indexOf(overId);
    if (oldIndex < 0 || newIndex < 0) return;
    const nextOrder = arrayMove(baseOrder, oldIndex, newIndex);
    onLayoutChange({
      ...layout,
      mode: "custom",
      order: nextOrder,
    });
  }

  function handleCycleSize(id: InsightsWidgetId, nextSize: InsightsWidgetSize) {
    onLayoutChange({
      ...layout,
      sizes: { ...layout.sizes, [id]: nextSize },
    });
  }

  function handleTogglePin(id: InsightsWidgetId) {
    const isPinned = layout.pinned.includes(id);
    const pinned = isPinned ? layout.pinned.filter((p) => p !== id) : [...layout.pinned, id];
    const hidden = layout.hidden.filter((h) => h !== id);
    onLayoutChange({ ...layout, pinned, hidden });
  }

  function handleHideWidget(id: InsightsWidgetId) {
    const hidden = layout.hidden.includes(id) ? layout.hidden : [...layout.hidden, id];
    const pinned = layout.pinned.filter((p) => p !== id);
    onLayoutChange({ ...layout, pinned, hidden });
  }

  function handleUnhideWidget(id: InsightsWidgetId) {
    onLayoutChange({
      ...layout,
      hidden: layout.hidden.filter((h) => h !== id),
    });
  }

  function handleApplyPreset(preset: InsightsPresetId) {
    onLayoutChange(applyInsightsPreset(preset, permittedIds));
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Studio Customization Toolbar (only visible while Customize mode is active) */}
      {editingLayout ? (
        <section
          aria-label="Customize layout"
          className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <SlidersHorizontal className="size-3.5" aria-hidden />
                <span>Layout mode:</span>
              </span>
              <div className="inline-flex rounded-full bg-[var(--color-field)] p-1">
                <button
                  type="button"
                  onClick={() => onLayoutChange({ ...layout, mode: "smart" })}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
                    layout.mode === "smart"
                      ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Sparkles className="size-3" aria-hidden />
                  <span>{t("insightsHub.modeSmart")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLayoutChange({ ...layout, mode: "custom" })}
                  className={cn(
                    "inline-flex h-8 items-center rounded-full px-3 text-xs font-semibold transition-colors",
                    layout.mode === "custom"
                      ? "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)]"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t("insightsHub.modeCustom")}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {savedFlash && !layoutDirty ? <SavedToast /> : null}
              {layoutDirty ? (
                <div className="hidden md:block">
                  <DirtyPill
                    label={t("insightsHub.unsavedLayout")}
                    saving={layoutSaving}
                    onDiscard={onDiscardLayout}
                    onSave={onSaveLayout}
                  />
                </div>
              ) : null}
              <button
                type="button"
                onClick={onResetLayout}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--color-border-subtle)] px-3.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-[var(--color-field)] hover:text-foreground"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                <span>{t("insightsHub.resetDefault")}</span>
              </button>
            </div>
          </div>

          {/* Role Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">{t("insightsHub.presetsLabel")}:</span>
            {INSIGHTS_PRESET_IDS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className="inline-flex h-8 items-center rounded-full border border-[var(--color-border-subtle)] bg-[var(--color-field)] px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
              >
                {t(`insightsHub.preset.${preset}` as Parameters<typeof t>[0])}
              </button>
            ))}
          </div>

          {/* Hidden cards restore strip */}
          {hiddenIds.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border-subtle)] pt-3">
              <span className="text-xs font-medium text-muted-foreground">{t("insightsHub.hiddenModules")}:</span>
              {hiddenIds.map((hid) => (
                <button
                  key={hid}
                  type="button"
                  onClick={() => handleUnhideWidget(hid)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-[var(--color-border-subtle)] px-3 text-xs font-medium text-foreground hover:bg-[var(--color-field)]"
                >
                  <Eye className="size-3" aria-hidden />
                  <span>{INSIGHTS_WIDGET_REGISTRY[hid].shortTitle}</span>
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : layoutDirty || (savedFlash && !layoutDirty) ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {savedFlash && !layoutDirty ? <SavedToast /> : null}
          {layoutDirty ? (
            <div className="hidden md:block">
              <DirtyPill
                label={t("insightsHub.unsavedLayout")}
                saving={layoutSaving}
                onDiscard={onDiscardLayout}
                onSave={onSaveLayout}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Responsive Balanced Bento Grid */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={sortableIds} strategy={rectSortingStrategy}>
          {editingLayout ? (
            <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
              {visibleIds.map((widgetId) => {
                const size = effectiveSizeById[widgetId] ?? INSIGHTS_WIDGET_REGISTRY[widgetId].defaultSize;
                const cardLoading = loadingAll || refreshingWidgets.has(widgetId);
                return (
                  <InsightCardShell
                    key={widgetId}
                    widgetId={widgetId}
                    size={size}
                    signal={signalsById[widgetId]}
                    pinned={layout.pinned.includes(widgetId)}
                    editingLayout
                    refreshing={refreshingWidgets.has(widgetId)}
                    loading={cardLoading}
                    highlighted={highlightedWidgetId === widgetId}
                    searchQuery={searchQuery}
                    matchedItems={matchedItemsByWidget[widgetId]}
                    useGridSpan
                    onRefreshWidget={onRefreshWidget}
                    onInspectWidget={onInspectWidget}
                    onCycleSize={handleCycleSize}
                    onTogglePin={handleTogglePin}
                    onHideWidget={handleHideWidget}
                  >
                    <WidgetBody
                      widgetId={widgetId}
                      result={state.widgets[widgetId]}
                      size={size}
                      searchQuery={searchQuery}
                      loading={cardLoading}
                      onRetry={() => onRefreshWidget(widgetId)}
                      onInspect={() => onInspectWidget(widgetId)}
                    />
                  </InsightCardShell>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {bands.map((band, bandIdx) => {
                if (band.kind === "wide") {
                  const size = "wide";
                  const cardLoading = loadingAll || refreshingWidgets.has(band.id);
                  return (
                    <div key={`band-${bandIdx}-${band.id}`} className="w-full">
                      <InsightCardShell
                        widgetId={band.id}
                        size={size}
                        signal={signalsById[band.id]}
                        pinned={layout.pinned.includes(band.id)}
                        editingLayout={false}
                        refreshing={refreshingWidgets.has(band.id)}
                        loading={cardLoading}
                        highlighted={highlightedWidgetId === band.id}
                        searchQuery={searchQuery}
                        matchedItems={matchedItemsByWidget[band.id]}
                        useGridSpan={false}
                        onRefreshWidget={onRefreshWidget}
                        onInspectWidget={onInspectWidget}
                        onCycleSize={handleCycleSize}
                        onTogglePin={handleTogglePin}
                        onHideWidget={handleHideWidget}
                      >
                        <WidgetBody
                          widgetId={band.id}
                          result={state.widgets[band.id]}
                          size={size}
                          searchQuery={searchQuery}
                          loading={cardLoading}
                          onRetry={() => onRefreshWidget(band.id)}
                          onInspect={() => onInspectWidget(band.id)}
                        />
                      </InsightCardShell>
                    </div>
                  );
                }

                if (band.kind === "mixed") {
                  return (
                    <div key={`band-mixed-${bandIdx}`} className="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
                      {band.ids.map((widgetId) => {
                        const size = effectiveSizeById[widgetId] ?? INSIGHTS_WIDGET_REGISTRY[widgetId].defaultSize;
                        const cardLoading = loadingAll || refreshingWidgets.has(widgetId);
                        return (
                          <InsightCardShell
                            key={widgetId}
                            widgetId={widgetId}
                            size={size}
                            signal={signalsById[widgetId]}
                            pinned={layout.pinned.includes(widgetId)}
                            editingLayout={false}
                            refreshing={refreshingWidgets.has(widgetId)}
                            loading={cardLoading}
                            highlighted={highlightedWidgetId === widgetId}
                            searchQuery={searchQuery}
                            matchedItems={matchedItemsByWidget[widgetId]}
                            useGridSpan
                            onRefreshWidget={onRefreshWidget}
                            onInspectWidget={onInspectWidget}
                            onCycleSize={handleCycleSize}
                            onTogglePin={handleTogglePin}
                            onHideWidget={handleHideWidget}
                          >
                            <WidgetBody
                              widgetId={widgetId}
                              result={state.widgets[widgetId]}
                              size={size}
                              searchQuery={searchQuery}
                              loading={cardLoading}
                              onRetry={() => onRefreshWidget(widgetId)}
                              onInspect={() => onInspectWidget(widgetId)}
                            />
                          </InsightCardShell>
                        );
                      })}
                    </div>
                  );
                }

                return (
                  <div
                    key={`band-cols-${bandIdx}`}
                    className={cn(
                      "grid grid-cols-1 items-start gap-4",
                      band.cols === 3 ? "md:grid-cols-2 xl:grid-cols-3" : "lg:grid-cols-2"
                    )}
                  >
                    {band.columns.map((colIds, colIdx) => (
                      <div key={`col-${colIdx}`} className="flex min-w-0 flex-col gap-4">
                        {colIds.map((widgetId) => {
                          const size = effectiveSizeById[widgetId] ?? INSIGHTS_WIDGET_REGISTRY[widgetId].defaultSize;
                          const cardLoading = loadingAll || refreshingWidgets.has(widgetId);
                          return (
                            <InsightCardShell
                              key={widgetId}
                              widgetId={widgetId}
                              size={size}
                              signal={signalsById[widgetId]}
                              pinned={layout.pinned.includes(widgetId)}
                              editingLayout={false}
                              refreshing={refreshingWidgets.has(widgetId)}
                              loading={cardLoading}
                              highlighted={highlightedWidgetId === widgetId}
                              searchQuery={searchQuery}
                              matchedItems={matchedItemsByWidget[widgetId]}
                              useGridSpan={false}
                              onRefreshWidget={onRefreshWidget}
                              onInspectWidget={onInspectWidget}
                              onCycleSize={handleCycleSize}
                              onTogglePin={handleTogglePin}
                              onHideWidget={handleHideWidget}
                            >
                              <WidgetBody
                                widgetId={widgetId}
                                result={state.widgets[widgetId]}
                                size={size}
                                searchQuery={searchQuery}
                                loading={cardLoading}
                                onRetry={() => onRefreshWidget(widgetId)}
                                onInspect={() => onInspectWidget(widgetId)}
                              />
                            </InsightCardShell>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </SortableContext>
      </DndContext>

      {layoutDirty ? (
        <MobileSaveBar
          label={t("insightsHub.unsavedLayout")}
          saving={layoutSaving}
          onDiscard={onDiscardLayout}
          onSave={onSaveLayout}
        />
      ) : null}
    </div>
  );
}
