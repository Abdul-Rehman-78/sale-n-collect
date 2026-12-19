import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import type { RecurringOverviewSummary } from "@/lib/collections/recurring/types";
import type { DashboardPeriod, DashboardPeriodData } from "@/lib/dashboard-metrics";
import type {
  BankRecInsightData,
  CollectionsInsightData,
  OperationsInsightData,
  PurchasesInsightData,
  SalesFbrInsightData,
  WhatsAppInsightData,
} from "@/lib/insights-hub/types";

export const DASHBOARD_GRID_COLS = 12;
export const DASHBOARD_TABLET_COLS = 6;
export const DASHBOARD_ROW_HEIGHT = 76;
export const DASHBOARD_GRID_GAP = 16;
export const DASHBOARD_MAX_WIDGETS = 24;

export const DASHBOARD_WIDGET_IDS = [
  // Sales & FBR
  "sales-revenue-kpi",
  "sales-invoices-kpi",
  "sales-fbr-compliance",
  "sales-volume-chart",
  "sales-top-customers",
  "sales-recent-activity",
  // Collections & Cashflow
  "collections-cash-collected",
  "collections-outstanding",
  "collections-stage-trend",
  "collections-ageing",
  "collections-priority-followups",
  "collections-reminders-cta",
  "collections-bank-rec",
  // Purchases & Suppliers
  "purchases-spend-kpi",
  "purchases-payables-kpi",
  "purchases-spend-chart",
  "purchases-pipeline",
  "purchases-top-vendors",
  // Comms & Operations
  "comms-whatsapp-delivery",
  "ops-action-queue",
] as const;

export type DashboardWidgetId = (typeof DASHBOARD_WIDGET_IDS)[number];

export const DASHBOARD_PRESET_IDS = [
  "executive",
  "collections",
  "sales",
  "purchases",
] as const;

export type DashboardPresetId = (typeof DASHBOARD_PRESET_IDS)[number];

export const DASHBOARD_MODULE_GROUPS = [
  "sales",
  "collections",
  "purchases",
  "operations",
] as const;

export type DashboardModuleGroup = (typeof DASHBOARD_MODULE_GROUPS)[number];

export const DASHBOARD_DATA_SLICES = [
  "sales",
  "purchases",
  "collections",
  "recurring",
  "bank-rec",
  "whatsapp",
  "operations",
] as const;

export type DashboardDataSlice = (typeof DASHBOARD_DATA_SLICES)[number];

export type DashboardWidgetTone =
  | "white"
  | "lime"
  | "violet"
  | "ink"
  | "forest";

export type DashboardSkeletonKind =
  | "kpi-spark"
  | "bar-chart"
  | "ranked-list"
  | "ageing-bars"
  | "pipeline-steps"
  | "cta-card"
  | "queue-card";

export type DashboardSizeTier = "compact" | "medium" | "wide" | "large";

export type DashboardWidgetSizePreset = {
  code: "S" | "M" | "L" | "W";
  label: string;
  w: number;
  h: number;
};

export type DashboardWidgetBounds = {
  minW: number;
  maxW: number;
  minH: number;
  maxH: number;
};

export type DashboardGridItem = {
  /** Stable instance key inside the layout (usually equals widgetId). */
  id: string;
  widgetId: DashboardWidgetId;
  /** 0-indexed column position (0..11 on desktop). */
  x: number;
  /** 0-indexed row position (0..N). */
  y: number;
  /** Column span (minW..maxW). */
  w: number;
  /** Row span (minH..maxH). */
  h: number;
};

export type DashboardLayoutConfig = {
  version: 1;
  presetId: DashboardPresetId | null;
  customized: boolean;
  items: DashboardGridItem[];
};

export type DashboardLayoutSource = "personal" | "company" | "default";

export type DashboardLayoutMeta = {
  source: DashboardLayoutSource;
  hasPersonalOverride: boolean;
  hasCompanyDefault: boolean;
  canSaveCompanyDefault: boolean;
};

export type DashboardSkeletonFootprintItem = {
  widgetId?: DashboardWidgetId;
  x: number;
  y: number;
  w: number;
  h: number;
  skeletonKind: DashboardSkeletonKind;
  tone: DashboardWidgetTone;
};

export type DashboardSliceStatus<T> =
  | { status: "ok"; data: T }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "forbidden" };

export type DashboardSalesSliceData = {
  /** Exact home dashboard metrics snapshot for this period (preserves 1:1 numeric parity). */
  periodData: DashboardPeriodData;
  /** Enriched FBR + customer telemetry. */
  insight: SalesFbrInsightData;
  customerCount: number;
};

export type DashboardSliceDataMap = {
  sales: DashboardSalesSliceData;
  purchases: PurchasesInsightData;
  collections: CollectionsInsightData;
  recurring: RecurringOverviewSummary;
  "bank-rec": BankRecInsightData;
  whatsapp: WhatsAppInsightData;
  operations: OperationsInsightData;
};

export type DashboardSliceStateMap = {
  [K in DashboardDataSlice]?: DashboardSliceStatus<DashboardSliceDataMap[K]>;
};

export type DashboardInitialPayload = {
  period: DashboardPeriod;
  loadedAt: string;
  layout: DashboardLayoutConfig;
  layoutMeta: DashboardLayoutMeta;
  capabilities: InsightsHubCapabilities;
  slices: DashboardSliceStateMap;
  companyName: string;
};
