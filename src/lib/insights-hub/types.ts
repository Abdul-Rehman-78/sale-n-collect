import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import type { ActivityDailyChartPoint, ActivityUserSummaryRow } from "@/lib/activity/aggregate";
import type { BankStatementDashboard } from "@/lib/bank-statement/dashboard";
import type { BillingLogRow, BillingLogStats } from "@/lib/collections/whatsapp-billing/types";
import type { EmailBillingLogRow, EmailDailyUsage } from "@/lib/collections/email-billing/types";
import type { OverviewAgeingBucket } from "@/lib/collections/receivable-filters";
import type { ActivityRow } from "@/lib/email-center/activity/list";
import type { ConnectionHealth } from "@/lib/email-center/contracts";
import type { QuotaMode } from "@/lib/email-center/quota/policy";
import type { QuotaLaneUsage } from "@/lib/email-center/quota/quota-store";
import type { CompanyStorageSummary } from "@/lib/storage-quota/types";
import type { ReceivableStatus } from "@/types/database";

export const INSIGHTS_RANGE_PRESETS = ["7d", "30d", "quarter", "fy"] as const;
export type InsightsRangePreset = (typeof INSIGHTS_RANGE_PRESETS)[number];

export const INSIGHTS_DOMAINS = ["finance", "cashflow", "comms", "workspace", "operations"] as const;
export type InsightsDomainId = (typeof INSIGHTS_DOMAINS)[number];

export const INSIGHTS_WIDGET_IDS = [
  "sales-fbr",
  "purchases",
  "collections",
  "bank-rec",
  "whatsapp",
  "email",
  "storage",
  "activity",
  "operations",
] as const;
export type InsightsWidgetId = (typeof INSIGHTS_WIDGET_IDS)[number];

export const INSIGHTS_WIDGET_SIZES = ["compact", "standard", "wide"] as const;
export type InsightsWidgetSize = (typeof INSIGHTS_WIDGET_SIZES)[number];

export type InsightsLayoutMode = "smart" | "custom";

export const INSIGHTS_PRESET_IDS = [
  "everything",
  "executive",
  "cashflow",
  "comms",
  "workspace",
] as const;
export type InsightsPresetId = (typeof INSIGHTS_PRESET_IDS)[number];

export type InsightsLayoutPreference = {
  mode: InsightsLayoutMode;
  order: InsightsWidgetId[];
  sizes: Partial<Record<InsightsWidgetId, InsightsWidgetSize>>;
  pinned: InsightsWidgetId[];
  hidden: InsightsWidgetId[];
};

export type InsightsRangeBounds = {
  preset: InsightsRangePreset;
  label: string;
  compareLabel: string;
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  today: string;
  activityFrom: string;
  activityTo: string;
  activityPrevFrom: string;
  activityPrevTo: string;
};

export type InsightsAttentionItem = {
  id: string;
  widgetId: InsightsWidgetId;
  severity: "danger" | "warning" | "info";
  title: string;
  detail: string;
  metric: string;
  ctaLabel: string;
  href: string;
};

export type SalesFbrInsightData = {
  grossSales: number;
  prevSales: number;
  salesDeltaPct: number | null;
  invoiceCount: number;
  avgInvoice: number;
  fiscalizedRate: number;
  fiscalizedCount: number;
  eligibleCount: number;
  pendingFbrCount: number;
  failedFbrCount: number;
  chart: Array<{ label: string; value: number }>;
  sparkline: Array<{ value: number }>;
  topCustomers: Array<{ id: string; name: string; amount: number; sharePct: number }>;
  topFailedInvoices: Array<{
    id: string;
    number: string;
    date: string;
    partyName: string;
    code: string;
    message: string;
    href: string;
  }>;
  recentInvoices: Array<{
    id: string;
    number: string;
    date: string;
    partyName: string;
    amount: number;
    status: string;
    fbrStatus: string;
    href: string;
  }>;
};

export type PurchasesInsightData = {
  netSpend: number;
  prevSpend: number;
  spendDeltaPct: number | null;
  poCommittedCount: number;
  poCommittedValue: number;
  openPoCount: number;
  openPoValue: number;
  grnCount: number;
  piCount: number;
  payableAmount: number;
  overdueCount: number;
  overdueAmount: number;
  chart: Array<{ label: string; value: number }>;
  sparkline: Array<{ value: number }>;
  pipeline: Array<{ stage: string; label: string; count: number; value: number }>;
  topVendors: Array<{ id: string; name: string; amount: number; sharePct: number; openPos: number }>;
};

export type CollectionsInsightData = {
  asOf: string;
  billedTotal: number;
  totalOutstanding: number;
  openCount: number;
  collectedOverall: number;
  collectedInPeriod: number;
  overdueAmount: number;
  overdueCount: number;
  overdueShare: number;
  dueSoonAmount: number;
  dueSoonCount: number;
  sentThisMonth: number;
  avgDaysToCollect: number | null;
  ageing: Array<{ bucket: OverviewAgeingBucket; label: string; amount: number; count: number }>;
  stages: Array<{ status: ReceivableStatus; label: string; color: string; amount: number; count: number }>;
  stageTrendRows: Array<{ date: string; status: ReceivableStatus; amount: number }>;
  priorityReceivables: Array<{
    id: string;
    referenceNo: string;
    partyName: string;
    contactPhone: string;
    status: ReceivableStatus;
    outstanding: number;
    dueDate: string | null;
    daysOverdue: number;
  }>;
  bankCredits: {
    creditCount: number;
    creditAmount: number;
    recordedAmount: number;
    unmatchedCount: number;
    unmatchedAmount: number;
  };
};

