import { describe, expect, it } from "vitest";
import {
  applyInsightsPreset,
  DEFAULT_INSIGHTS_LAYOUT,
  insightsLayoutSettingKey,
  isDefaultInsightsLayout,
  parseInsightsLayout,
  sanitizeInsightsLayout,
} from "./layout-prefs";
import { INSIGHTS_WIDGET_IDS } from "./types";

describe("insights-hub layout-prefs", () => {
  it("builds stable user+tenant AppSetting key", () => {
    expect(insightsLayoutSettingKey("user-1", "tenant-9")).toBe("insights_hub_layout:user-1:tenant-9");
  });

  it("falls back safely on invalid or corrupt JSON", () => {
    expect(parseInsightsLayout(null)).toEqual(DEFAULT_INSIGHTS_LAYOUT);
    expect(parseInsightsLayout("{broken json")).toEqual(DEFAULT_INSIGHTS_LAYOUT);
    expect(parseInsightsLayout("[]")).toEqual(DEFAULT_INSIGHTS_LAYOUT);
    expect(isDefaultInsightsLayout(DEFAULT_INSIGHTS_LAYOUT)).toBe(true);
  });

  it("sanitizes unknown IDs, fills missing widgets, and ensures pinned items cannot stay hidden", () => {
    const cleaned = sanitizeInsightsLayout({
      mode: "custom",
      order: ["storage", "bogus-id", "sales-fbr", "storage"],
      sizes: { storage: "wide", "sales-fbr": "giant", bogus: "compact" },
      pinned: ["storage", "nope"],
      hidden: ["storage", "email"],
    });

    expect(cleaned.mode).toBe("custom");
    expect(cleaned.order.slice(0, 2)).toEqual(["storage", "sales-fbr"]);
    expect(cleaned.order).toHaveLength(INSIGHTS_WIDGET_IDS.length);
    expect(cleaned.sizes).toEqual({ storage: "wide" });
    expect(cleaned.pinned).toEqual(["storage"]);
    expect(cleaned.hidden).toEqual(["email"]);
    expect(isDefaultInsightsLayout(cleaned)).toBe(false);
  });

  it("applies role presets scoped to permitted IDs", () => {
    const permitted = ["sales-fbr", "collections", "storage", "email"] as const;
    const cash = applyInsightsPreset("cashflow", permitted);
    expect(cash.mode).toBe("custom");
    expect(cash.order.slice(0, 3)).toEqual(["collections", "sales-fbr", "email"]);
    expect(cash.hidden).toEqual(["storage"]);

    const all = applyInsightsPreset("everything", permitted);
    expect(isDefaultInsightsLayout(all)).toBe(true);
  });
});
