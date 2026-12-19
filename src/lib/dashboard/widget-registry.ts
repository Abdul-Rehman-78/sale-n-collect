import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type {
  DashboardDataSlice,
  DashboardGridItem,
  DashboardModuleGroup,
  DashboardSkeletonKind,
  DashboardWidgetBounds,
  DashboardWidgetId,
  DashboardWidgetSizePreset,
  DashboardWidgetTone,
} from "./types";

export type DashboardWidgetMeta = {
  id: DashboardWidgetId;
  module: DashboardModuleGroup;
  titleKey: MessageKey | string;
  defaultTitle: string;
  descriptionKey: MessageKey | string;
  defaultDescription: string;
  dataSlices: readonly DashboardDataSlice[];
  tone: DashboardWidgetTone;
  skeletonKind: DashboardSkeletonKind;
  defaultSize: { w: number; h: number };
  bounds: DashboardWidgetBounds;
  sizePresets: readonly DashboardWidgetSizePreset[];
  sourceHref: string;
  keywords: readonly string[];
  isPermitted: (caps: InsightsHubCapabilities) => boolean;
};

const allowSales = (caps: InsightsHubCapabilities) => caps.canViewSales || caps.canViewDashboard;
const allowPurchases = (caps: InsightsHubCapabilities) => caps.canViewPurchases;
const allowCollections = (caps: InsightsHubCapabilities) => caps.canViewCollections;
const allowBankRec = (caps: InsightsHubCapabilities) => caps.canViewBankRec;
const allowWhatsApp = (caps: InsightsHubCapabilities) =>
  caps.canViewWhatsAppBilling || caps.canViewWhatsAppInbox;
const allowOps = (caps: InsightsHubCapabilities) =>
  caps.canViewDashboard ||
  caps.canViewInventory ||
  caps.canViewApprovals ||
  caps.canViewSalesImports ||
  caps.canViewPurchaseImports;