export type BankRecInsightData = {
  today: string;
  dashboard: BankStatementDashboard;
  pipeline: {
    uploaded: number;
    read: number;
    needsReview: number;
    reviewRows: number;
    applied: number;
    appliedRows: number;
    failedAttempts: number;
  };
  coverageGapDays: number;
  latestPeriodEnd: string | null;
  firstReviewSlug: string | null;
  firstReviewFileName: string | null;
  firstReviewRowCount: number;
  recentStatements: Array<{
    id: string;
    fileName: string;
    slug: string;
    status: string;
    rowCount: number;
    totalCredits: number;
    totalDebits: number;
    periodFrom: string | null;
    periodTo: string | null;
    reconciliationPass: boolean | null;
  }>;
};

export type WhatsAppInsightData = {
  stats: BillingLogStats;
  recentLogs: BillingLogRow[];
  inbox: {
    available: boolean;
    openConversations: number;
    unreadCount: number;
    needsHumanCount: number;
    handoffPreviews: Array<{
      id: string;
      name: string;
      recipient: string;
      preview: string;
      lastMessageAt: string | null;
    }>;
  };
};

export type EmailInsightData = {
  centerAvailable: boolean;
  billingAvailable: boolean;
  activeSendKey: string;
  activeRouteHealth: ConnectionHealth | "managed_ready" | "not_configured";
  totals: {
    total: number;
    outbound: number;
    inbound: number;
    deliveredOrSent: number;
    failed: number;
    queued: number;
  };
  allowance: {
    mode: QuotaMode;
    timezone: string;
    resetsAt: string;
    pooled: QuotaLaneUsage | null;
    lanes: QuotaLaneUsage[];
  } | null;
  billingUsage: EmailDailyUsage | null;
  billingSummary: {
    sentToday: number;
    failed: number;
    amountReminded: number;
    total: number;
  } | null;
  recentActivity: ActivityRow[];
  recentBillingLogs: EmailBillingLogRow[];
};

export type StorageInsightData = CompanyStorageSummary;

export type ActivityInsightData = {
  fromDay: string;
  toDay: string;
  kpis: {
    totalActiveSeconds: number;
    activeUsersCount: number;
    avgActiveSecondsPerUser: number;
  };
  prevKpis: {
    totalActiveSeconds: number;
    activeUsersCount: number;
    avgActiveSecondsPerUser: number;
  };
  dailySeries: ActivityDailyChartPoint[];
  topUsers: ActivityUserSummaryRow[];
  seats: {
    planName: string | null;
    activeMembers: number;
    pendingInvites: number;
    usedSeats: number;
    effectiveLimit: number | null;
  } | null;
};

export type OperationsInsightData = {
  inventory: {
    enabled: boolean;
    totalItems: number;
    trackedItems: number;
    lowStockCount: number;
    outOfStockCount: number;
    missingHsCount: number;
    syncPaused: boolean;
    pendingSyncCount: number;
    alerts: Array<{
      id: string;
      name: string;
      sku: string;
      qty: number;
      hsCode: string;
    }>;
  };
  approvals: {
    enabled: boolean;
    waitingOnYou: number;
    yourRequestsOpen: number;
    approved30: number;
    rejected30: number;
  };
  imports: {
    salesEnabled: boolean;
    purchasesEnabled: boolean;
    salesNeedsReview: number;
    salesFailed: number;
    purchaseNeedsReview: number;
    purchaseFailed: number;
    recentPending: Array<{
      id: string;
      module: "sale" | "purchase";
      fileName: string;
      documentType: string;
      status: string;
      createdAt: string;
      href: string;
    }>;
  };
};

export type WidgetResult<T> =
  | { status: "ok"; data: T }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "forbidden" };

export type InsightsWidgetDataMap = {
  "sales-fbr": WidgetResult<SalesFbrInsightData>;
  purchases: WidgetResult<PurchasesInsightData>;
  collections: WidgetResult<CollectionsInsightData>;
  "bank-rec": WidgetResult<BankRecInsightData>;
  whatsapp: WidgetResult<WhatsAppInsightData>;
  email: WidgetResult<EmailInsightData>;
  storage: WidgetResult<StorageInsightData>;
  activity: WidgetResult<ActivityInsightData>;
  operations: WidgetResult<OperationsInsightData>;
};

export type InsightsHubState = {
  range: InsightsRangeBounds;
  loadedAt: string;
  capabilities: InsightsHubCapabilities;
  widgets: InsightsWidgetDataMap;
};

export type InsightsHubTier2Response = {
  range: InsightsRangeBounds;
  loadedAt: string;
  widgets: Partial<InsightsWidgetDataMap>;
};

export type InsightsInspectDetail =
  | { widgetId: "sales-fbr"; failedInvoices: SalesFbrInsightData["topFailedInvoices"]; recentInvoices: SalesFbrInsightData["recentInvoices"] }
  | { widgetId: "purchases"; topVendors: PurchasesInsightData["topVendors"]; pipeline: PurchasesInsightData["pipeline"] }
  | { widgetId: "collections"; priorityReceivables: CollectionsInsightData["priorityReceivables"]; ageing: CollectionsInsightData["ageing"] }
  | { widgetId: "bank-rec"; statements: BankRecInsightData["recentStatements"]; topClients: BankStatementDashboard["topClients"] }
  | { widgetId: "whatsapp"; logs: BillingLogRow[]; stats: BillingLogStats }
  | { widgetId: "email"; activity: ActivityRow[]; billingLogs: EmailBillingLogRow[] }
  | { widgetId: "storage"; summary: CompanyStorageSummary }
  | { widgetId: "activity"; users: ActivityUserSummaryRow[]; fromDay: string; toDay: string }
  | { widgetId: "operations"; inventoryAlerts: OperationsInsightData["inventory"]["alerts"]; pendingImports: OperationsInsightData["imports"]["recentPending"] };
