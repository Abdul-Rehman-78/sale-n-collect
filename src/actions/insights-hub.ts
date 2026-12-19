"use server";

import { getCollectionsOverview } from "@/actions/collections";
import { getFiscalizeApprovalStats } from "@/actions/fiscalize-approvals";
import { resolveInsightsHubCapabilities, type InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { buildActivitySummaryResult, type RawActivitySummaryRow } from "@/lib/activity/aggregate";
import { clearAccountSetting, getAccountSettingCached, setAccountSetting } from "@/lib/app-settings";
import { listEmailLog } from "@/lib/collections/email-billing/service";
import { billingLogStats, listBillingLog } from "@/lib/collections/whatsapp-billing/service";
import type { BillingLogRow, BillingLogStats } from "@/lib/collections/whatsapp-billing/types";
import { meterCpu } from "@/lib/cpu-meter";
import { listActivity } from "@/lib/email-center/activity/list";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { getCompanyStorageSummaryCached } from "@/lib/storage-quota/server";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { requireTenantId } from "@/lib/tenant-scope";
import {
  insightsLayoutSettingKey,
  isDefaultInsightsLayout,
  parseInsightsLayout,
  sanitizeInsightsLayout,
} from "@/lib/insights-hub/layout-prefs";
import { capsKey, createInsightsHubCache, hubKey } from "@/lib/insights-hub/hub-cache";
import { parseInsightsRangePreset, resolveInsightsRange } from "@/lib/insights-hub/loaders/range";
import { loadInsightsHubTier1 } from "@/lib/insights-hub/loaders/tier1";
import { isWidgetPermitted } from "@/lib/insights-hub/registry";
import type {
  InsightsHubState,
  InsightsInspectDetail,
  InsightsLayoutPreference,
  InsightsRangePreset,
  InsightsWidgetId,
} from "@/lib/insights-hub/types";

const INSIGHTS_VIEW = "main.ai.view" as PermissionKey;

// Inspect-sheet payloads and WhatsApp day drill-downs. Both repeat reads the hub already made, so they reuse
// the same short TTL. Failures throw inside the cached loader and are never stored.
const widgetDetailCache = createInsightsHubCache<InsightsInspectDetail>("detail");
const whatsappDayCache = createInsightsHubCache<{ stats: BillingLogStats; recentLogs: BillingLogRow[] }>(
  "whatsapp-day"
);

type ResolvedRange = ReturnType<typeof resolveInsightsRange>;

export async function getInsightsHubLayoutForSession(): Promise<InsightsLayoutPreference> {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(INSIGHTS_VIEW, permissions);
  const tenantId = (await requireTenantId("InsightsHub")).trim();
  const raw = await getAccountSettingCached(insightsLayoutSettingKey(user.id, tenantId));
  return parseInsightsLayout(raw);
}

export async function saveInsightsHubLayout(
  input: unknown
): Promise<{ ok: true; layout: InsightsLayoutPreference } | { ok: false; message: string }> {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(INSIGHTS_VIEW, permissions);
  const tenantId = (await requireTenantId("InsightsHub")).trim();
  const layout = sanitizeInsightsLayout(input);
  const key = insightsLayoutSettingKey(user.id, tenantId);
  if (isDefaultInsightsLayout(layout)) {
    await clearAccountSetting(key);
  } else {
    await setAccountSetting(key, JSON.stringify(layout));
  }
  return { ok: true, layout };
}

export async function loadInsightsHubInitial(
  rangeInput?: InsightsRangePreset
): Promise<InsightsHubState> {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(INSIGHTS_VIEW, permissions);
  const tenantId = (await requireTenantId("InsightsHub")).trim();
  const caps: InsightsHubCapabilities = resolveInsightsHubCapabilities(permissions);
  const preset = parseInsightsRangePreset(rangeInput);
  const range = resolveInsightsRange(preset);

  const widgets = await meterCpu("action:insights-hub.tier1", () =>
    loadInsightsHubTier1({
      tenantId,
      userId: user.id,
      role: user.role,
      caps,
      range,
      deferredTier2Loading: true,
    })
  );

  return {
    range: {
      preset: range.preset,
      label: range.label,
      compareLabel: range.compareLabel,
      from: range.from,
      to: range.to,
      prevFrom: range.prevFrom,
      prevTo: range.prevTo,
      today: range.today,
      activityFrom: range.activityFrom,
      activityTo: range.activityTo,
      activityPrevFrom: range.activityPrevFrom,
      activityPrevTo: range.activityPrevTo,
    },
    loadedAt: new Date().toISOString(),
    capabilities: caps,
    widgets,
  };
}

type DetailInput = {
  widgetId: InsightsWidgetId;
  tenantId: string;
  userId: string;
  role: string;
  caps: InsightsHubCapabilities;
  range: ResolvedRange;
};

async function buildWidgetDetail(input: DetailInput): Promise<InsightsInspectDetail> {
  const { widgetId, tenantId, userId, role, caps, range } = input;

  switch (widgetId) {
    case "whatsapp": {
      const [stats, logs] = await Promise.all([
        caps.canViewWhatsAppBilling
          ? billingLogStats(tenantId, { from: range.from, to: range.to })
          : Promise.resolve({
              summary: { total: 0, queued: 0, sent: 0, delivered: 0, read: 0, failed: 0, unreachable: 0, amountReminded: 0 },
              byTemplate: [],
              week: [],
            }),
        caps.canViewWhatsAppBilling
          ? listBillingLog(tenantId, { page: 1, pageSize: 40 })
          : Promise.resolve({ rows: [], total: 0, capped: false }),
      ]);
      return { widgetId: "whatsapp", stats, logs: logs.rows };
    }

    case "email": {
      const [activityPage, billingPage] = await Promise.all([
        caps.canViewEmailCenter || caps.canViewEmailInbox
          ? listActivity(tenantId, { limit: 40 })
          : Promise.resolve({ rows: [], nextCursor: null }),
        caps.canViewEmailBilling
          ? listEmailLog(tenantId, { from: range.from, to: range.to, page: 1, pageSize: 30 })
          : Promise.resolve({ rows: [], total: 0, schemaReady: true, summary: { sentToday: 0, failed: 0, unreachable: 0, amountReminded: 0 } }),
      ]);
      return {
        widgetId: "email",
        activity: activityPage.rows,
        billingLogs: billingPage.rows,
      };
    }

    case "storage": {
      const summary = await getCompanyStorageSummaryCached(tenantId);
      return { widgetId: "storage", summary };
    }

    case "activity": {
      const { data, error } = await getSupabaseServiceRole().rpc("superadmin_activity_summary", {
        p_from_day: range.activityFrom,
        p_to_day: range.activityTo,
        p_tenant_id: tenantId,
      });
      if (error) throw new Error(error.message || "Could not load user activity.");
      const result = await buildActivitySummaryResult(
        (data ?? []) as RawActivitySummaryRow[],
        range.activityFrom,
        range.activityTo
      );
      return {
        widgetId: "activity",
        users: result.byUserSummary,
        fromDay: result.fromDay,
        toDay: result.toDay,
      };
    }

    case "collections": {
      if (caps.canViewCollectionsOverview) {
        const ov = await getCollectionsOverview(range.collectionsPeriod);
        return {
          widgetId: "collections",
          priorityReceivables: ov.priorityReceivables,
          ageing: ov.ageing,
        };
      }
      return { widgetId: "collections", priorityReceivables: [], ageing: [] };
    }

    case "sales-fbr":
    case "purchases":
    case "bank-rec":
    case "operations": {
      const tier1 = await loadInsightsHubTier1({
        tenantId,
        userId,
        role,
        caps,
        range,
        deferredTier2Loading: false,
        onlyWidgets: new Set([widgetId]),
      });
      if (widgetId === "sales-fbr" && tier1["sales-fbr"].status === "ok") {
        return {
          widgetId: "sales-fbr",
          failedInvoices: tier1["sales-fbr"].data.topFailedInvoices,
          recentInvoices: tier1["sales-fbr"].data.recentInvoices,
        };
      }
      if (widgetId === "purchases" && tier1.purchases.status === "ok") {
        return {
          widgetId: "purchases",
          topVendors: tier1.purchases.data.topVendors,
          pipeline: tier1.purchases.data.pipeline,
        };
      }
      if (widgetId === "bank-rec" && tier1["bank-rec"].status === "ok") {
        return {
          widgetId: "bank-rec",
          statements: tier1["bank-rec"].data.recentStatements,
          topClients: tier1["bank-rec"].data.dashboard.topClients,
        };
      }
      if (widgetId === "operations" && tier1.operations.status === "ok") {
        return {
          widgetId: "operations",
          inventoryAlerts: tier1.operations.data.inventory.alerts,
          pendingImports: tier1.operations.data.imports.recentPending,
        };
      }
      throw new Error("Widget details are currently unavailable.");
    }
  }

  throw new Error("Unknown widget.");
}

export async function loadInsightsWidgetDetail(
  widgetId: InsightsWidgetId,
  rangeInput?: InsightsRangePreset
): Promise<{ ok: true; detail: InsightsInspectDetail } | { ok: false; message: string }> {
  const { user, permissions } = await requireSessionPermissions();
  guardPermission(INSIGHTS_VIEW, permissions);
  const tenantId = (await requireTenantId("InsightsHub")).trim();
  const caps = resolveInsightsHubCapabilities(permissions);

  if (!isWidgetPermitted(widgetId, caps)) {
    return { ok: false, message: "You do not have permission to inspect this module." };
  }

  const range = resolveInsightsRange(parseInsightsRangePreset(rangeInput));

  try {
    const detail = await widgetDetailCache.get(
      hubKey(tenantId, user.id, widgetId, range.preset, range.today, capsKey(caps)),
      () => buildWidgetDetail({ widgetId, tenantId, userId: user.id, role: user.role, caps, range })
    );
    return { ok: true, detail };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not load details.",
    };
  }
}

