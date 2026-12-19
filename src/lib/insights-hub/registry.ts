import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { pkr } from "@/lib/format";
import { formatStorageBytes } from "@/lib/storage-quota/evaluate";
import { formatActiveDuration } from "@/lib/activity/format";
import type {
  InsightsAttentionItem,
  InsightsDomainId,
  InsightsHubState,
  InsightsLayoutPreference,
  InsightsWidgetId,
  InsightsWidgetSize,
  WidgetResult,
} from "./types";

function computeReachPct(summary: { total: number; delivered: number; read: number }): number | null {
  if (!summary.total) return null;
  return Math.round(((summary.delivered + summary.read) / summary.total) * 100);
}

export type InsightsDomainMeta = {
  id: InsightsDomainId;
  label: string;
  shortLabel: string;
  description: string;
};

export const INSIGHTS_DOMAIN_LIST: readonly InsightsDomainMeta[] = [
  { id: "finance", label: "Finance & FBR", shortLabel: "Finance", description: "Sales, purchases, and FBR compliance" },
  { id: "cashflow", label: "Cashflow & Bank", shortLabel: "Cashflow", description: "Collections, ageing, and bank statements" },
  { id: "comms", label: "Delivery & Inbox", shortLabel: "Comms", description: "WhatsApp and Email delivery & quotas" },
  { id: "workspace", label: "Usage & Team", shortLabel: "Workspace", description: "Storage quota, active time, and seats" },
  { id: "operations", label: "Inventory & Ops", shortLabel: "Operations", description: "Stock alerts, approvals, and imports" },
] as const;

export type InsightsWidgetMeta = {
  id: InsightsWidgetId;
  domain: InsightsDomainId;
  title: string;
  shortTitle: string;
  subtitle: string;
  sourceHref: string;
  sourceLabel: string;
  defaultSize: InsightsWidgetSize;
  allowedSizes: readonly InsightsWidgetSize[];
  tier: 1 | 2;
  emptyHint: string;
  emptyCtaLabel: string;
  keywords: readonly string[];
};

