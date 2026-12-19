import { z } from "zod";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { clampGridItem, compactVertically, resolveCollisions } from "./grid-engine";
import { buildPresetLayout, resolveSmartDefaultPreset } from "./presets";
import {
  DASHBOARD_GRID_COLS,
  DASHBOARD_MAX_WIDGETS,
  DASHBOARD_PRESET_IDS,
  DASHBOARD_WIDGET_IDS,
  type DashboardGridItem,
  type DashboardLayoutConfig,
  type DashboardSkeletonFootprintItem,
  type DashboardWidgetId,
} from "./types";
import { DASHBOARD_WIDGET_REGISTRY, isDashboardWidgetPermitted } from "./widget-registry";

export const DASHBOARD_PERSONAL_LAYOUT_PREFIX = "home_dashboard_layout:";
export const DASHBOARD_COMPANY_DEFAULT_LAYOUT_KEY = "home_dashboard_default_layout";
export const DASHBOARD_SKELETON_STORAGE_KEY = "jadeedx-dash-skeleton-v1";

export function personalDashboardLayoutKey(userId: string, tenantId: string): string {
  return `${DASHBOARD_PERSONAL_LAYOUT_PREFIX}${userId}:${tenantId}`;
}

const widgetIdSchema = z.enum(DASHBOARD_WIDGET_IDS);
const presetIdSchema = z.enum(DASHBOARD_PRESET_IDS);

export const dashboardGridItemSchema = z.object({
  id: z.string().min(1).max(80),
  widgetId: widgetIdSchema,
  x: z.number().int().min(0).max(DASHBOARD_GRID_COLS - 1),
  y: z.number().int().min(0).max(200),
  w: z.number().int().min(1).max(DASHBOARD_GRID_COLS),
  h: z.number().int().min(1).max(12),
});

export const dashboardLayoutSchema = z.object({
  version: z.literal(1),
  presetId: presetIdSchema.nullable(),
  customized: z.boolean(),
  items: z.array(dashboardGridItemSchema).max(DASHBOARD_MAX_WIDGETS),
});

/**
 * Validates, clamps, permission-prunes, deduplicates, and collision-resolves any raw layout input.
 * Always produces a safe, renderable layout — falling back to the user's smart default preset
 * if input is missing, invalid, or empty after permission filtering.
 */
export function sanitizeDashboardLayout(
  raw: unknown,
  caps: InsightsHubCapabilities
): DashboardLayoutConfig {
  const parsed = dashboardLayoutSchema.safeParse(raw);
  if (!parsed.success) {
    return buildPresetLayout(resolveSmartDefaultPreset(caps), caps);
  }

  const seenWidgetIds = new Set<DashboardWidgetId>();
  let cleaned: DashboardGridItem[] = [];

  for (const item of parsed.data.items) {
    if (!isDashboardWidgetPermitted(item.widgetId, caps)) continue;
    if (seenWidgetIds.has(item.widgetId)) continue;
    seenWidgetIds.add(item.widgetId);

    const meta = DASHBOARD_WIDGET_REGISTRY[item.widgetId];
    const clamped = clampGridItem(
      { ...item, id: item.widgetId },
      meta.bounds,
      DASHBOARD_GRID_COLS
    );
    cleaned.push(clamped);
    // Resolve overlaps one item at a time
    cleaned = resolveCollisions(cleaned, clamped.id, DASHBOARD_GRID_COLS);
  }

  if (cleaned.length === 0) {
    return buildPresetLayout(resolveSmartDefaultPreset(caps), caps);
  }

  return {
    version: 1,
    presetId: parsed.data.presetId,
    customized: parsed.data.customized,
    items: compactVertically(cleaned, DASHBOARD_GRID_COLS),
  };
}

export function parseStoredDashboardLayout(
  rawJson: string | null | undefined,
  caps: InsightsHubCapabilities
): DashboardLayoutConfig | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson);
    const result = dashboardLayoutSchema.safeParse(parsed);
    if (!result.success) return null;
    return sanitizeDashboardLayout(result.data, caps);
  } catch {
    return null;
  }
}

export function areLayoutsEqual(a: DashboardLayoutConfig, b: DashboardLayoutConfig): boolean {
  if (a.presetId !== b.presetId || a.customized !== b.customized) return false;
  if (a.items.length !== b.items.length) return false;
  for (let i = 0; i < a.items.length; i++) {
    const x = a.items[i];
    const y = b.items[i];
    if (
      x.id !== y.id ||
      x.widgetId !== y.widgetId ||
      x.x !== y.x ||
      x.y !== y.y ||
      x.w !== y.w ||
      x.h !== y.h
    ) {
      return false;
    }
  }
  return true;
}

/** Extracts minimal non-sensitive geometry for instant layout-matched route skeletons. */
export function toSkeletonFootprint(
  items: readonly DashboardGridItem[]
): DashboardSkeletonFootprintItem[] {
  return items.map((item) => {
    const meta = DASHBOARD_WIDGET_REGISTRY[item.widgetId];
    return {
      widgetId: item.widgetId,
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
      skeletonKind: meta?.skeletonKind ?? "kpi-spark",
      tone: meta?.tone ?? "white",
    };
  });
}

const VALID_WIDGET_ID_SET = new Set<string>(DASHBOARD_WIDGET_IDS);

export function parseSkeletonFootprint(raw: string | null): DashboardSkeletonFootprintItem[] | null {
  if (!raw) return null;
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || arr.length === 0 || arr.length > DASHBOARD_MAX_WIDGETS) return null;
    const valid: DashboardSkeletonFootprintItem[] = [];
    for (const entry of arr) {
      if (
        !entry ||
        typeof entry !== "object" ||
        typeof entry.x !== "number" ||
        typeof entry.y !== "number" ||
        typeof entry.w !== "number" ||
        typeof entry.h !== "number"
      ) {
        return null;
      }
      const parsedWidgetId =
        typeof entry.widgetId === "string" && VALID_WIDGET_ID_SET.has(entry.widgetId)
          ? (entry.widgetId as DashboardWidgetId)
          : undefined;
      valid.push({
        widgetId: parsedWidgetId,
        x: Math.max(0, Math.min(11, Math.round(entry.x))),
        y: Math.max(0, Math.min(40, Math.round(entry.y))),
        w: Math.max(2, Math.min(12, Math.round(entry.w))),
        h: Math.max(2, Math.min(6, Math.round(entry.h))),
        skeletonKind: entry.skeletonKind ?? "kpi-spark",
        tone: entry.tone ?? "white",
      });
    }
    return valid;
  } catch {
    return null;
  }
}
