import type { PermissionKey } from "@/lib/permissions/catalog";
import type { InsightsWidgetId } from "./types";

export type InsightsCommandJumpItem = {
  id: InsightsWidgetId;
  title: string;
  subtitle: string;
  badge: string;
  href: string;
  keywords: string[];
};

const ALL_INSIGHTS_COMMANDS: readonly {
  id: InsightsWidgetId;
  title: string;
  subtitle: string;
  badge: string;
  requiredAny: readonly string[];
  keywords: string[];
}[] = [
  {
    id: "sales-fbr",
    title: "Insights › Sales & FBR",
    subtitle: "Revenue trend, fiscalization rate, PRAL failures",
    badge: "Finance",
    requiredAny: ["sales.sale_invoice.view", "main.dashboard.view"],
    keywords: ["insights", "sales", "fbr", "pral", "fiscalize", "revenue", "top customers"],
  },
  {
    id: "purchases",
    title: "Insights › Purchases & Suppliers",
    subtitle: "Net PI spend, PO pipeline, overdue vendor bills",
    badge: "Finance",
    requiredAny: ["purchases.purchase_invoice.view", "purchases.purchase_order.view", "purchases.goods_receipt.view"],
    keywords: ["insights", "purchases", "suppliers", "vendors", "po", "grn", "khareedari"],
  },
  {
    id: "collections",
    title: "Insights › Collections & Ageing",
    subtitle: "Receivables recovery, overdue ageing, due in 7 days",
    badge: "Cashflow",
    requiredAny: ["collections.view", "collections.receivables.view"],
    keywords: ["insights", "collections", "receivables", "overdue", "ageing", "udhar", "baqaya"],
  },
  {
    id: "bank-rec",
    title: "Insights › Bank Reconciliation",
    subtitle: "Credits vs debits, closing balance, unmatched credits",
    badge: "Cashflow",
    requiredAny: ["collections.bank_statement.view"],
    keywords: ["insights", "bank", "reconciliation", "bank statement", "credits", "unmatched", "closing balance"],
  },
  {
    id: "whatsapp",
    title: "Insights › WhatsApp Delivery & Inbox",
    subtitle: "Delivery reach rate, 7-day strip, failed logs, handoffs",
    badge: "Comms",
    requiredAny: ["collections.whatsapp.view", "whatsapp.inbox.view"],
    keywords: ["insights", "whatsapp", "delivery", "reached", "templates", "handoff", "wa messages"],
  },
  {
    id: "email",
    title: "Insights › Email Delivery & Quotas",
    subtitle: "Daily quota allowance, send routes, email history",
    badge: "Comms",
    requiredAny: ["settings.email.view", "collections.email.view", "email.inbox.view"],
    keywords: ["insights", "email", "delivery", "quota", "allowance", "smtp", "resend", "email history"],
  },
  {
    id: "storage",
    title: "Insights › Storage & Quota",
    subtitle: "Files vs database size, cap level, largest tables",
    badge: "Workspace",
    requiredAny: ["settings.usage.view"],
    keywords: ["insights", "storage", "quota", "space", "database", "tables", "files", "usage"],
  },
  {
    id: "activity",
    title: "Insights › Team Activity & Seats",
    subtitle: "Daily PKT active hours, top teammates, seat limits",
    badge: "Workspace",
    requiredAny: ["settings.usage.view"],
    keywords: ["insights", "activity", "active time", "team", "hours", "seats", "plan limits"],
  },
  {
    id: "operations",
    title: "Insights › Inventory, Approvals & Imports",
    subtitle: "Low stock alerts, HS coverage, approvals, pending imports",
    badge: "Operations",
    requiredAny: [
      "maintain.items.view",
      "inventory.add.view",
      "sales.sale_invoice.post",
      "sales.sale_invoice.approve_fiscalize",
      "sales.import.view",
      "purchases.import.view",
    ],
    keywords: ["insights", "inventory", "stock", "approvals", "imports", "hs code", "low stock"],
  },
];

export function buildInsightsCommandItems(
  permissionKeys?: readonly PermissionKey[],
  permissionBypass = false
): InsightsCommandJumpItem[] {
  const keySet = new Set<string>(permissionKeys ?? []);
  if (!permissionBypass && !keySet.has("main.ai.view")) {
    return [];
  }
  return ALL_INSIGHTS_COMMANDS.filter(
    (item) => permissionBypass || item.requiredAny.some((k) => keySet.has(k))
  ).map((item) => ({
    id: item.id,
    title: item.title,
    subtitle: item.subtitle,
    badge: item.badge,
    href: `/ai?focus=${encodeURIComponent(item.id)}`,
    keywords: item.keywords,
  }));
}