export const INSIGHTS_WIDGET_REGISTRY: Record<InsightsWidgetId, InsightsWidgetMeta> = {
  "sales-fbr": {
    id: "sales-fbr",
    domain: "finance",
    title: "Sales & FBR Compliance",
    shortTitle: "Sales & FBR",
    subtitle: "Revenue trend, fiscalization rate, and PRAL queue",
    sourceHref: "/docs/sale_invoice",
    sourceLabel: "Sale Invoices",
    defaultSize: "wide",
    allowedSizes: ["compact", "standard", "wide"],
    tier: 1,
    emptyHint: "Post sale invoices to see revenue trends, customer leaders, and FBR fiscalization health.",
    emptyCtaLabel: "New sale invoice",
    keywords: [
      "sales", "revenue", "invoice", "si", "fbr", "pral", "fiscalize", "fiscalized",
      "tax", "customer", "buyer", "top customers", "pending fbr", "failed fbr", "farokht",
    ],
  },
  purchases: {
    id: "purchases",
    domain: "finance",
    title: "Purchases & Suppliers",
    shortTitle: "Purchases",
    subtitle: "Net PI spend, PO pipeline, and vendor payables",
    sourceHref: "/docs/purchase_invoice",
    sourceLabel: "Purchase Invoices",
    defaultSize: "standard",
    allowedSizes: ["compact", "standard", "wide"],
    tier: 1,
    emptyHint: "Record purchase orders, GRNs, or supplier bills to track spend and overdue payables.",
    emptyCtaLabel: "Open purchases",
    keywords: [
      "purchase", "purchases", "pi", "po", "grn", "vendor", "supplier", "spend",
      "payable", "overdue bills", "khareedari", "bill",
    ],
  },
  collections: {
    id: "collections",
    domain: "cashflow",
    title: "Collections & Ageing",
    shortTitle: "Collections",
    subtitle: "Receivables recovery, overdue ageing, and due soon",
    sourceHref: "/collections/receivables",
    sourceLabel: "Pending Cash List",
    defaultSize: "standard",
    allowedSizes: ["compact", "standard", "wide"],
    tier: 1,
    emptyHint: "Add pending cash receivables to monitor overdue ageing, recovery speed, and priority follow-ups.",
    emptyCtaLabel: "Open collections",
    keywords: [
      "collections", "receivable", "receivables", "cash", "overdue", "ageing", "aging",
      "due soon", "recovery", "udhar", "baqaya", "pending cash", "collected",
    ],
  },
  "bank-rec": {
    id: "bank-rec",
    domain: "cashflow",
    title: "Bank Reconciliation",
    shortTitle: "Bank Rec",
    subtitle: "Credits vs debits, closing balance, and credit matching",
    sourceHref: "/collections/bank-statements",
    sourceLabel: "Bank Statements",
    defaultSize: "standard",
    allowedSizes: ["compact", "standard", "wide"],
    tier: 1,
    emptyHint: "Upload a bank statement (PDF, XLSX, or CSV) to reconcile credits against receivables.",
    emptyCtaLabel: "Upload statement",
    keywords: [
      "bank", "statement", "reconciliation", "reconcile", "credit", "credits", "debit",
      "closing balance", "unmatched", "cash flow", "coverage", "paid out",
    ],
  },
  whatsapp: {
    id: "whatsapp",
    domain: "comms",
    title: "WhatsApp Delivery & Inbox",
    shortTitle: "WhatsApp",
    subtitle: "Message delivery funnel, reach rate, 7-day strip, and handoffs",
    sourceHref: "/collections/whatsapp",
    sourceLabel: "WhatsApp Billing",
    defaultSize: "standard",
    allowedSizes: ["compact", "standard", "wide"],
    tier: 2,
    emptyHint: "Send WhatsApp reminders or connect your inbox to track delivery receipts, template reach, and handoffs.",
    emptyCtaLabel: "Open WhatsApp",
    keywords: [
      "whatsapp", "wa", "delivery", "reached", "read", "delivered", "failed",
      "template", "inbox", "handoff", "unread", "reminder", "messages",
    ],
  },
  email: {
    id: "email",
    domain: "comms",
    title: "Email Delivery & Quotas",
    shortTitle: "Email",
    subtitle: "Daily quota allowance, send routes, and delivery ledger",
    sourceHref: "/settings/email",
    sourceLabel: "Email Settings",
    defaultSize: "standard",
    allowedSizes: ["compact", "standard", "wide"],
    tier: 2,
    emptyHint: "Send invoice emails or billing notices to monitor route health, daily quotas, and delivery status.",
    emptyCtaLabel: "Email settings",
    keywords: [
      "email", "mail", "smtp", "resend", "gmail", "outlook", "imap",
      "quota", "allowance", "bounced", "delivery", "history", "inbox", "route",
    ],
  },
  storage: {
    id: "storage",
    domain: "workspace",
    title: "Storage & Quota",
    shortTitle: "Storage",
    subtitle: "Files vs database footprint, cap status, and largest tables",
    sourceHref: "/settings/usage",
    sourceLabel: "Usage & Storage",
    defaultSize: "standard",
    allowedSizes: ["compact", "standard", "wide"],
    tier: 1,
    emptyHint: "Storage telemetry appears automatically as files and database records are indexed.",
    emptyCtaLabel: "View usage",
    keywords: [
      "storage", "quota", "space", "disk", "database", "db", "tables",
      "files", "media", "pdf", "mb", "gb", "limit", "usage",
    ],
  },
  activity: {
    id: "activity",
    domain: "workspace",
    title: "Team Activity & Plan Seats",
    shortTitle: "Team Activity",
    subtitle: "Daily active time (PKT), top teammates, and seat capacity",
    sourceHref: "/settings/usage?tab=activity",
    sourceLabel: "Team Activity",
    defaultSize: "standard",
    allowedSizes: ["compact", "standard", "wide"],
    tier: 2,
    emptyHint: "Active time records automatically while your team works in the ERP.",
    emptyCtaLabel: "Open activity",
    keywords: [
      "activity", "active time", "hours", "team", "teammates", "users",
      "seats", "plan", "sessions", "pkt", "usage", "staff",
    ],
  },
  operations: {
    id: "operations",
    domain: "operations",
    title: "Inventory & Operations",
    shortTitle: "Operations",
    subtitle: "Low stock alerts, HS coverage, fiscal approvals, and import queues",
    sourceHref: "/maintain/items",
    sourceLabel: "Catalog & Ops",
    defaultSize: "standard",
    allowedSizes: ["compact", "standard", "wide"],
    tier: 1,
    emptyHint: "Add tracked inventory items, upload document imports, or review fiscalization requests here.",
    emptyCtaLabel: "Manage items",
    keywords: [
      "inventory", "stock", "low stock", "out of stock", "sku", "hs code",
      "approvals", "fiscalize", "import", "imports", "needs review", "catalog", "items",
    ],
  },
};

