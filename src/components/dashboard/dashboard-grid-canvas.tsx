"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { motion, MotionConfig } from "framer-motion";
import { useI18n } from "@/components/language-provider";
import {
  clampGridItem,
  computeGridRowCount,
  deriveSizeTier,
  moveGridItem,
  projectLayoutToColumns,
  resizeGridItem,
  sortGridItemsByPosition,
} from "@/lib/dashboard/grid-engine";
import {
  DASHBOARD_GRID_COLS,
  DASHBOARD_GRID_GAP,
  DASHBOARD_ROW_HEIGHT,
  DASHBOARD_TABLET_COLS,
  type DashboardGridItem,
  type DashboardSizeTier,
  type DashboardWidgetId,
  type DashboardWidgetTone,
} from "@/lib/dashboard/types";
import { DASHBOARD_WIDGET_REGISTRY } from "@/lib/dashboard/widget-registry";
import { cn } from "@/lib/utils";
import { WidgetFrame } from "./widget-frame";
import "./dashboard-grid.css";

type InteractionState =
  | {
      kind: "drag";
      id: string;
      pointerId: number;
      startClientX: number;
      startClientY: number;
      originX: number;
      originY: number;
      w: number;
      h: number;
      colStep: number;
      rowStep: number;
      pixelDx: number;
      pixelDy: number;
      ghostX: number;
      ghostY: number;
      baseItems: DashboardGridItem[];
    }
  | {
      kind: "resize";
      id: string;
      pointerId: number;
      startClientX: number;
      startClientY: number;
      originX: number;
      originY: number;
      originW: number;
      originH: number;
      colStep: number;
      rowStep: number;
      ghostW: number;
      ghostH: number;
      baseItems: DashboardGridItem[];
    };

export type DashboardGridCanvasProps = {
  items: DashboardGridItem[];
  editing: boolean;
  highlightedWidgetId: DashboardWidgetId | null;
  onCommitItems: (nextItems: DashboardGridItem[]) => void;
  onRemoveWidget: (id: string) => void;
  onMobileMove: (id: string, direction: "up" | "down") => void;
  onRetryWidget?: (widgetId: DashboardWidgetId) => void;
  resolveTone?: (
    widgetId: DashboardWidgetId,
  ) => DashboardWidgetTone | undefined;
  renderWidget: (
    item: DashboardGridItem,
    ctx: { tier: DashboardSizeTier; isMobile: boolean },
  ) => ReactNode;
};

const SPRING_LAYOUT = {
  type: "spring" as const,
  stiffness: 420,
  damping: 36,
  bounce: 0,
};

type GridLayoutMode = "desktop" | "tablet" | "mobile";

function subscribeToBreakpoints(onChange: () => void) {
  const queries = [
    window.matchMedia("(min-width: 1024px)"),
    window.matchMedia("(min-width: 768px)"),
  ];
  queries.forEach((q) => q.addEventListener("change", onChange));
  return () =>
    queries.forEach((q) => q.removeEventListener("change", onChange));
}

function getLayoutMode(): GridLayoutMode {
  if (window.matchMedia("(min-width: 1024px)").matches) return "desktop";
  if (window.matchMedia("(min-width: 768px)").matches) return "tablet";
  return "mobile";
}

/**
 * Only the layout for the current breakpoint is mounted. Mounting all three and hiding two with
 * `display: none` gave every chart a 0×0 container (Recharts width/height warnings) and tripled the work.
 */
function useGridLayoutMode(): GridLayoutMode {
  return useSyncExternalStore(
    subscribeToBreakpoints,
    getLayoutMode,
    () => "desktop",
  );
}