export async function refreshApprovalsSummaryAction() {
  const { permissions } = await requireSessionPermissions();
  guardPermission(INSIGHTS_VIEW, permissions);
  return getFiscalizeApprovalStats();
}

export async function loadInsightsWhatsAppDay(day: string): Promise<
  | { ok: true; day: string; stats: BillingLogStats; recentLogs: BillingLogRow[] }
  | { ok: false; message: string }
> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return { ok: false, message: "Invalid date." };
  }

  const { permissions } = await requireSessionPermissions();
  guardPermission(INSIGHTS_VIEW, permissions);
  const tenantId = (await requireTenantId("InsightsHub")).trim();
  const caps = resolveInsightsHubCapabilities(permissions);

  if (!caps.canViewWhatsAppBilling) {
    return { ok: false, message: "You do not have permission to view WhatsApp delivery logs." };
  }

  try {
    const dayRead = await whatsappDayCache.get(hubKey(tenantId, day), () =>
      meterCpu("action:insights-hub.whatsapp-day", async () => {
        const [stats, logsResult] = await Promise.all([
          billingLogStats(tenantId, { from: day, to: day }),
          listBillingLog(tenantId, { from: day, to: day, page: 1, pageSize: 10 }),
        ]);
        return { stats, recentLogs: logsResult.rows.slice(0, 10) };
      })
    );
    return { ok: true, day, stats: dayRead.stats, recentLogs: dayRead.recentLogs };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not load WhatsApp delivery logs for this day.",
    };
  }
}