export function isWidgetPermitted(
  widgetId: InsightsWidgetId,
  caps: InsightsHubCapabilities
): boolean {
  if (!caps.canViewInsights) return false;
  switch (widgetId) {
    case "sales-fbr":
      return caps.canViewSales || caps.canViewDashboard;
    case "purchases":
      return caps.canViewPurchases;
    case "collections":
      return caps.canViewCollections;
    case "bank-rec":
      return caps.canViewBankRec;
    case "whatsapp":
      return caps.canViewWhatsAppBilling || caps.canViewWhatsAppInbox;
    case "email":
      return caps.canViewEmailCenter || caps.canViewEmailBilling || caps.canViewEmailInbox;
    case "storage":
      return caps.canViewUsage;
    case "activity":
      return caps.canViewUsage;
    case "operations":
      return (
        caps.canViewInventory ||
        caps.canViewApprovals ||
        caps.canViewSalesImports ||
        caps.canViewPurchaseImports
      );
  }
}

export function listPermittedWidgetIds(caps: InsightsHubCapabilities): InsightsWidgetId[] {
  return (Object.keys(INSIGHTS_WIDGET_REGISTRY) as InsightsWidgetId[]).filter((id) =>
    isWidgetPermitted(id, caps)
  );
}

export type WidgetSignal = {
  widgetId: InsightsWidgetId;
  hasData: boolean;
  urgencyScore: number;
  badgeLabel?: string;
  badgeTone?: "neutral" | "good" | "warn" | "danger";
  attentionItems: InsightsAttentionItem[];
};

function defaultSignal(widgetId: InsightsWidgetId): WidgetSignal {
  return { widgetId, hasData: true, urgencyScore: 20, attentionItems: [] };
}

