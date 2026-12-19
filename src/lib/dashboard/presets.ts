import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { compactVertically } from "./grid-engine";
import {
  DASHBOARD_GRID_COLS,
  type DashboardGridItem,
  type DashboardLayoutConfig,
  type DashboardPresetId,
  type DashboardWidgetId,
} from "./types";
import { isDashboardWidgetPermitted } from "./widget-registry";

type PresetBlueprintSlot = {
  widgetId: DashboardWidgetId;
  /** Optional substitute widget when the primary widget's module is disabled for this tenant. */
  fallbackWidgetId?: DashboardWidgetId;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type DashboardPresetMeta = {
  id: DashboardPresetId;
  titleKey: string;
  defaultTitle: string;
  descriptionKey: string;
  defaultDescription: string;
  accentTone: "lime" | "forest" | "violet" | "ink";
  /** Minimum permission needed for this preset to appear in the Preset Switcher. */
  isAvailable: (caps: InsightsHubCapabilities) => boolean;
  slots: readonly PresetBlueprintSlot[];
};

export const DASHBOARD_PRESETS: Record<DashboardPresetId, DashboardPresetMeta> = {
  executive: {
    id: "executive",
    titleKey: "dashboard.preset.executive.title",
    defaultTitle: "Executive Overview",
    descriptionKey: "dashboard.preset.executive.desc",
    defaultDescription: "Balanced view across sales, FBR compliance, purchases, and cashflow.",
    accentTone: "lime",
    isAvailable: (caps) => caps.canViewDashboard || caps.canViewSales,
    slots: [
      { widgetId: "sales-revenue-kpi", x: 0, y: 0, w: 3, h: 2 },
      { widgetId: "sales-invoices-kpi", x: 3, y: 0, w: 3, h: 2 },
      {
        widgetId: "purchases-spend-kpi",
        fallbackWidgetId: "collections-cash-collected",
        x: 6,
        y: 0,
        w: 3,
        h: 2,
      },
      { widgetId: "sales-fbr-compliance", x: 9, y: 0, w: 3, h: 2 },
      { widgetId: "sales-volume-chart", x: 0, y: 2, w: 8, h: 4 },
      { widgetId: "sales-recent-activity", x: 8, y: 2, w: 4, h: 4 },
      {
        widgetId: "collections-outstanding",
        fallbackWidgetId: "sales-top-customers",
        x: 0,
        y: 6,
        w: 4,
        h: 3,
      },
      {
        widgetId: "purchases-pipeline",
        fallbackWidgetId: "sales-top-customers",
        x: 4,
        y: 6,
        w: 4,
        h: 3,
      },
      { widgetId: "ops-action-queue", x: 8, y: 6, w: 4, h: 3 },
    ],
  },

  collections: {
    id: "collections",
    titleKey: "dashboard.preset.collections.title",
    defaultTitle: "Collections",
    descriptionKey: "dashboard.preset.collections.desc",
    defaultDescription: "Receivables recovery, ageing risk, follow-ups, WhatsApp delivery, and reminders.",
    accentTone: "forest",
    isAvailable: (caps) => caps.canViewCollections,
    slots: [
      { widgetId: "collections-cash-collected", x: 0, y: 0, w: 4, h: 2 },
      { widgetId: "collections-outstanding", x: 4, y: 0, w: 4, h: 2 },
      { widgetId: "collections-reminders-cta", x: 8, y: 0, w: 4, h: 2 },
      { widgetId: "collections-stage-trend", x: 0, y: 2, w: 7, h: 4 },
      { widgetId: "collections-priority-followups", x: 7, y: 2, w: 5, h: 4 },
      { widgetId: "collections-ageing", x: 0, y: 6, w: 6, h: 3 },
      {
        widgetId: "comms-whatsapp-delivery",
        fallbackWidgetId: "ops-action-queue",
        x: 6,
        y: 6,
        w: 6,
        h: 3,
      },
    ],
  },

  sales: {
    id: "sales",
    titleKey: "dashboard.preset.sales.title",
    defaultTitle: "Sales & FBR Focus",
    descriptionKey: "dashboard.preset.sales.desc",
    defaultDescription: "Revenue by period, top customers, invoice flow, and PRAL compliance.",
    accentTone: "ink",
    isAvailable: (caps) => caps.canViewSales || caps.canViewDashboard,
    slots: [
      { widgetId: "sales-revenue-kpi", x: 0, y: 0, w: 4, h: 2 },
      { widgetId: "sales-invoices-kpi", x: 4, y: 0, w: 4, h: 2 },
      { widgetId: "sales-fbr-compliance", x: 8, y: 0, w: 4, h: 2 },
      { widgetId: "sales-volume-chart", x: 0, y: 2, w: 8, h: 4 },
      { widgetId: "sales-top-customers", x: 8, y: 2, w: 4, h: 4 },
      { widgetId: "sales-recent-activity", x: 0, y: 6, w: 6, h: 3 },
      { widgetId: "ops-action-queue", x: 6, y: 6, w: 6, h: 3 },
    ],
  },

  purchases: {
    id: "purchases",
    titleKey: "dashboard.preset.purchases.title",
    defaultTitle: "Purchases & Vendors",
    descriptionKey: "dashboard.preset.purchases.desc",
    defaultDescription: "Net PI spend, supplier payables, PO-to-PI pipeline, and vendor share.",
    accentTone: "violet",
    isAvailable: (caps) => caps.canViewPurchases,
    slots: [
      { widgetId: "purchases-spend-kpi", x: 0, y: 0, w: 6, h: 2 },
      { widgetId: "purchases-payables-kpi", x: 6, y: 0, w: 6, h: 2 },
      { widgetId: "purchases-spend-chart", x: 0, y: 2, w: 7, h: 4 },
      { widgetId: "purchases-top-vendors", x: 7, y: 2, w: 5, h: 4 },
      { widgetId: "purchases-pipeline", x: 0, y: 6, w: 8, h: 3 },
      { widgetId: "ops-action-queue", x: 8, y: 6, w: 4, h: 3 },
    ],
  },
};

export function listAvailableDashboardPresets(caps: InsightsHubCapabilities): DashboardPresetMeta[] {
  return Object.values(DASHBOARD_PRESETS).filter((preset) => preset.isAvailable(caps));
}

export function resolveSmartDefaultPreset(caps: InsightsHubCapabilities): DashboardPresetId {
  if (caps.canViewSales || caps.canViewDashboard) {
    // If a user only has Collections (no Sales/Purchases), start them on Collections directly
    if (!caps.canViewSales && !caps.canViewPurchases && caps.canViewCollections) {
      return "collections";
    }
    return "executive";
  }
  if (caps.canViewCollections) return "collections";
  if (caps.canViewPurchases) return "purchases";
  return "executive";
}

export function buildPresetLayout(
  presetId: DashboardPresetId,
  caps: InsightsHubCapabilities
): DashboardLayoutConfig {
  const preset = DASHBOARD_PRESETS[presetId] ?? DASHBOARD_PRESETS.executive;
  const seen = new Set<DashboardWidgetId>();
  const items: DashboardGridItem[] = [];

  for (const slot of preset.slots) {
    let chosen: DashboardWidgetId | null = null;
    if (isDashboardWidgetPermitted(slot.widgetId, caps) && !seen.has(slot.widgetId)) {
      chosen = slot.widgetId;
    } else if (
      slot.fallbackWidgetId &&
      isDashboardWidgetPermitted(slot.fallbackWidgetId, caps) &&
      !seen.has(slot.fallbackWidgetId)
    ) {
      chosen = slot.fallbackWidgetId;
    }

    if (!chosen) continue;
    seen.add(chosen);
    items.push({
      id: chosen,
      widgetId: chosen,
      x: slot.x,
      y: slot.y,
      w: slot.w,
      h: slot.h,
    });
  }

  return {
    version: 1,
    presetId: preset.id,
    customized: false,
    items: compactVertically(items, DASHBOARD_GRID_COLS),
  };
}
