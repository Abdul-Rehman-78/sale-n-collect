import {
  INSIGHTS_WIDGET_IDS,
  INSIGHTS_WIDGET_SIZES,
  type InsightsLayoutMode,
  type InsightsLayoutPreference,
  type InsightsPresetId,
  type InsightsWidgetId,
  type InsightsWidgetSize,
} from "./types";

export const INSIGHTS_LAYOUT_SETTING_PREFIX = "insights_hub_layout:";

const WIDGET_ID_SET = new Set<string>(INSIGHTS_WIDGET_IDS);
const SIZE_SET = new Set<string>(INSIGHTS_WIDGET_SIZES);

export const DEFAULT_INSIGHTS_LAYOUT: InsightsLayoutPreference = {
  mode: "smart",
  order: [...INSIGHTS_WIDGET_IDS],
  sizes: {},
  pinned: [],
  hidden: [],
};

export function insightsLayoutSettingKey(userId: string, tenantId: string): string {
  return `${INSIGHTS_LAYOUT_SETTING_PREFIX}${userId}:${tenantId}`;
}

function cleanWidgetIds(raw: unknown): InsightsWidgetId[] {
  if (!Array.isArray(raw)) return [];
  const out: InsightsWidgetId[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !WIDGET_ID_SET.has(item)) continue;
    const id = item as InsightsWidgetId;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export function sanitizeInsightsLayout(raw: unknown): InsightsLayoutPreference {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_INSIGHTS_LAYOUT, order: [...INSIGHTS_WIDGET_IDS], sizes: {}, pinned: [], hidden: [] };
  }
  const obj = raw as Record<string, unknown>;
  const mode: InsightsLayoutMode = obj.mode === "custom" ? "custom" : "smart";

  const order = cleanWidgetIds(obj.order);
  for (const id of INSIGHTS_WIDGET_IDS) {
    if (!order.includes(id)) order.push(id);
  }

  const pinned = cleanWidgetIds(obj.pinned);
  const pinnedSet = new Set(pinned);
  const hidden = cleanWidgetIds(obj.hidden).filter((id) => !pinnedSet.has(id));

  const sizes: Partial<Record<InsightsWidgetId, InsightsWidgetSize>> = {};
  if (obj.sizes && typeof obj.sizes === "object" && !Array.isArray(obj.sizes)) {
    for (const [key, val] of Object.entries(obj.sizes as Record<string, unknown>)) {
      if (WIDGET_ID_SET.has(key) && typeof val === "string" && SIZE_SET.has(val)) {
        sizes[key as InsightsWidgetId] = val as InsightsWidgetSize;
      }
    }
  }

  return { mode, order, sizes, pinned, hidden };
}

export function parseInsightsLayout(raw: string | null | undefined): InsightsLayoutPreference {
  if (!raw) return sanitizeInsightsLayout(null);
  try {
    return sanitizeInsightsLayout(JSON.parse(raw));
  } catch {
    return sanitizeInsightsLayout(null);
  }
}

export function isDefaultInsightsLayout(layout: InsightsLayoutPreference): boolean {
  if (layout.mode !== "smart") return false;
  if (layout.pinned.length > 0 || layout.hidden.length > 0) return false;
  if (Object.keys(layout.sizes).length > 0) return false;
  return INSIGHTS_WIDGET_IDS.every((id, index) => layout.order[index] === id);
}

const PRESET_ORDERS: Record<InsightsPresetId, InsightsWidgetId[]> = {
  everything: [...INSIGHTS_WIDGET_IDS],
  executive: ["sales-fbr", "collections", "bank-rec", "purchases", "operations", "storage", "activity", "whatsapp", "email"],
  cashflow: ["collections", "bank-rec", "sales-fbr", "purchases", "whatsapp", "email", "operations", "storage", "activity"],
  comms: ["whatsapp", "email", "collections", "sales-fbr", "activity", "bank-rec", "purchases", "storage", "operations"],
  workspace: ["storage", "activity", "operations", "email", "whatsapp", "sales-fbr", "purchases", "collections", "bank-rec"],
};

const PRESET_HIDDEN: Record<InsightsPresetId, InsightsWidgetId[]> = {
  everything: [],
  executive: ["whatsapp", "email"],
  cashflow: ["storage", "activity", "operations"],
  comms: ["purchases", "storage"],
  workspace: ["purchases", "collections", "bank-rec"],
};

export function applyInsightsPreset(
  preset: InsightsPresetId,
  permittedIds: readonly InsightsWidgetId[],
): InsightsLayoutPreference {
  if (preset === "everything") {
    return sanitizeInsightsLayout({
      mode: "smart",
      order: [...INSIGHTS_WIDGET_IDS],
      sizes: {},
      pinned: [],
      hidden: [],
    });
  }
  const permittedSet = new Set(permittedIds);
  const order = PRESET_ORDERS[preset].filter((id) => permittedSet.has(id));
  for (const id of INSIGHTS_WIDGET_IDS) {
    if (!order.includes(id)) order.push(id);
  }
  const hidden = PRESET_HIDDEN[preset].filter((id) => permittedSet.has(id));
  return {
    mode: "custom",
    order,
    sizes: {},
    pinned: [],
    hidden,
  };
}