export function computeWidgetSignals(
  widgetId: InsightsWidgetId,
  result: WidgetResult<unknown> | undefined
): WidgetSignal {
  if (!result || result.status === "forbidden") {
    return { widgetId, hasData: false, urgencyScore: 0, attentionItems: [] };
  }
  if (result.status === "loading") {
    return { widgetId, hasData: true, urgencyScore: 15, badgeLabel: "Loading", badgeTone: "neutral", attentionItems: [] };
  }
  if (result.status === "error") {
    return {
      widgetId,
      hasData: true,
      urgencyScore: 10,
      badgeLabel: "Unavailable",
      badgeTone: "warn",
      attentionItems: [],
    };
  }

  switch (widgetId) {
    case "sales-fbr": {
      const d = result.data as NonNullable<Extract<InsightsHubState["widgets"]["sales-fbr"], { status: "ok" }>["data"]>;
      const hasData = d.invoiceCount > 0 || d.grossSales > 0 || d.pendingFbrCount > 0 || d.failedFbrCount > 0;
      if (!hasData) return { widgetId, hasData: false, urgencyScore: 0, attentionItems: [] };
      const attentionItems: InsightsAttentionItem[] = [];
      let score = 45;
      if (d.failedFbrCount > 0) {
        score = 98;
        attentionItems.push({
          id: "sales-fbr-failed",
          widgetId,
          severity: "danger",
          title: `${d.failedFbrCount} FBR ${d.failedFbrCount === 1 ? "invoice" : "invoices"} failed`,
          detail: d.topFailedInvoices[0]?.code
            ? `PRAL ${d.topFailedInvoices[0].code} on ${d.topFailedInvoices[0].number}`
            : "Review rejection error and retry fiscalization",
          metric: String(d.failedFbrCount),
          ctaLabel: "Review failed",
          href: "/docs/sale_invoice?fbr=failed&status=posted",
        });
      } else if (d.pendingFbrCount > 0) {
        score = 72;
        attentionItems.push({
          id: "sales-fbr-pending",
          widgetId,
          severity: "warning",
          title: `${d.pendingFbrCount} posted ${d.pendingFbrCount === 1 ? "invoice" : "invoices"} pending FBR`,
          detail: `${d.fiscalizedCount} of ${d.eligibleCount} fiscalized`,
          metric: String(d.pendingFbrCount),
          ctaLabel: "Fiscalize",
          href: "/docs/sale_invoice?fbr=pending&status=posted",
        });
      }
      return {
        widgetId,
        hasData: true,
        urgencyScore: score,
        badgeLabel:
          d.failedFbrCount > 0
            ? `${d.failedFbrCount} FBR failed`
            : d.pendingFbrCount > 0
              ? `${d.pendingFbrCount} pending FBR`
              : `${d.fiscalizedRate}% fiscalized`,
        badgeTone: d.failedFbrCount > 0 ? "danger" : d.pendingFbrCount > 0 ? "warn" : "good",
        attentionItems,
      };
    }

    case "purchases": {
      const d = result.data as Extract<InsightsHubState["widgets"]["purchases"], { status: "ok" }>["data"];
      const hasData = d.netSpend !== 0 || d.piCount > 0 || d.openPoCount > 0 || d.poCommittedCount > 0;
      if (!hasData) return { widgetId, hasData: false, urgencyScore: 0, attentionItems: [] };
      const attentionItems: InsightsAttentionItem[] = [];
      let score = 34;
      if (d.overdueCount > 0) {
        score = 74;
        attentionItems.push({
          id: "purchases-overdue",
          widgetId,
          severity: "warning",
          title: `${d.overdueCount} vendor ${d.overdueCount === 1 ? "bill" : "bills"} over 30 days`,
          detail: `${pkr(d.overdueAmount)} across older posted purchase invoices`,
          metric: pkr(d.overdueAmount),
          ctaLabel: "Open bills",
          href: "/docs/purchase_invoice",
        });
      }
      return {
        widgetId,
        hasData: true,
        urgencyScore: score,
        badgeLabel: d.overdueCount > 0 ? `${d.overdueCount} aged 30d+` : d.openPoCount > 0 ? `${d.openPoCount} open POs` : undefined,
        badgeTone: d.overdueCount > 0 ? "warn" : "neutral",
        attentionItems,
      };
    }

    case "collections": {
      const d = result.data as Extract<InsightsHubState["widgets"]["collections"], { status: "ok" }>["data"];
      const hasData = d.billedTotal > 0 || d.totalOutstanding > 0 || d.collectedOverall > 0 || d.openCount > 0;
      if (!hasData) return { widgetId, hasData: false, urgencyScore: 0, attentionItems: [] };
      const attentionItems: InsightsAttentionItem[] = [];
      let score = 44;
      if (d.overdueCount > 0) {
        score = 88;
        attentionItems.push({
          id: "collections-overdue",
          widgetId,
          severity: "danger",
          title: `${d.overdueCount} overdue ${d.overdueCount === 1 ? "receivable" : "receivables"}`,
          detail: `${pkr(d.overdueAmount)} (${Math.round(d.overdueShare)}% of open balance)`,
          metric: pkr(d.overdueAmount),
          ctaLabel: "Collect now",
          href: "/collections/receivables?overdue=1",
        });
      } else if (d.dueSoonCount > 0) {
        score = 62;
      }
      return {
        widgetId,
        hasData: true,
        urgencyScore: score,
        badgeLabel: d.overdueCount > 0 ? `${d.overdueCount} overdue` : `${d.openCount} open`,
        badgeTone: d.overdueCount > 0 ? "danger" : "good",
        attentionItems,
      };
    }

    case "bank-rec": {
      const d = result.data as Extract<InsightsHubState["widgets"]["bank-rec"], { status: "ok" }>["data"];
      const hasData = d.pipeline.uploaded > 0 || d.dashboard.creditCount > 0 || d.dashboard.paidOut > 0;
      if (!hasData) return { widgetId, hasData: false, urgencyScore: 0, attentionItems: [] };
      const attentionItems: InsightsAttentionItem[] = [];
      let score = 38;
      if (d.dashboard.waitingCount > 0 || d.pipeline.needsReview > 0) {
        score = 84;
        attentionItems.push({
          id: "bank-rec-waiting",
          widgetId,
          severity: "warning",
          title:
            d.dashboard.waitingCount > 0
              ? `${d.dashboard.waitingCount} bank ${d.dashboard.waitingCount === 1 ? "credit" : "credits"} waiting to apply`
              : `${d.pipeline.needsReview} ${d.pipeline.needsReview === 1 ? "statement" : "statements"} waiting for review`,
          detail:
            d.dashboard.waitingAmount > 0
              ? `${pkr(d.dashboard.waitingAmount)} unmatched · ${d.dashboard.matchedPercent}% matched`
              : `${d.pipeline.reviewRows} rows awaiting review`,
          metric: d.dashboard.waitingAmount > 0 ? pkr(d.dashboard.waitingAmount) : `${d.pipeline.needsReview}`,
          ctaLabel: "Reconcile",
          href: d.firstReviewSlug ? `/collections/bank-statements/${d.firstReviewSlug}` : "/collections/bank-statements",
        });
      }
      const badgeLabel =
        d.dashboard.waitingCount > 0
          ? `${d.dashboard.waitingCount} waiting`
          : d.pipeline.needsReview > 0
            ? `${d.pipeline.needsReview} to review`
            : d.dashboard.creditCount === 0
              ? `${d.pipeline.uploaded} ${d.pipeline.uploaded === 1 ? "statement" : "statements"}`
              : `${d.dashboard.matchedPercent}% matched`;
      const badgeTone: WidgetSignal["badgeTone"] =
        d.dashboard.waitingCount > 0 || d.pipeline.needsReview > 0
          ? "warn"
          : d.dashboard.creditCount > 0 && d.dashboard.matchedPercent > 0
            ? "good"
            : "neutral";
      return {
        widgetId,
        hasData: true,
        urgencyScore: score,
        badgeLabel,
        badgeTone,
        attentionItems,
      };
    }

    case "whatsapp": {
      const d = result.data as Extract<InsightsHubState["widgets"]["whatsapp"], { status: "ok" }>["data"];
      const total = d.stats.summary.total;
      const hasData = total > 0 || d.inbox.openConversations > 0 || d.inbox.needsHumanCount > 0;
      if (!hasData) return { widgetId, hasData: false, urgencyScore: 0, attentionItems: [] };
      const attentionItems: InsightsAttentionItem[] = [];
      let score = 36;
      const failed = d.stats.summary.failed;
      if (d.inbox.needsHumanCount > 0) {
        score = 86;
        attentionItems.push({
          id: "whatsapp-handoff",
          widgetId,
          severity: "warning",
          title: `${d.inbox.needsHumanCount} WhatsApp ${d.inbox.needsHumanCount === 1 ? "chat needs" : "chats need"} human reply`,
          detail: "AI copilot handed over conversation",
          metric: String(d.inbox.needsHumanCount),
          ctaLabel: "Open inbox",
          href: "/whatsapp/inbox",
        });
      }
      if (failed > 0) {
        score = Math.max(score, 78);
        attentionItems.push({
          id: "whatsapp-failed",
          widgetId,
          severity: "danger",
          title: `${failed} failed WhatsApp ${failed === 1 ? "delivery" : "deliveries"}`,
          detail: `${failed} of ${total} messages failed`,
          metric: String(failed),
          ctaLabel: "View logs",
          href: "/collections/whatsapp?tab=logs&status=failed",
        });
      }
      const reached = computeReachPct(d.stats.summary);
      return {
        widgetId,
        hasData: true,
        urgencyScore: score,
        badgeLabel:
          failed > 0
            ? `${failed} failed`
            : d.inbox.needsHumanCount > 0
              ? `${d.inbox.needsHumanCount} handoff`
              : reached !== null
                ? `${reached}% reached`
                : undefined,
        badgeTone: failed > 0 ? "danger" : d.inbox.needsHumanCount > 0 ? "warn" : "good",
        attentionItems,
      };
    }

    case "email": {
      const d = result.data as Extract<InsightsHubState["widgets"]["email"], { status: "ok" }>["data"];
      const hasData = d.totals.total > 0 || Boolean(d.allowance) || (d.billingSummary?.total ?? 0) > 0;
      if (!hasData) return { widgetId, hasData: false, urgencyScore: 0, attentionItems: [] };
      const attentionItems: InsightsAttentionItem[] = [];
      let score = 32;
      if (d.totals.failed > 0) {
        score = 76;
        attentionItems.push({
          id: "email-failed",
          widgetId,
          severity: "danger",
          title: `${d.totals.failed} failed ${d.totals.failed === 1 ? "email" : "emails"}`,
          detail: `${d.totals.failed} of ${d.totals.total} emails failed`,
          metric: String(d.totals.failed),
          ctaLabel: "Inspect",
          href: "/settings/email",
        });
      }
      return {
        widgetId,
        hasData: true,
        urgencyScore: score,
        badgeLabel: d.totals.failed > 0 ? `${d.totals.failed} failed` : `${d.totals.deliveredOrSent} sent`,
        badgeTone: d.totals.failed > 0 ? "danger" : "good",
        attentionItems,
      };
    }

    case "storage": {
      const d = result.data as Extract<InsightsHubState["widgets"]["storage"], { status: "ok" }>["data"];
      const capped = d.effectiveLimitBytes !== null;
      const attentionItems: InsightsAttentionItem[] = [];
      let score = 26;
      if (capped && (d.level === "full" || d.level === "critical")) {
        score = 95;
        attentionItems.push({
          id: "storage-critical",
          widgetId,
          severity: "danger",
          title: d.level === "full" ? "Storage cap reached (100%)" : `Storage critically high (${d.percentUsed}%)`,
          detail: `${formatStorageBytes(d.totalBytes)} of ${formatStorageBytes(d.effectiveLimitBytes ?? 0)} used`,
          metric: `${d.percentUsed ?? 100}%`,
          ctaLabel: "Manage usage",
          href: "/settings/usage",
        });
      } else if (capped && d.level === "warning") {
        score = 70;
        attentionItems.push({
          id: "storage-warning",
          widgetId,
          severity: "warning",
          title: `Approaching storage cap (${d.percentUsed}%)`,
          detail: `${formatStorageBytes(d.remainingBytes ?? 0)} remaining`,
          metric: `${d.percentUsed}%`,
          ctaLabel: "Review files",
          href: "/settings/usage",
        });
      }
      return {
        widgetId,
        hasData: true,
        urgencyScore: score,
        badgeLabel: capped ? `${d.percentUsed ?? 0}% used` : formatStorageBytes(d.totalBytes),
        badgeTone:
          d.level === "full" || d.level === "critical"
            ? "danger"
            : d.level === "warning"
              ? "warn"
              : "neutral",
        attentionItems,
      };
    }

    case "activity": {
      const d = result.data as Extract<InsightsHubState["widgets"]["activity"], { status: "ok" }>["data"];
      const hasData = d.kpis.totalActiveSeconds > 0 || d.topUsers.length > 0 || Boolean(d.seats);
      if (!hasData) return { widgetId, hasData: false, urgencyScore: 0, attentionItems: [] };
      return {
        widgetId,
        hasData: true,
        urgencyScore: 24,
        badgeLabel:
          d.kpis.totalActiveSeconds > 0
            ? `${formatActiveDuration(d.kpis.totalActiveSeconds)} · ${d.kpis.activeUsersCount} active`
            : d.seats
              ? `${d.seats.usedSeats} seats`
              : undefined,
        badgeTone: "neutral",
        attentionItems: [],
      };
    }

    case "operations": {
      const d = result.data as Extract<InsightsHubState["widgets"]["operations"], { status: "ok" }>["data"];
      const pendingImports = d.imports.salesNeedsReview + d.imports.purchaseNeedsReview + d.imports.salesFailed + d.imports.purchaseFailed;
      const hasData =
        d.inventory.totalItems > 0 ||
        d.approvals.waitingOnYou > 0 ||
        d.approvals.yourRequestsOpen > 0 ||
        pendingImports > 0;
      if (!hasData) return { widgetId, hasData: false, urgencyScore: 0, attentionItems: [] };
      const attentionItems: InsightsAttentionItem[] = [];
      let score = 28;
      if (d.approvals.waitingOnYou > 0) {
        score = 82;
        attentionItems.push({
          id: "ops-approvals",
          widgetId,
          severity: "warning",
          title: `${d.approvals.waitingOnYou} fiscal ${d.approvals.waitingOnYou === 1 ? "approval" : "approvals"} waiting on you`,
          detail: `${d.approvals.approved30} approved in 30d`,
          metric: String(d.approvals.waitingOnYou),
          ctaLabel: "Review queue",
          href: "/approvals/fiscalize",
        });
      }
      if (d.inventory.outOfStockCount > 0) {
        score = Math.max(score, 68);
        attentionItems.push({
          id: "ops-stockout",
          widgetId,
          severity: "warning",
          title: `${d.inventory.outOfStockCount} tracked ${d.inventory.outOfStockCount === 1 ? "item" : "items"} out of stock`,
          detail: `${d.inventory.lowStockCount} more running low`,
          metric: String(d.inventory.outOfStockCount),
          ctaLabel: "Add stock",
          href: "/add-inventory",
        });
      }
      if (pendingImports > 0) {
        score = Math.max(score, 64);
      }
      const alertCount = d.approvals.waitingOnYou + d.inventory.outOfStockCount + pendingImports;
      return {
        widgetId,
        hasData: true,
        urgencyScore: score,
        badgeLabel: alertCount > 0 ? `${alertCount} action items` : `${d.inventory.totalItems} SKUs`,
        badgeTone: alertCount > 0 ? "warn" : "good",
        attentionItems,
      };
    }

    default:
      return defaultSignal(widgetId);
  }
}

