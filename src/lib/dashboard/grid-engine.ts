import {
  DASHBOARD_GRID_COLS,
  type DashboardGridItem,
  type DashboardSizeTier,
  type DashboardWidgetBounds,
} from "./types";

export type GridRect = Pick<DashboardGridItem, "x" | "y" | "w" | "h">;

/** Axis-aligned bounding box overlap check in grid cells. */
export function rectsOverlap(a: GridRect, b: GridRect): boolean {
  if (a.x + a.w <= b.x || b.x + b.w <= a.x) return false;
  if (a.y + a.h <= b.y || b.y + b.h <= a.y) return false;
  return true;
}

/** Sort items in visual reading order (top-to-bottom, leading-to-trailing). */
export function sortGridItemsByPosition(items: readonly DashboardGridItem[]): DashboardGridItem[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
}

/** Clamp an item's dimensions and position within valid bounds and column count. */
export function clampGridItem(
  item: DashboardGridItem,
  bounds: DashboardWidgetBounds,
  cols: number = DASHBOARD_GRID_COLS
): DashboardGridItem {
  const maxAllowedW = Math.min(bounds.maxW, cols);
  const minAllowedW = Math.min(bounds.minW, maxAllowedW);
  const w = Math.max(minAllowedW, Math.min(maxAllowedW, Math.round(item.w)));
  const h = Math.max(bounds.minH, Math.min(bounds.maxH, Math.round(item.h)));
  const x = Math.max(0, Math.min(cols - w, Math.round(item.x)));
  const y = Math.max(0, Math.round(item.y));
  return { ...item, x, y, w, h };
}

/**
 * Resolves collisions deterministically after moving or resizing `anchorId`.
 * Displaced widgets move down below the anchor, cascading to any widgets under them.
 */
export function resolveCollisions(
  items: readonly DashboardGridItem[],
  anchorId: string,
  cols: number = DASHBOARD_GRID_COLS
): DashboardGridItem[] {
  const next = items.map((item) => ({
    ...item,
    x: Math.max(0, Math.min(cols - item.w, item.x)),
    y: Math.max(0, item.y),
  }));

  const byId = new Map(next.map((item) => [item.id, item]));
  const anchor = byId.get(anchorId);
  if (!anchor) return next;

  const queue: DashboardGridItem[] = [anchor];
  const maxIterations = Math.max(32, next.length * next.length * 4);
  let iterations = 0;

  while (queue.length > 0 && iterations < maxIterations) {
    iterations += 1;
    const current = queue.shift()!;
    const colliding = next
      .filter((other) => other.id !== current.id && rectsOverlap(current, other))
      .sort((a, b) => a.y - b.y || a.x - b.x);

    for (const other of colliding) {
      // Never push the actively dragged/resized anchor — push everything else around it
      if (other.id === anchorId) {
        current.y = other.y + other.h;
        queue.push(current);
        continue;
      }
      const nextY = current.y + current.h;
      if (other.y < nextY) {
        other.y = nextY;
        queue.push(other);
      }
    }
  }

  return next;
}

/**
 * Vertical compaction: moves every item as high as possible without overlapping
 * higher items, removing empty rows while preserving column positions & visual order.
 */
export function compactVertically(
  items: readonly DashboardGridItem[],
  cols: number = DASHBOARD_GRID_COLS,
  lockedId?: string
): DashboardGridItem[] {
  const ordered = sortGridItemsByPosition(items);
  const placed: DashboardGridItem[] = [];

  // Place locked item first if provided so the dragged/resized widget stays right where the user dropped it
  const locked = lockedId ? ordered.find((i) => i.id === lockedId) : undefined;
  if (locked) {
    placed.push({
      ...locked,
      x: Math.max(0, Math.min(cols - locked.w, locked.x)),
      y: Math.max(0, locked.y),
    });
  }

  for (const item of ordered) {
    if (locked && item.id === locked.id) continue;
    const candidate: DashboardGridItem = {
      ...item,
      x: Math.max(0, Math.min(cols - item.w, item.x)),
      y: Math.max(0, item.y),
    };

    // Pull upward row by row while unobstructed
    while (candidate.y > 0) {
      const test: GridRect = { ...candidate, y: candidate.y - 1 };
      if (placed.some((other) => rectsOverlap(test, other))) break;
      candidate.y -= 1;
    }

    // Safety push down if still overlapping a locked widget
    while (placed.some((other) => rectsOverlap(candidate, other))) {
      const blocker = placed.find((other) => rectsOverlap(candidate, other))!;
      candidate.y = blocker.y + blocker.h;
    }

    placed.push(candidate);
  }

  // Restore input order stability by ID map if needed, or reading order
  const placedMap = new Map(placed.map((i) => [i.id, i]));
  return items.map((orig) => placedMap.get(orig.id) ?? orig);
}

