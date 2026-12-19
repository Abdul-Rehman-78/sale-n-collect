import { describe, expect, it } from "vitest";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { rectsOverlap } from "./grid-engine";
import { parseSkeletonFootprint, sanitizeDashboardLayout, toSkeletonFootprint } from "./layout-schema";
import { buildPresetLayout, DASHBOARD_PRESETS, resolveSmartDefaultPreset } from "./presets";
import { DASHBOARD_PRESET_IDS } from "./types";
import { extractRequiredSlices } from "./widget-registry";

const ALL_CAPS: InsightsHubCapabilities = {
  canViewInsights: true,
  canAskAi: true,
  canGenerateReport: true,
  canViewDashboard: true,
  canViewSales: true,
  canRetryFbr: true,
  canViewPurchases: true,
  canViewCollectionsOverview: true,
  canViewReceivables: true,
  canViewCollections: true,
  canViewBankRec: true,
  canViewWhatsAppBilling: true,
  canViewWhatsAppInbox: true,
  canViewEmailCenter: true,
  canViewEmailBilling: true,
  canViewEmailInbox: true,
  canViewUsage: true,
  canViewUsers: true,
  canViewInventory: true,
  canViewApprovals: true,
  canViewSalesImports: true,
  canViewPurchaseImports: true,
};

const COLLECTIONS_ONLY_CAPS: InsightsHubCapabilities = {
  ...ALL_CAPS,
  canViewSales: false,
  canViewPurchases: false,
  canViewBankRec: false,
  canViewWhatsAppBilling: false,
  canViewWhatsAppInbox: false,
};

describe("dashboard presets & layout schema", () => {
  it("builds every preset with zero overlaps inside 12 columns", () => {
    for (const presetId of DASHBOARD_PRESET_IDS) {
      const layout = buildPresetLayout(presetId, ALL_CAPS);
      expect(layout.items.length).toBeGreaterThanOrEqual(5);
      for (let i = 0; i < layout.items.length; i++) {
        const a = layout.items[i];
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w).toBeLessThanOrEqual(12);
        for (let j = i + 1; j < layout.items.length; j++) {
          expect(rectsOverlap(a, layout.items[j])).toBe(false);
        }
      }
    }
  });

  it("prunes unpermitted widgets and uses fallback substitutions cleanly", () => {
    const noCollections: InsightsHubCapabilities = {
      ...ALL_CAPS,
      canViewCollections: false,
      canViewCollectionsOverview: false,
      canViewReceivables: false,
      canViewBankRec: false,
    };
    const exec = buildPresetLayout("executive", noCollections);
    expect(exec.items.some((i) => i.widgetId === "collections-outstanding")).toBe(false);
    expect(exec.items.some((i) => i.widgetId === "sales-top-customers")).toBe(true);
  });

  it("extracts minimal demand-driven slices per preset", () => {
    const salesLayout = buildPresetLayout("sales", ALL_CAPS);
    const salesSlices = extractRequiredSlices(salesLayout.items);
    expect(salesSlices).toContain("sales");
    expect(salesSlices).not.toContain("collections");
    expect(salesSlices).not.toContain("purchases");

    const collectionsLayout = buildPresetLayout("collections", ALL_CAPS);
    const colSlices = extractRequiredSlices(collectionsLayout.items);
    expect(colSlices).toContain("collections");
    expect(colSlices).toContain("recurring");
    expect(colSlices).not.toContain("purchases");
    expect(colSlices).not.toContain("sales");
  });

  it("auto-selects collections preset when user only has collections", () => {
    expect(resolveSmartDefaultPreset(COLLECTIONS_ONLY_CAPS)).toBe("collections");
    expect(resolveSmartDefaultPreset(ALL_CAPS)).toBe("executive");
    expect(DASHBOARD_PRESETS.collections.isAvailable(COLLECTIONS_ONLY_CAPS)).toBe(true);
  });

  it("sanitizes corrupted, overlapping, or unauthorized saved layouts safely", () => {
    const dirty = {
      version: 1,
      presetId: "executive",
      customized: true,
      items: [
        { id: "1", widgetId: "sales-revenue-kpi", x: 0, y: 0, w: 12, h: 1 }, // out-of-bounds size
        { id: "2", widgetId: "sales-revenue-kpi", x: 0, y: 0, w: 3, h: 2 }, // duplicate widget
        { id: "3", widgetId: "purchases-spend-kpi", x: 0, y: 0, w: 4, h: 2 }, // overlapping + forbidden below
      ],
    };
    const sanitized = sanitizeDashboardLayout(dirty, { ...ALL_CAPS, canViewPurchases: false });
    expect(sanitized.items).toHaveLength(1);
    expect(sanitized.items[0]).toMatchObject({ widgetId: "sales-revenue-kpi", w: 6, h: 2, x: 0, y: 0 });
  });

  it("recovers cleanly from malformed payload to default preset", () => {
    const recovered = sanitizeDashboardLayout("not-a-layout", ALL_CAPS);
    expect(recovered.presetId).toBe("executive");
    expect(recovered.items.length).toBeGreaterThan(0);
  });

  it("round-trips skeleton footprint safely", () => {
    const layout = buildPresetLayout("collections", ALL_CAPS);
    const footprint = toSkeletonFootprint(layout.items);
    const parsed = parseSkeletonFootprint(JSON.stringify(footprint));
    expect(parsed).toEqual(footprint);
    expect(parseSkeletonFootprint("{bad json")).toBeNull();
  });
});
