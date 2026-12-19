import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import type { ResolvedPermissions } from "@/lib/permissions/resolve";

export type InsightsPermissionSnapshot = {
  canViewInsights: boolean;
  canViewSales: boolean;
  canViewPurchases: boolean;
  canViewDashboard: boolean;
  canAskAi: boolean;
  canGenerateReport: boolean;
  canViewCustomers: boolean;
};

const SALES_VIEW = "sales.sale_invoice.view" as PermissionKey;
const PO_VIEW = "purchases.purchase_order.view" as PermissionKey;
const GRN_VIEW = "purchases.goods_receipt.view" as PermissionKey;
const PI_VIEW = "purchases.purchase_invoice.view" as PermissionKey;
const INSIGHTS_VIEW = "main.ai.view" as PermissionKey;
const ASK_AI = "main.ai.ask" as PermissionKey;
const REPORT_EXPORT = "main.ai.report" as PermissionKey;
const DASHBOARD_VIEW = "main.dashboard.view" as PermissionKey;
const CUSTOMER_MAINTAIN = "maintain.customers.view" as PermissionKey;

export function resolveInsightsPermissions(resolved: ResolvedPermissions): InsightsPermissionSnapshot {
  const canViewInsights = hasPermission(INSIGHTS_VIEW, resolved);
  const canViewSales = hasPermission(SALES_VIEW, resolved);
  const canViewPurchases =
    hasPermission(PO_VIEW, resolved) ||
    hasPermission(GRN_VIEW, resolved) ||
    hasPermission(PI_VIEW, resolved);
  return {
    canViewInsights,
    canViewSales,
    canViewPurchases,
    canViewDashboard: hasPermission(DASHBOARD_VIEW, resolved),
    canAskAi: hasPermission(ASK_AI, resolved),
    canGenerateReport: hasPermission(REPORT_EXPORT, resolved),
    // Sale invoice lists already expose buyer names; analytics should match the dashboard.
    canViewCustomers:
      hasPermission(CUSTOMER_MAINTAIN, resolved) || hasPermission(SALES_VIEW, resolved),
  };
}

export type InsightsTab = "sales" | "purchases";

export function firstAllowedInsightsTab(perms: InsightsPermissionSnapshot): InsightsTab | null {
  if (perms.canViewSales) return "sales";
  if (perms.canViewPurchases) return "purchases";
  return null;
}

export function resolveInsightsTab(
  tabParam: string | undefined,
  perms: InsightsPermissionSnapshot
): InsightsTab | null {
  const fallback = firstAllowedInsightsTab(perms);
  if (!fallback) return null;
  if (tabParam === "sales" && perms.canViewSales) return "sales";
  if (tabParam === "purchases" && perms.canViewPurchases) return "purchases";
  return fallback;
}

export type InsightsHubCapabilities = {
  canViewInsights: boolean;
  canAskAi: boolean;
  canGenerateReport: boolean;
  canViewDashboard: boolean;
  canViewSales: boolean;
  canRetryFbr: boolean;
  canViewPurchases: boolean;
  canViewCollectionsOverview: boolean;
  canViewReceivables: boolean;
  canViewCollections: boolean;
  canViewBankRec: boolean;
  canViewWhatsAppBilling: boolean;
  canViewWhatsAppInbox: boolean;
  canViewEmailCenter: boolean;
  canViewEmailBilling: boolean;
  canViewEmailInbox: boolean;
  canViewUsage: boolean;
  canViewUsers: boolean;
  canViewInventory: boolean;
  canViewApprovals: boolean;
  canViewSalesImports: boolean;
  canViewPurchaseImports: boolean;
};

export function resolveInsightsHubCapabilities(
  resolved: ResolvedPermissions
): InsightsHubCapabilities {
  const canViewSales = hasPermission(SALES_VIEW, resolved);
  const canViewPurchases =
    hasPermission(PO_VIEW, resolved) ||
    hasPermission(GRN_VIEW, resolved) ||
    hasPermission(PI_VIEW, resolved);
  const canViewCollectionsOverview = hasPermission("collections.view" as PermissionKey, resolved);
  const canViewReceivables = hasPermission("collections.receivables.view" as PermissionKey, resolved);

  return {
    canViewInsights: hasPermission(INSIGHTS_VIEW, resolved),
    canAskAi: hasPermission(ASK_AI, resolved),
    canGenerateReport: hasPermission(REPORT_EXPORT, resolved),
    canViewDashboard: hasPermission(DASHBOARD_VIEW, resolved),
    canViewSales,
    canRetryFbr: hasPermission("sales.sale_invoice.fiscalize" as PermissionKey, resolved),
    canViewPurchases,
    canViewCollectionsOverview,
    canViewReceivables,
    canViewCollections: canViewCollectionsOverview || canViewReceivables,
    canViewBankRec: hasPermission("collections.bank_statement.view" as PermissionKey, resolved),
    canViewWhatsAppBilling: hasPermission("collections.whatsapp.view" as PermissionKey, resolved),
    canViewWhatsAppInbox: hasPermission("whatsapp.inbox.view" as PermissionKey, resolved),
    canViewEmailCenter: hasPermission("settings.email.view" as PermissionKey, resolved),
    canViewEmailBilling: hasPermission("collections.email.view" as PermissionKey, resolved),
    canViewEmailInbox: hasPermission("email.inbox.view" as PermissionKey, resolved),
    canViewUsage: hasPermission("settings.usage.view" as PermissionKey, resolved),
    canViewUsers: hasPermission("settings.users.view" as PermissionKey, resolved),
    canViewInventory:
      hasPermission("maintain.items.view" as PermissionKey, resolved) ||
      hasPermission("inventory.add.view" as PermissionKey, resolved),
    canViewApprovals:
      hasPermission("sales.sale_invoice.post" as PermissionKey, resolved) ||
      hasPermission("sales.sale_invoice.approve_fiscalize" as PermissionKey, resolved),
    canViewSalesImports: hasPermission("sales.import.view" as PermissionKey, resolved),
    canViewPurchaseImports: hasPermission("purchases.import.view" as PermissionKey, resolved),
  };
}