/** Move a widget to `(targetX, targetY)` with smooth collision push + vertical compaction. */
export function moveGridItem(
  items: readonly DashboardGridItem[],
  id: string,
  targetX: number,
  targetY: number,
  cols: number = DASHBOARD_GRID_COLS,
  compact: boolean = true
): DashboardGridItem[] {
  const existing = items.find((i) => i.id === id);
  if (!existing) return [...items];

  const clampedX = Math.max(0, Math.min(cols - existing.w, Math.round(targetX)));
  const clampedY = Math.max(0, Math.round(targetY));

  if (existing.x === clampedX && existing.y === clampedY) {
    return [...items];
  }

  const updated = items.map((item) =>
    item.id === id ? { ...item, x: clampedX, y: clampedY } : { ...item }
  );

  const resolved = resolveCollisions(updated, id, cols);
  return compact ? compactVertically(resolved, cols, id) : resolved;
}

/** Resize a widget to `(targetW, targetH)` within widget bounds, pushing colliding neighbors down. */
export function resizeGridItem(
  items: readonly DashboardGridItem[],
  id: string,
  targetW: number,
  targetH: number,
  bounds: DashboardWidgetBounds,
  cols: number = DASHBOARD_GRID_COLS,
  compact: boolean = true
): DashboardGridItem[] {
  const existing = items.find((i) => i.id === id);
  if (!existing) return [...items];

  const clamped = clampGridItem({ ...existing, w: targetW, h: targetH }, bounds, cols);
  if (
    existing.x === clamped.x &&
    existing.y === clamped.y &&
    existing.w === clamped.w &&
    existing.h === clamped.h
  ) {
    return [...items];
  }

  const updated = items.map((item) => (item.id === id ? clamped : { ...item }));
  const resolved = resolveCollisions(updated, id, cols);
  return compact ? compactVertically(resolved, cols, id) : resolved;
}

/** First-fit scanner: finds the highest, leading-most open rectangle `(x, y)` that fits `w × h`. */
export function findOpenSlot(
  items: readonly DashboardGridItem[],
  w: number,
  h: number,
  cols: number = DASHBOARD_GRID_COLS
): { x: number; y: number } {
  const safeW = Math.max(1, Math.min(cols, w));
  const safeH = Math.max(1, h);
  const maxY = items.reduce((acc, item) => Math.max(acc, item.y + item.h), 0);

  for (let y = 0; y <= maxY + 1; y++) {
    for (let x = 0; x <= cols - safeW; x++) {
      const candidate: GridRect = { x, y, w: safeW, h: safeH };
      if (!items.some((other) => rectsOverlap(candidate, other))) {
        return { x, y };
      }
    }
  }

  return { x: 0, y: maxY };
}

/** Total occupied row count (minimum 1). */
export function computeGridRowCount(items: readonly DashboardGridItem[]): number {
  return items.reduce((max, item) => Math.max(max, item.y + item.h), 0);
}

/**
 * Projects a 12-column layout into a smaller column count (e.g., 6-col tablet)
 * preserving top-to-bottom reading order and visual proportion without horizontal clipping.
 */
export function projectLayoutToColumns(
  items: readonly DashboardGridItem[],
  targetCols: number
): DashboardGridItem[] {
  if (targetCols >= DASHBOARD_GRID_COLS) {
    return sortGridItemsByPosition(items);
  }

  const ordered = sortGridItemsByPosition(items);
  const placed: DashboardGridItem[] = [];

  for (const item of ordered) {
    const scaledW =
      item.w >= 8
        ? targetCols
        : item.w >= 5
          ? Math.min(targetCols, Math.max(3, Math.round((item.w / DASHBOARD_GRID_COLS) * targetCols)))
          : Math.min(targetCols, Math.max(2, Math.round((item.w / DASHBOARD_GRID_COLS) * targetCols)));
    const slot = findOpenSlot(placed, scaledW, item.h, targetCols);
    placed.push({
      ...item,
      x: slot.x,
      y: slot.y,
      w: scaledW,
    });
  }

  return placed;
}

/** Semantic size tier derived from grid cell span, paired with CSS `@container` queries inside widgets. */
export function deriveSizeTier(w: number, h: number): DashboardSizeTier {
  if (w >= 6 && h >= 4) return "large";
  if (w >= 6 && h <= 3) return "wide";
  if (w <= 4 && h <= 2) return "compact";
  return "medium";
}

/** Reorder two items in 1D reading order (used for mobile thumb-friendly Move Up / Move Down). */
export function swapItemsInReadingOrder(
  items: readonly DashboardGridItem[],
  id: string,
  direction: "up" | "down",
  cols: number = DASHBOARD_GRID_COLS
): DashboardGridItem[] {
  const ordered = sortGridItemsByPosition(items);
  const index = ordered.findIndex((i) => i.id === id);
  if (index < 0) return [...items];

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= ordered.length) return [...items];

  const swapped = [...ordered];
  const [moved] = swapped.splice(index, 1);
  swapped.splice(targetIndex, 0, moved);

  // Re-pack into 12 columns in the new reading order
  const repacked: DashboardGridItem[] = [];
  for (const item of swapped) {
    const slot = findOpenSlot(repacked, item.w, item.h, cols);
    repacked.push({ ...item, x: slot.x, y: slot.y });
  }
  return repacked;
}