export function DashboardGridCanvas({
  items,
  editing,
  highlightedWidgetId,
  onCommitItems,
  onRemoveWidget,
  onMobileMove,
  onRetryWidget,
  resolveTone,
  renderWidget,
}: DashboardGridCanvasProps) {
  const { dir } = useI18n();
  const gridRef = useRef<HTMLDivElement>(null);

  const [interaction, setInteraction] = useState<InteractionState | null>(null);
  const [previewItems, setPreviewItems] = useState<DashboardGridItem[] | null>(
    null,
  );
  const previewItemsRef = useRef<DashboardGridItem[] | null>(null);
  const interactionRef = useRef<InteractionState | null>(null);

  const activeItems = previewItems ?? items;
  const layoutMode = useGridLayoutMode();

  const measureGridSteps = useCallback(() => {
    const el = gridRef.current;
    if (!el)
      return {
        colStep: 90,
        rowStep: DASHBOARD_ROW_HEIGHT + DASHBOARD_GRID_GAP,
      };
    const width = el.getBoundingClientRect().width;
    const colWidth =
      (width - DASHBOARD_GRID_GAP * (DASHBOARD_GRID_COLS - 1)) /
      DASHBOARD_GRID_COLS;
    return {
      colStep: colWidth + DASHBOARD_GRID_GAP,
      rowStep: DASHBOARD_ROW_HEIGHT + DASHBOARD_GRID_GAP,
    };
  }, []);

  const handleStartDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>, item: DashboardGridItem) => {
      if (!editing || e.button !== 0) return;
      e.preventDefault();
      const { colStep, rowStep } = measureGridSteps();
      const next: InteractionState = {
        kind: "drag",
        id: item.id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: item.x,
        originY: item.y,
        w: item.w,
        h: item.h,
        colStep,
        rowStep,
        pixelDx: 0,
        pixelDy: 0,
        ghostX: item.x,
        ghostY: item.y,
        baseItems: items,
      };
      interactionRef.current = next;
      previewItemsRef.current = items;
      setInteraction(next);
      setPreviewItems(items);
    },
    [editing, items, measureGridSteps],
  );

  const handleStartResize = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>, item: DashboardGridItem) => {
      if (!editing || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const { colStep, rowStep } = measureGridSteps();
      const next: InteractionState = {
        kind: "resize",
        id: item.id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: item.x,
        originY: item.y,
        originW: item.w,
        originH: item.h,
        colStep,
        rowStep,
        ghostW: item.w,
        ghostH: item.h,
        baseItems: items,
      };
      interactionRef.current = next;
      previewItemsRef.current = items;
      setInteraction(next);
      setPreviewItems(items);
    },
    [editing, items, measureGridSteps],
  );

  const isInteracting = interaction !== null;

  useEffect(() => {
    if (!isInteracting) return;
    const rtlMul = dir === "rtl" ? -1 : 1;

    const onPointerMove = (e: PointerEvent) => {
      const cur = interactionRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;

      const rawDx = e.clientX - cur.startClientX;
      const rawDy = e.clientY - cur.startClientY;
      const logicalDx = rawDx * rtlMul;

      if (cur.kind === "drag") {
        const deltaCols = Math.round(logicalDx / cur.colStep);
        const deltaRows = Math.round(rawDy / cur.rowStep);
        const targetX = Math.max(
          0,
          Math.min(DASHBOARD_GRID_COLS - cur.w, cur.originX + deltaCols),
        );
        const targetY = Math.max(0, cur.originY + deltaRows);

        const updated: InteractionState = {
          ...cur,
          pixelDx: rawDx,
          pixelDy: rawDy,
          ghostX: targetX,
          ghostY: targetY,
        };
        interactionRef.current = updated;
        setInteraction(updated);

        if (targetX !== cur.ghostX || targetY !== cur.ghostY) {
          const reflowed = moveGridItem(
            cur.baseItems,
            cur.id,
            targetX,
            targetY,
            DASHBOARD_GRID_COLS,
            true,
          );
          previewItemsRef.current = reflowed;
          setPreviewItems(reflowed);
        }
      } else {
        const meta = DASHBOARD_WIDGET_REGISTRY[cur.id as DashboardWidgetId];
        if (!meta) return;
        const deltaCols = Math.round(logicalDx / cur.colStep);
        const deltaRows = Math.round(rawDy / cur.rowStep);
        const maxAvailableW = Math.min(
          meta.bounds.maxW,
          DASHBOARD_GRID_COLS - cur.originX,
        );
        const targetW = Math.max(
          meta.bounds.minW,
          Math.min(maxAvailableW, cur.originW + deltaCols),
        );
        const targetH = Math.max(
          meta.bounds.minH,
          Math.min(meta.bounds.maxH, cur.originH + deltaRows),
        );

        if (targetW !== cur.ghostW || targetH !== cur.ghostH) {
          const updated: InteractionState = {
            ...cur,
            ghostW: targetW,
            ghostH: targetH,
          };
          interactionRef.current = updated;
          setInteraction(updated);

          const reflowed = resizeGridItem(
            cur.baseItems,
            cur.id,
            targetW,
            targetH,
            meta.bounds,
            DASHBOARD_GRID_COLS,
            true,
          );
          previewItemsRef.current = reflowed;
          setPreviewItems(reflowed);
        }
      }
    };

    const finish = (commit: boolean) => {
      const finalItems = previewItemsRef.current;
      interactionRef.current = null;
      previewItemsRef.current = null;
      setInteraction(null);
      setPreviewItems(null);
      if (commit && finalItems) {
        onCommitItems(finalItems);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (
        interactionRef.current &&
        e.pointerId === interactionRef.current.pointerId
      ) {
        finish(true);
      }
    };
    const onPointerCancel = () => finish(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish(false);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isInteracting, dir, onCommitItems]);

  const handleQuickResize = useCallback(
    (id: string, w: number, h: number) => {
      const meta = DASHBOARD_WIDGET_REGISTRY[id as DashboardWidgetId];
      if (!meta) return;
      onCommitItems(
        resizeGridItem(items, id, w, h, meta.bounds, DASHBOARD_GRID_COLS, true),
      );
    },
    [items, onCommitItems],
  );

  const handleKeyboardMove = useCallback(
    (id: string, dx: number, dy: number) => {
      const found = items.find((i) => i.id === id);
      if (!found) return;
      onCommitItems(
        moveGridItem(
          items,
          id,
          found.x + dx,
          found.y + dy,
          DASHBOARD_GRID_COLS,
          true,
        ),
      );
    },
    [items, onCommitItems],
  );

  const handleKeyboardResize = useCallback(
    (id: string, dw: number, dh: number) => {
      const found = items.find((i) => i.id === id);
      const meta = DASHBOARD_WIDGET_REGISTRY[id as DashboardWidgetId];
      if (!found || !meta) return;
      const target = clampGridItem(
        { ...found, w: found.w + dw, h: found.h + dh },
        meta.bounds,
        DASHBOARD_GRID_COLS,
      );
      onCommitItems(
        resizeGridItem(
          items,
          id,
          target.w,
          target.h,
          meta.bounds,
          DASHBOARD_GRID_COLS,
          true,
        ),
      );
    },
    [items, onCommitItems],
  );

  const totalRows = useMemo(
    () => Math.max(8, computeGridRowCount(activeItems) + (editing ? 2 : 0)),
    [activeItems, editing],
  );

  const tabletItems = useMemo(
    () => projectLayoutToColumns(items, DASHBOARD_TABLET_COLS),
    [items],
  );

  const mobileOrdered = useMemo(() => sortGridItemsByPosition(items), [items]);

  const guideCellCount = editing ? totalRows * DASHBOARD_GRID_COLS : 0;

  return (
    <MotionConfig reducedMotion="user">
      {/* Desktop 12-column grid (lg+) */}
      {layoutMode === "desktop" ? (
        <div className="dash-grid-root">
          {editing ? (
            <div className="dash-grid-guide" aria-hidden>
              {Array.from({ length: guideCellCount }, (_, idx) => (
                <div key={idx} className="dash-grid-guide-cell" />
              ))}
            </div>
          ) : null}

          <div ref={gridRef} className="dash-grid-12 relative z-10">
            {/* Ghost footprint shown during drag or corner resize */}
            {interaction ? (
              <div
                aria-hidden
                className="dash-grid-ghost"
                style={{
                  gridColumn:
                    interaction.kind === "drag"
                      ? `${interaction.ghostX + 1} / span ${interaction.w}`
                      : `${interaction.originX + 1} / span ${interaction.ghostW}`,
                  gridRow:
                    interaction.kind === "drag"
                      ? `${interaction.ghostY + 1} / span ${interaction.h}`
                      : `${interaction.originY + 1} / span ${interaction.ghostH}`,
                }}
              />
            ) : null}

            {activeItems.map((item) => {
              const isDragging =
                interaction?.kind === "drag" && interaction.id === item.id;
              const isResizing =
                interaction?.kind === "resize" && interaction.id === item.id;
              const tier = deriveSizeTier(item.w, item.h);

              // While dragging, anchor the lifted card at its starting grid track and move with pure GPU translate3d
              const gridStyle: CSSProperties = isDragging
                ? {
                    gridColumn: `${interaction.originX + 1} / span ${interaction.w}`,
                    gridRow: `${interaction.originY + 1} / span ${interaction.h}`,
                    transform: `translate3d(${interaction.pixelDx}px, ${interaction.pixelDy}px, 0) scale(1.02)`,
                    zIndex: 40,
                  }
                : {
                    gridColumn: `${item.x + 1} / span ${item.w}`,
                    gridRow: `${item.y + 1} / span ${item.h}`,
                  };

              return (
                <motion.div
                  key={item.id}
                  layout={!isDragging}
                  transition={SPRING_LAYOUT}
                  style={gridStyle}
                  className="min-h-0 min-w-0"
                >
                  <WidgetFrame
                    item={item}
                    toneOverride={resolveTone?.(item.widgetId)}
                    editing={editing}
                    isDragging={isDragging}
                    isResizing={isResizing}
                    isHighlighted={highlightedWidgetId === item.widgetId}
                    liveResizeDims={
                      isResizing
                        ? { w: interaction.ghostW, h: interaction.ghostH }
                        : null
                    }
                    onStartDrag={handleStartDrag}
                    onStartResize={handleStartResize}
                    onQuickResize={handleQuickResize}
                    onRemove={onRemoveWidget}
                    onKeyboardMove={handleKeyboardMove}
                    onKeyboardResize={handleKeyboardResize}
                    onRetry={() => onRetryWidget?.(item.widgetId)}
                  >
                    {renderWidget(item, { tier, isMobile: false })}
                  </WidgetFrame>
                </motion.div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Tablet 6-column projected grid (md..lg) */}
      {layoutMode === "tablet" ? (
        <div className="dash-grid-root">
          <div className="dash-grid-6">
            {tabletItems.map((item) => {
              const original = items.find((i) => i.id === item.id) ?? item;
              const tier = deriveSizeTier(original.w, original.h);
              return (
                <motion.div
                  key={item.id}
                  layout
                  transition={SPRING_LAYOUT}
                  style={{
                    gridColumn: `${item.x + 1} / span ${item.w}`,
                    gridRow: `${item.y + 1} / span ${item.h}`,
                  }}
                  className="min-h-0 min-w-0"
                >
                  <WidgetFrame
                    item={original}
                    toneOverride={resolveTone?.(item.widgetId)}
                    editing={editing}
                    isHighlighted={highlightedWidgetId === item.widgetId}
                    onQuickResize={handleQuickResize}
                    onRemove={onRemoveWidget}
                    onRetry={() => onRetryWidget?.(item.widgetId)}
                  >
                    {renderWidget(original, { tier, isMobile: false })}
                  </WidgetFrame>
                </motion.div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Mobile stacked & 2-up KPI phone layout (< md) */}
      {layoutMode === "mobile" ? (
        <div className="grid min-w-0 grid-cols-2 gap-2.5">
          {(() => {
            // Pair consecutive compact KPIs 2-up; promote any lone/trailing orphan KPI to full width so no half-row hole appears.
            const rawCompact = mobileOrdered.map((item) => {
              const meta = DASHBOARD_WIDGET_REGISTRY[item.widgetId];
              return (
                !editing &&
                meta.skeletonKind === "kpi-spark" &&
                item.h <= 2 &&
                item.w <= 4
              );
            });
            const compactFlags = [...rawCompact];
            let i = 0;
            while (i < compactFlags.length) {
              if (!compactFlags[i]) {
                i++;
                continue;
              }
              let end = i;
              while (end < compactFlags.length && compactFlags[end]) end++;
              if ((end - i) % 2 === 1) {
                compactFlags[end - 1] = false;
              }
              i = end;
            }

            return mobileOrdered.map((item, idx) => {
              const isCompactKpi = compactFlags[idx];
              return (
                <div
                  key={item.id}
                  className={cn(
                    "min-w-0",
                    isCompactKpi ? "col-span-1" : "col-span-2",
                  )}
                >
                  <WidgetFrame
                    item={item}
                    toneOverride={resolveTone?.(item.widgetId)}
                    editing={editing}
                    mobileMode
                    mobileCompact={isCompactKpi}
                    canMoveUp={idx > 0}
                    canMoveDown={idx < mobileOrdered.length - 1}
                    isHighlighted={highlightedWidgetId === item.widgetId}
                    onRemove={onRemoveWidget}
                    onMobileMove={onMobileMove}
                    onRetry={() => onRetryWidget?.(item.widgetId)}
                  >
                    {renderWidget(item, {
                      tier: isCompactKpi ? "compact" : "medium",
                      isMobile: true,
                    })}
                  </WidgetFrame>
                </div>
              );
            });
          })()}
        </div>
      ) : null}
    </MotionConfig>
  );
}
