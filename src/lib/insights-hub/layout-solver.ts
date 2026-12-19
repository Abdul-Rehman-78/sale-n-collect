import {
  estimateWidgetVisualWeight,
  resolveEffectiveWidgetSize,
} from "./registry";
import type { InsightsHubState, InsightsLayoutPreference, InsightsWidgetId } from "./types";

export type BentoBand =
  | { kind: "wide"; id: InsightsWidgetId }
  | { kind: "columns"; cols: 2 | 3; columns: InsightsWidgetId[][] }
  | { kind: "mixed"; ids: InsightsWidgetId[] };

const WIDE_PROMOTION_ORDER: readonly InsightsWidgetId[] = [
  "activity",
  "storage",
  "sales-fbr",
  "whatsapp",
  "collections",
  "bank-rec",
  "purchases",
];

function packBalancedColumns(
  ids: readonly InsightsWidgetId[],
  colCount: 2 | 3,
  state: InsightsHubState
): { columns: InsightsWidgetId[][]; heights: number[]; imbalance: number } {
  const columns: InsightsWidgetId[][] = Array.from({ length: Math.min(colCount, ids.length) }, () => []);
  const heights = new Array<number>(columns.length).fill(0);

  for (const id of ids) {
    let bestIdx = 0;
    for (let i = 1; i < heights.length; i++) {
      if (heights[i] < heights[bestIdx]) bestIdx = i;
    }
    columns[bestIdx].push(id);
    heights[bestIdx] += estimateWidgetVisualWeight(id, state.widgets[id]);
  }

  const maxH = Math.max(...heights);
  const minH = Math.min(...heights);
  return { columns, heights, imbalance: maxH - minH };
}

/**
 * Plans content-responsive bento bands so view-mode columns stay balanced without
 * orphan grid gaps or empty whitespace under odd-count card runs.
 */
export function planSmartBentoLayout(
  visibleIds: readonly InsightsWidgetId[],
  state: InsightsHubState,
  layout: Pick<InsightsLayoutPreference, "sizes">
): BentoBand[] {
  const sizeById = new Map<InsightsWidgetId, "compact" | "standard" | "wide">();
  for (const id of visibleIds) {
    sizeById.set(id, resolveEffectiveWidgetSize(id, state.widgets[id], layout));
  }

  const out: BentoBand[] = [];
  let buffer: InsightsWidgetId[] = [];

  const flushStandardRun = (run: InsightsWidgetId[]) => {
    if (run.length === 1) {
      out.push({ kind: "wide", id: run[0] });
      return;
    }

    const base = packBalancedColumns(run, 2, state);
    if (run.length >= 3 && run.length % 2 === 1 && base.imbalance > 150) {
      // Check whether promoting one unpinned wide-friendly card reduces imbalance significantly
      const candidates = WIDE_PROMOTION_ORDER.filter(
        (id) => run.includes(id) && !layout.sizes[id]
      );
      let bestPromote: { id: InsightsWidgetId; remaining: BentoBand; newImbalance: number } | null = null;
      for (const candidate of candidates) {
        const rest = run.filter((id) => id !== candidate);
        const packed = packBalancedColumns(rest, 2, state);
        if (
          base.imbalance - packed.imbalance >= 80 &&
          (!bestPromote || packed.imbalance < bestPromote.newImbalance)
        ) {
          bestPromote = {
            id: candidate,
            remaining: { kind: "columns", cols: 2, columns: packed.columns },
            newImbalance: packed.imbalance,
          };
        }
      }

      if (bestPromote) {
        // Preserve relative order around promoted card if it came first or last
        if (run[0] === bestPromote.id) {
          out.push({ kind: "wide", id: bestPromote.id });
          out.push(bestPromote.remaining);
        } else {
          out.push(bestPromote.remaining);
          out.push({ kind: "wide", id: bestPromote.id });
        }
        return;
      }
    }

    out.push({ kind: "columns", cols: 2, columns: base.columns });
  };

  const flushCompactRun = (run: InsightsWidgetId[]) => {
    if (run.length === 1) {
      out.push({ kind: "wide", id: run[0] });
      return;
    }
    if (run.length === 2) {
      out.push({ kind: "columns", cols: 2, columns: [[run[0]], [run[1]]] });
      return;
    }
    const packed = packBalancedColumns(run, 3, state);
    out.push({ kind: "columns", cols: 3, columns: packed.columns });
  };

  const flushBuffer = () => {
    if (buffer.length === 0) return;
    const kinds = new Set(buffer.map((id) => sizeById.get(id) ?? "standard"));
    if (kinds.size === 1) {
      const kind = sizeById.get(buffer[0]) ?? "standard";
      if (kind === "compact") {
        flushCompactRun(buffer);
      } else {
        flushStandardRun(buffer);
      }
    } else {
      out.push({ kind: "mixed", ids: [...buffer] });
    }
    buffer = [];
  };

  for (const id of visibleIds) {
    if (sizeById.get(id) === "wide") {
      flushBuffer();
      out.push({ kind: "wide", id });
    } else {
      buffer.push(id);
    }
  }
  flushBuffer();
  return out;
}