export const DASHBOARD_WIDGET_REGISTRY: Record<DashboardWidgetId, DashboardWidgetMeta> = {
  // ── Sales & FBR ──────────────────────────────────────────────────────────
  "sales-revenue-kpi": {
    id: "sales-revenue-kpi",
    module: "sales",
    titleKey: "dashboard.widget.salesRevenue.title",
    defaultTitle: "Sales Revenue",
    descriptionKey: "dashboard.widget.salesRevenue.desc",
    defaultDescription: "Gross posted sales, period growth, and trend sparkline.",
    dataSlices: ["sales"],
    tone: "lime",
    skeletonKind: "kpi-spark",
    defaultSize: { w: 3, h: 2 },
    bounds: { minW: 3, maxW: 6, minH: 2, maxH: 3 },
    sizePresets: [
      { code: "S", label: "Compact", w: 3, h: 2 },
      { code: "M", label: "Medium", w: 4, h: 2 },
      { code: "W", label: "Wide", w: 6, h: 2 },
    ],
    sourceHref: "/docs/sale_invoice",
    keywords: ["sales", "revenue", "income", "pkr", "invoice", "sparkline"],
    isPermitted: allowSales,
  },
  "sales-invoices-kpi": {
    id: "sales-invoices-kpi",
    module: "sales",
    titleKey: "dashboard.widget.salesInvoices.title",
    defaultTitle: "Invoices & Avg Value",
    descriptionKey: "dashboard.widget.salesInvoices.desc",
    defaultDescription: "Posted invoice count, customer base, and average invoice value.",
    dataSlices: ["sales"],
    tone: "white",
    skeletonKind: "kpi-spark",
    defaultSize: { w: 3, h: 2 },
    bounds: { minW: 3, maxW: 6, minH: 2, maxH: 3 },
    sizePresets: [
      { code: "S", label: "Compact", w: 3, h: 2 },
      { code: "M", label: "Medium", w: 4, h: 2 },
      { code: "W", label: "Wide", w: 6, h: 2 },
    ],
    sourceHref: "/docs/sale_invoice",
    keywords: ["invoices", "count", "customers", "average", "ticket"],
    isPermitted: allowSales,
  },
  "sales-fbr-compliance": {
    id: "sales-fbr-compliance",
    module: "sales",
    titleKey: "dashboard.widget.fbrCompliance.title",
    defaultTitle: "FBR Fiscalization",
    descriptionKey: "dashboard.widget.fbrCompliance.desc",
    defaultDescription: "Fiscalized ratio, pending FBR backlog, and recent PRAL rejections.",
    dataSlices: ["sales"],
    tone: "ink",
    skeletonKind: "kpi-spark",
    defaultSize: { w: 3, h: 2 },
    bounds: { minW: 3, maxW: 6, minH: 2, maxH: 4 },
    sizePresets: [
      { code: "S", label: "Compact", w: 3, h: 2 },
      { code: "M", label: "Medium", w: 4, h: 2 },
      { code: "L", label: "Detailed", w: 6, h: 3 },
      { code: "W", label: "Queue", w: 6, h: 4 },
    ],
    sourceHref: "/docs/sale_invoice",
    keywords: ["fbr", "pral", "tax", "pending", "failed", "compliance", "fiscalize"],
    isPermitted: allowSales,
  },
  "sales-volume-chart": {
    id: "sales-volume-chart",
    module: "sales",
    titleKey: "dashboard.widget.salesChart.title",
    defaultTitle: "Sales Overview",
    descriptionKey: "dashboard.widget.salesChart.desc",
    defaultDescription: "Revenue bar chart by day, week, or month.",
    dataSlices: ["sales"],
    tone: "white",
    skeletonKind: "bar-chart",
    defaultSize: { w: 8, h: 4 },
    bounds: { minW: 5, maxW: 12, minH: 3, maxH: 5 },
    sizePresets: [
      { code: "M", label: "Half", w: 6, h: 3 },
      { code: "L", label: "Large", w: 8, h: 4 },
      { code: "W", label: "Full width", w: 12, h: 4 },
    ],
    sourceHref: "/docs/sale_invoice",
    keywords: ["chart", "bar", "sales", "graph", "trend", "monthly"],
    isPermitted: allowSales,
  },
  "sales-top-customers": {
    id: "sales-top-customers",
    module: "sales",
    titleKey: "dashboard.widget.topCustomers.title",
    defaultTitle: "Top Customers",
    descriptionKey: "dashboard.widget.topCustomers.desc",
    defaultDescription: "Highest-billing customers with revenue share bars.",
    dataSlices: ["sales"],
    tone: "white",
    skeletonKind: "ranked-list",
    defaultSize: { w: 4, h: 4 },
    bounds: { minW: 3, maxW: 8, minH: 3, maxH: 5 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 3 },
      { code: "M", label: "Tall", w: 4, h: 4 },
      { code: "L", label: "Wide", w: 6, h: 4 },
    ],
    sourceHref: "/maintain/clients",
    keywords: ["customers", "buyers", "top", "leaderboard", "revenue share"],
    isPermitted: allowSales,
  },
  "sales-recent-activity": {
    id: "sales-recent-activity",
    module: "sales",
    titleKey: "dashboard.widget.recentActivity.title",
    defaultTitle: "Recent Documents",
    descriptionKey: "dashboard.widget.recentActivity.desc",
    defaultDescription: "Latest posted invoices and bills with quick document links.",
    dataSlices: ["sales"],
    tone: "white",
    skeletonKind: "ranked-list",
    defaultSize: { w: 4, h: 4 },
    bounds: { minW: 4, maxW: 8, minH: 3, maxH: 5 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 3 },
      { code: "M", label: "Tall", w: 4, h: 4 },
      { code: "L", label: "Wide", w: 6, h: 3 },
      { code: "W", label: "Expanded", w: 6, h: 4 },
    ],
    sourceHref: "/docs/sale_invoice",
    keywords: ["recent", "activity", "documents", "transactions", "feed"],
    isPermitted: allowSales,
  },

  // ── Collections & Cashflow ───────────────────────────────────────────────
  "collections-cash-collected": {
    id: "collections-cash-collected",
    module: "collections",
    titleKey: "dashboard.widget.cashCollected.title",
    defaultTitle: "Cash Collected",
    descriptionKey: "dashboard.widget.cashCollected.desc",
    defaultDescription: "Approved receivable payments and average days to collect.",
    dataSlices: ["collections"],
    tone: "lime",
    skeletonKind: "kpi-spark",
    defaultSize: { w: 4, h: 2 },
    bounds: { minW: 3, maxW: 6, minH: 2, maxH: 3 },
    sizePresets: [
      { code: "S", label: "Compact", w: 3, h: 2 },
      { code: "M", label: "Medium", w: 4, h: 2 },
      { code: "W", label: "Wide", w: 6, h: 2 },
    ],
    sourceHref: "/collections/receivables",
    keywords: ["collections", "cash", "collected", "payments", "recovery"],
    isPermitted: allowCollections,
  },
  "collections-outstanding": {
    id: "collections-outstanding",
    module: "collections",
    titleKey: "dashboard.widget.outstanding.title",
    defaultTitle: "Outstanding & Overdue",
    descriptionKey: "dashboard.widget.outstanding.desc",
    defaultDescription: "Total open receivables, overdue risk share, and due-soon balance.",
    dataSlices: ["collections"],
    tone: "ink",
    skeletonKind: "kpi-spark",
    defaultSize: { w: 4, h: 2 },
    bounds: { minW: 3, maxW: 6, minH: 2, maxH: 3 },
    sizePresets: [
      { code: "S", label: "Compact", w: 3, h: 2 },
      { code: "M", label: "Medium", w: 4, h: 2 },
      { code: "L", label: "Card", w: 4, h: 3 },
      { code: "W", label: "Wide", w: 6, h: 2 },
    ],
    sourceHref: "/collections/receivables?open=1",
    keywords: ["outstanding", "overdue", "receivables", "pending cash", "baqaya"],
    isPermitted: allowCollections,
  },
  "collections-stage-trend": {
    id: "collections-stage-trend",
    module: "collections",
    titleKey: "dashboard.widget.collectionTrend.title",
    defaultTitle: "Collection Stage Trend",
    descriptionKey: "dashboard.widget.collectionTrend.desc",
    defaultDescription: "Receivable balances by collection stage.",
    dataSlices: ["collections"],
    tone: "white",
    skeletonKind: "bar-chart",
    defaultSize: { w: 7, h: 4 },
    bounds: { minW: 5, maxW: 12, minH: 3, maxH: 5 },
    sizePresets: [
      { code: "M", label: "Half", w: 6, h: 3 },
      { code: "L", label: "Large", w: 7, h: 4 },
      { code: "W", label: "Full width", w: 12, h: 4 },
    ],
    sourceHref: "/collections/receivables",
    keywords: ["collections", "stage", "trend", "chart", "receivables"],
    isPermitted: allowCollections,
  },
  "collections-ageing": {
    id: "collections-ageing",
    module: "collections",
    titleKey: "dashboard.widget.ageing.title",
    defaultTitle: "Receivables Ageing",
    descriptionKey: "dashboard.widget.ageing.desc",
    defaultDescription: "Overdue balance breakdown from current through 90+ days.",
    dataSlices: ["collections"],
    tone: "white",
    skeletonKind: "ageing-bars",
    defaultSize: { w: 6, h: 3 },
    bounds: { minW: 4, maxW: 8, minH: 3, maxH: 4 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 3 },
      { code: "M", label: "Medium", w: 6, h: 3 },
      { code: "L", label: "Expanded", w: 6, h: 4 },
    ],
    sourceHref: "/collections/receivables?open=1",
    keywords: ["ageing", "aging", "overdue", "buckets", "30", "60", "90"],
    isPermitted: allowCollections,
  },
  "collections-priority-followups": {
    id: "collections-priority-followups",
    module: "collections",
    titleKey: "dashboard.widget.priorityFollowups.title",
    defaultTitle: "Priority Follow-ups",
    descriptionKey: "dashboard.widget.priorityFollowups.desc",
    defaultDescription: "Most urgent overdue parties sorted by due date and balance.",
    dataSlices: ["collections"],
    tone: "white",
    skeletonKind: "ranked-list",
    defaultSize: { w: 5, h: 4 },
    bounds: { minW: 4, maxW: 8, minH: 3, maxH: 5 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 3 },
      { code: "M", label: "Medium", w: 5, h: 4 },
      { code: "L", label: "Wide", w: 6, h: 4 },
    ],
    sourceHref: "/collections/receivables?open=1",
    keywords: ["follow-up", "priority", "overdue", "clients", "collections"],
    isPermitted: allowCollections,
  },
  "collections-reminders-cta": {
    id: "collections-reminders-cta",
    module: "collections",
    titleKey: "dashboard.widget.remindersCta.title",
    defaultTitle: "Reminders & Recurring",
    descriptionKey: "dashboard.widget.remindersCta.desc",
    defaultDescription: "Due-in-7-days alerts, recurring cycles due, and shortcuts to send WhatsApp or email reminders.",
    dataSlices: ["collections", "recurring"],
    tone: "forest",
    skeletonKind: "cta-card",
    defaultSize: { w: 4, h: 2 },
    bounds: { minW: 4, maxW: 8, minH: 2, maxH: 3 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 2 },
      { code: "M", label: "Wide", w: 6, h: 2 },
      { code: "L", label: "Tall", w: 4, h: 3 },
    ],
    sourceHref: "/collections/whatsapp",
    keywords: ["reminders", "recurring", "whatsapp", "email", "due soon"],
    isPermitted: allowCollections,
  },
  "collections-bank-rec": {
    id: "collections-bank-rec",
    module: "collections",
    titleKey: "dashboard.widget.bankRec.title",
    defaultTitle: "Bank Reconciliation",
    descriptionKey: "dashboard.widget.bankRec.desc",
    defaultDescription: "Matched credit ratio, latest balance, credits waiting for a match, and statements by stage (uploaded, read, review, applied).",
    dataSlices: ["bank-rec"],
    tone: "white",
    skeletonKind: "pipeline-steps",
    defaultSize: { w: 6, h: 3 },
    bounds: { minW: 4, maxW: 8, minH: 3, maxH: 4 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 3 },
      { code: "M", label: "Medium", w: 6, h: 3 },
      { code: "L", label: "Chart", w: 6, h: 4 },
      { code: "W", label: "Wide", w: 8, h: 4 },
    ],
    sourceHref: "/collections/bank-statements",
    keywords: ["bank", "statement", "reconciliation", "credits", "balance"],
    isPermitted: allowBankRec,
  },

  // ── Purchases & Suppliers ────────────────────────────────────────────────
  "purchases-spend-kpi": {
    id: "purchases-spend-kpi",
    module: "purchases",
    titleKey: "dashboard.widget.purchaseSpend.title",
    defaultTitle: "Net Purchase Spend",
    descriptionKey: "dashboard.widget.purchaseSpend.desc",
    defaultDescription: "Net posted purchase invoice spend, delta, and open PO exposure.",
    dataSlices: ["purchases"],
    tone: "violet",
    skeletonKind: "kpi-spark",
    defaultSize: { w: 3, h: 2 },
    bounds: { minW: 3, maxW: 6, minH: 2, maxH: 3 },
    sizePresets: [
      { code: "S", label: "Compact", w: 3, h: 2 },
      { code: "M", label: "Medium", w: 4, h: 2 },
      { code: "W", label: "Wide", w: 6, h: 2 },
    ],
    sourceHref: "/docs/purchase_invoice",
    keywords: ["purchases", "spend", "pi", "bills", "khareedari"],
    isPermitted: allowPurchases,
  },
  "purchases-payables-kpi": {
    id: "purchases-payables-kpi",
    module: "purchases",
    titleKey: "dashboard.widget.payables.title",
    defaultTitle: "Posted Payables",
    descriptionKey: "dashboard.widget.payables.desc",
    defaultDescription: "Posted supplier bills and bills aged beyond 30 days.",
    dataSlices: ["purchases"],
    tone: "ink",
    skeletonKind: "kpi-spark",
    defaultSize: { w: 6, h: 2 },
    bounds: { minW: 3, maxW: 6, minH: 2, maxH: 3 },
    sizePresets: [
      { code: "S", label: "Compact", w: 3, h: 2 },
      { code: "M", label: "Medium", w: 4, h: 2 },
      { code: "W", label: "Wide", w: 6, h: 2 },
    ],
    sourceHref: "/docs/purchase_invoice",
    keywords: ["payables", "overdue", "supplier", "vendor", "bills"],
    isPermitted: allowPurchases,
  },
  "purchases-spend-chart": {
    id: "purchases-spend-chart",
    module: "purchases",
    titleKey: "dashboard.widget.purchaseChart.title",
    defaultTitle: "Purchase Spend Trend",
    descriptionKey: "dashboard.widget.purchaseChart.desc",
    defaultDescription: "Net purchase invoice spend by day, week, or month.",
    dataSlices: ["purchases"],
    tone: "white",
    skeletonKind: "bar-chart",
    defaultSize: { w: 7, h: 4 },
    bounds: { minW: 5, maxW: 12, minH: 3, maxH: 5 },
    sizePresets: [
      { code: "M", label: "Half", w: 6, h: 3 },
      { code: "L", label: "Large", w: 7, h: 4 },
      { code: "W", label: "Full width", w: 12, h: 4 },
    ],
    sourceHref: "/docs/purchase_invoice",
    keywords: ["purchase", "chart", "trend", "spend", "bar"],
    isPermitted: allowPurchases,
  },
  "purchases-pipeline": {
    id: "purchases-pipeline",
    module: "purchases",
    titleKey: "dashboard.widget.purchasePipeline.title",
    defaultTitle: "Procurement Pipeline",
    descriptionKey: "dashboard.widget.purchasePipeline.desc",
    defaultDescription: "Purchase order, goods receipt, and supplier bill conversion funnel.",
    dataSlices: ["purchases"],
    tone: "white",
    skeletonKind: "pipeline-steps",
    defaultSize: { w: 4, h: 3 },
    bounds: { minW: 4, maxW: 8, minH: 3, maxH: 4 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 3 },
      { code: "M", label: "Medium", w: 6, h: 3 },
      { code: "W", label: "Wide", w: 8, h: 3 },
    ],
    sourceHref: "/docs/purchase_order",
    keywords: ["po", "grn", "pi", "pipeline", "procurement", "funnel"],
    isPermitted: allowPurchases,
  },
  "purchases-top-vendors": {
    id: "purchases-top-vendors",
    module: "purchases",
    titleKey: "dashboard.widget.topVendors.title",
    defaultTitle: "Top Suppliers",
    descriptionKey: "dashboard.widget.topVendors.desc",
    defaultDescription: "Leading vendors by net spend with share percentage and open PO badges.",
    dataSlices: ["purchases"],
    tone: "white",
    skeletonKind: "ranked-list",
    defaultSize: { w: 5, h: 4 },
    bounds: { minW: 4, maxW: 8, minH: 3, maxH: 5 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 3 },
      { code: "M", label: "Medium", w: 5, h: 4 },
      { code: "L", label: "Wide", w: 6, h: 4 },
    ],
    sourceHref: "/maintain/vendors",
    keywords: ["vendors", "suppliers", "top", "share", "open po"],
    isPermitted: allowPurchases,
  },

  // ── Comms & Operations ───────────────────────────────────────────────────
  "comms-whatsapp-delivery": {
    id: "comms-whatsapp-delivery",
    module: "operations",
    titleKey: "dashboard.widget.whatsappDelivery.title",
    defaultTitle: "WhatsApp Delivery & Inbox",
    descriptionKey: "dashboard.widget.whatsappDelivery.desc",
    defaultDescription: "Message reach rate, 7-day send cadence, and human handoff queue.",
    dataSlices: ["whatsapp"],
    tone: "white",
    skeletonKind: "ageing-bars",
    defaultSize: { w: 6, h: 3 },
    bounds: { minW: 4, maxW: 12, minH: 3, maxH: 4 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 3 },
      { code: "M", label: "Medium", w: 6, h: 3 },
      { code: "L", label: "Detailed", w: 6, h: 4 },
      { code: "W", label: "Full width", w: 12, h: 3 },
    ],
    sourceHref: "/collections/whatsapp?tab=logs",
    keywords: ["whatsapp", "delivery", "inbox", "handoff", "messages", "reach"],
    isPermitted: allowWhatsApp,
  },
  "ops-action-queue": {
    id: "ops-action-queue",
    module: "operations",
    titleKey: "dashboard.widget.opsQueue.title",
    defaultTitle: "Operations & Quick Actions",
    descriptionKey: "dashboard.widget.opsQueue.desc",
    defaultDescription: "Low-stock alerts, pending approvals, imports to review, and shortcuts.",
    dataSlices: ["operations"],
    tone: "white",
    skeletonKind: "queue-card",
    defaultSize: { w: 4, h: 3 },
    bounds: { minW: 4, maxW: 8, minH: 2, maxH: 4 },
    sizePresets: [
      { code: "S", label: "Compact", w: 4, h: 2 },
      { code: "M", label: "Standard", w: 4, h: 3 },
      { code: "L", label: "Wide", w: 6, h: 3 },
      { code: "W", label: "Expanded", w: 6, h: 4 },
    ],
    sourceHref: "/add-inventory",
    keywords: ["inventory", "stock", "approvals", "imports", "quick actions", "shortcuts"],
    isPermitted: allowOps,
  },
};

export function listPermittedDashboardWidgets(caps: InsightsHubCapabilities): DashboardWidgetMeta[] {
  return Object.values(DASHBOARD_WIDGET_REGISTRY).filter((meta) => meta.isPermitted(caps));
}

export function isDashboardWidgetPermitted(
  widgetId: DashboardWidgetId,
  caps: InsightsHubCapabilities
): boolean {
  return DASHBOARD_WIDGET_REGISTRY[widgetId]?.isPermitted(caps) ?? false;
}

/** Collects the exact set of server data slices needed by the currently placed widgets. */
export function extractRequiredSlices(
  items: readonly Pick<DashboardGridItem, "widgetId">[]
): DashboardDataSlice[] {
  const seen = new Set<DashboardDataSlice>();
  for (const item of items) {
    const meta = DASHBOARD_WIDGET_REGISTRY[item.widgetId];
    if (!meta) continue;
    for (const slice of meta.dataSlices) {
      seen.add(slice);
    }
  }
  return [...seen];
}