export function orderWidgetsDynamically(
  permittedIds: readonly InsightsWidgetId[],
  signalsById: Partial<Record<InsightsWidgetId, WidgetSignal>>,
  layout: InsightsLayoutPreference
): {
  visible: InsightsWidgetId[];
  quiet: InsightsWidgetId[];
  hidden: InsightsWidgetId[];
  attentionItems: InsightsAttentionItem[];
} {
  const permittedSet = new Set(permittedIds);
  const pinnedSet = new Set(layout.pinned.filter((id) => permittedSet.has(id)));
  const hiddenSet = new Set(layout.hidden.filter((id) => permittedSet.has(id) && !pinnedSet.has(id)));

  const attentionItems: InsightsAttentionItem[] = [];
  for (const id of permittedIds) {
    const sig = signalsById[id];
    if (sig?.attentionItems.length) {
      attentionItems.push(...sig.attentionItems);
    }
  }
  const severityWeight = { danger: 3, warning: 2, info: 1 } as const;
  attentionItems.sort(
    (a, b) =>
      severityWeight[b.severity] - severityWeight[a.severity] ||
      (signalsById[b.widgetId]?.urgencyScore ?? 0) - (signalsById[a.widgetId]?.urgencyScore ?? 0)
  );

  if (layout.mode === "custom") {
    const orderedPermitted = layout.order.filter((id) => permittedSet.has(id));
    for (const id of permittedIds) {
      if (!orderedPermitted.includes(id)) orderedPermitted.push(id);
    }
    const pinnedVisible = orderedPermitted.filter((id) => pinnedSet.has(id));
    const regularVisible = orderedPermitted.filter((id) => !pinnedSet.has(id) && !hiddenSet.has(id));
    const hidden = orderedPermitted.filter((id) => hiddenSet.has(id));
    return {
      visible: [...pinnedVisible, ...regularVisible],
      quiet: [],
      hidden,
      attentionItems,
    };
  }

  // Smart adaptive mode
  const canonicalRank = new Map<InsightsWidgetId, number>(
    (Object.keys(INSIGHTS_WIDGET_REGISTRY) as InsightsWidgetId[]).map((id, idx) => [id, idx])
  );
  const active: InsightsWidgetId[] = [];
  const quiet: InsightsWidgetId[] = [];
  const hidden: InsightsWidgetId[] = [];

  for (const id of permittedIds) {
    if (hiddenSet.has(id)) {
      hidden.push(id);
      continue;
    }
    const sig = signalsById[id];
    const hasData = sig ? sig.hasData : true;
    if (hasData || pinnedSet.has(id)) {
      active.push(id);
    } else {
      quiet.push(id);
    }
  }

  active.sort((a, b) => {
    const aPin = pinnedSet.has(a) ? 1 : 0;
    const bPin = pinnedSet.has(b) ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;
    const scoreDiff = (signalsById[b]?.urgencyScore ?? 0) - (signalsById[a]?.urgencyScore ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return (canonicalRank.get(a) ?? 99) - (canonicalRank.get(b) ?? 99);
  });

  return {
    visible: active,
    quiet,
    hidden,
    attentionItems,
  };
}

/**
 * Resolves the optimal responsive width for a widget based on explicit user override
 * first, then live content density (avoiding sparse data stretched across 12 columns).
 */
export function resolveEffectiveWidgetSize(
  widgetId: InsightsWidgetId,
  result: WidgetResult<unknown> | undefined,
  layout: Pick<InsightsLayoutPreference, "sizes">
): InsightsWidgetSize {
  const explicit = layout.sizes[widgetId];
  if (explicit) return explicit;

  const fallback = INSIGHTS_WIDGET_REGISTRY[widgetId].defaultSize;
  if (!result || result.status !== "ok") {
    return widgetId === "activity" || widgetId === "email" ? "standard" : fallback;
  }

  switch (widgetId) {
    case "sales-fbr": {
      const d = result.data as Extract<InsightsHubState["widgets"]["sales-fbr"], { status: "ok" }>["data"];
      const hasChart = d.chart.some((pt) => pt.value > 0);
      return hasChart && (d.topCustomers.length >= 2 || d.topFailedInvoices.length > 0)
        ? "wide"
        : "standard";
    }
    case "activity": {
      const d = result.data as Extract<InsightsHubState["widgets"]["activity"], { status: "ok" }>["data"];
      const activeDays = d.dailySeries.filter((pt) => pt.activeSeconds > 0).length;
      return d.topUsers.length >= 4 && activeDays >= 3 ? "wide" : "standard";
    }
    default:
      return fallback;
  }
}

/**
 * Lightweight height heuristic used by the bento balancer to keep multi-column rows even.
 */
export function estimateWidgetVisualWeight(
  widgetId: InsightsWidgetId,
  result: WidgetResult<unknown> | undefined
): number {
  if (!result || result.status !== "ok") return 220;
  switch (widgetId) {
    case "sales-fbr": {
      const d = result.data as Extract<InsightsHubState["widgets"]["sales-fbr"], { status: "ok" }>["data"];
      return 340 + d.topCustomers.length * 28 + (d.topFailedInvoices.length > 0 ? 75 : 0);
    }
    case "purchases": {
      const d = result.data as Extract<InsightsHubState["widgets"]["purchases"], { status: "ok" }>["data"];
      return 270 + d.topVendors.length * 28;
    }
    case "collections": {
      const d = result.data as Extract<InsightsHubState["widgets"]["collections"], { status: "ok" }>["data"];
      const ageingRows = d.ageing.filter((a) => a.amount > 0).length;
      return 260 + ageingRows * 24 + d.priorityReceivables.length * 38;
    }
    case "bank-rec": {
      const d = result.data as Extract<InsightsHubState["widgets"]["bank-rec"], { status: "ok" }>["data"];
      return (
        270 +
        (d.firstReviewSlug ? 52 : 0) +
        (d.dashboard.months.length > 0 ? 180 : 0) +
        Math.min(3, d.recentStatements.length) * 28
      );
    }
    case "whatsapp": {
      const d = result.data as Extract<InsightsHubState["widgets"]["whatsapp"], { status: "ok" }>["data"];
      return (
        280 +
        (d.stats.week.length > 0 ? 120 : 0) +
        (d.inbox.available ? 48 : 0) +
        Math.min(5, d.recentLogs.length) * 26
      );
    }
    case "email": {
      const d = result.data as Extract<InsightsHubState["widgets"]["email"], { status: "ok" }>["data"];
      const laneCount = d.allowance ? (d.allowance.pooled ? 1 : d.allowance.lanes.length) : 0;
      const rows = d.recentActivity.length > 0 ? d.recentActivity.length : d.recentBillingLogs.length;
      return 240 + laneCount * 56 + Math.min(5, rows) * 44;
    }
    case "storage": {
      const d = result.data as Extract<InsightsHubState["widgets"]["storage"], { status: "ok" }>["data"];
      return 380 + Math.min(5, d.breakdown.topTables.length) * 24;
    }
    case "activity": {
      const d = result.data as Extract<InsightsHubState["widgets"]["activity"], { status: "ok" }>["data"];
      const activeDays = d.dailySeries.filter((pt) => pt.activeSeconds > 0).length;
      return 240 + (activeDays > 1 ? 175 : 44) + Math.min(5, d.topUsers.length) * 40;
    }
    case "operations": {
      const d = result.data as Extract<InsightsHubState["widgets"]["operations"], { status: "ok" }>["data"];
      return (
        220 +
        Math.min(5, d.inventory.alerts.length) * 26 +
        Math.min(4, d.imports.recentPending.length) * 28
      );
    }
  }
}
