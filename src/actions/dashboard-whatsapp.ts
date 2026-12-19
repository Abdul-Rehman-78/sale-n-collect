"use server";

import { resolveInsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { billingLogStats } from "@/lib/collections/whatsapp-billing/service";
import type { BillingLogSummary } from "@/lib/collections/whatsapp-billing/types";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { requireTenantId } from "@/lib/tenant-scope";

const DASHBOARD_VIEW = "main.dashboard.view" as PermissionKey;

/**
 * Delivery counts for one Karachi day, for the dashboard WhatsApp widget. It calls the same `billingLogStats`
 * the WhatsApp Billing delivery history uses, with from = to = day, so a selected day matches `logDay=<day>` there.
 */
export async function loadDashboardWhatsAppDay(
  day: string
): Promise<{ ok: true; day: string; summary: BillingLogSummary } | { ok: false; message: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { ok: false, message: "Invalid date." };
  }

  const { permissions } = await requireSessionPermissions();
  if (!hasPermission(DASHBOARD_VIEW, permissions)) {
    return { ok: false, message: "You do not have permission to view the dashboard." };
  }
  const caps = resolveInsightsHubCapabilities(permissions);
  if (!caps.canViewWhatsAppBilling) {
    return { ok: false, message: "You do not have permission to view WhatsApp delivery logs." };
  }

  try {
    const tenantId = (await requireTenantId("Dashboard")).trim();
    const stats = await billingLogStats(tenantId, { from: day, to: day });
    return { ok: true, day, summary: stats.summary };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not load WhatsApp delivery figures for this day.",
    };
  }
}
