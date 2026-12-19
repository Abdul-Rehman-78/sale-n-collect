import "server-only";

import type { SuperadminDailyActivityResult } from "@/actions/superadmin-analytics";
import { effectiveActiveSendKey } from "@/components/email-center/org/view-model";
import type { InsightsHubCapabilities } from "@/lib/analytics/insights-permissions";
import { buildActivitySummaryResult, type RawActivitySummaryRow } from "@/lib/activity/aggregate";
import { listEmailLog, emailDailyUsage } from "@/lib/collections/email-billing/service";
import { billingLogStats, listBillingLog } from "@/lib/collections/whatsapp-billing/service";
import { createEmailCenterStores, loadPlatformProviderViews } from "@/lib/email-center/store";
import { listActivity } from "@/lib/email-center/activity/list";
import { readEnvResendApiKeys } from "@/lib/email-center/engine/resolve-route";
import { getUsageSummary } from "@/lib/email-center/quota";
import { getCompanyPlanSummary } from "@/lib/plans-server";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { loadCompanyWhatsAppConnectionCached } from "@/lib/whatsapp/company-connection";
import type {
  ActivityInsightData,
  EmailInsightData,
  InsightsWidgetDataMap,
  InsightsWidgetId,
  WhatsAppInsightData,
} from "../types";
import { capsKey, createInsightsHubCache, hubKey } from "../hub-cache";
import type { resolveInsightsRange } from "./range";

type ResolvedRange = ReturnType<typeof resolveInsightsRange>;

// Tier 2 reads are the ones most often repeated (a WhatsApp or email panel reloaded, or the sheet re-opened),
// so each family keeps its own short cache. Loaders throw on failure, so failures are not cached.
const activityHubCache = createInsightsHubCache<ActivityInsightData>("activity");
const whatsappHubCache = createInsightsHubCache<WhatsAppInsightData>("whatsapp");
const emailHubCache = createInsightsHubCache<EmailInsightData>("email");

async function queryCompanyActivityWindow(
  tenantId: string,
  fromDay: string,
  toDay: string
): Promise<SuperadminDailyActivityResult> {
  const { data, error } = await getSupabaseServiceRole().rpc("superadmin_activity_summary", {
    p_from_day: fromDay,
    p_to_day: toDay,
    p_tenant_id: tenantId,
  });
  if (error) {
    throw new Error(error.message || "Could not load active time analytics.");
  }
  return buildActivitySummaryResult((data ?? []) as RawActivitySummaryRow[], fromDay, toDay);
}

async function loadActivityData(tenantId: string, range: ResolvedRange): Promise<ActivityInsightData> {
  const [cur, prev, planSummary] = await Promise.all([
    queryCompanyActivityWindow(tenantId, range.activityFrom, range.activityTo),
    queryCompanyActivityWindow(tenantId, range.activityPrevFrom, range.activityPrevTo),
    getCompanyPlanSummary(tenantId).catch(() => null),
  ]);

  return {
    fromDay: cur.fromDay,
    toDay: cur.toDay,
    kpis: {
      totalActiveSeconds: cur.kpis.totalActiveSeconds,
      activeUsersCount: cur.kpis.activeUsersCount,
      avgActiveSecondsPerUser: cur.kpis.avgActiveSecondsPerUser,
    },
    prevKpis: {
      totalActiveSeconds: prev.kpis.totalActiveSeconds,
      activeUsersCount: prev.kpis.activeUsersCount,
      avgActiveSecondsPerUser: prev.kpis.avgActiveSecondsPerUser,
    },
    dailySeries: cur.dailySeries,
    topUsers: cur.byUserSummary.slice(0, 12),
    seats: planSummary
      ? {
          planName: planSummary.plan?.name ?? null,
          activeMembers: planSummary.seats.activeMembers,
          pendingInvites: planSummary.seats.pendingInvites,
          usedSeats: planSummary.seats.used,
          effectiveLimit: planSummary.seats.limit,
        }
      : null,
  };
}

async function loadWhatsAppInboxSummary(
  tenantId: string,
  userId: string
): Promise<WhatsAppInsightData["inbox"]> {
  const empty: WhatsAppInsightData["inbox"] = {
    available: false,
    openConversations: 0,
    unreadCount: 0,
    needsHumanCount: 0,
    handoffPreviews: [],
  };

  try {
    const conn = await loadCompanyWhatsAppConnectionCached(tenantId);
    const phoneNumberId = conn?.accountSource === "own" ? conn.phoneNumberId?.trim() : "";
    if (!phoneNumberId || !conn?.accessTokenEncrypted) return empty;

    const sb = getSupabaseServiceRole();
    const [openRes, handoffRes, unreadRes] = await Promise.all([
      sb
        .from("WhatsAppConversation")
        .select("id", { count: "exact", head: true })
        .eq("tenantId", tenantId)
        .eq("phoneNumberId", phoneNumberId),
      sb
        .from("WhatsAppConversation")
        .select("id,profileName,recipient,preview,lastMessageAt", { count: "exact" })
        .eq("tenantId", tenantId)
        .eq("phoneNumberId", phoneNumberId)
        .eq("needsHuman", true)
        .order("lastMessageAt", { ascending: false })
        .limit(3),
      sb.rpc("unread_whatsapp_inbox", {
        p_tenant: tenantId,
        p_phone: phoneNumberId,
        p_user: userId,
      }),
    ]);

    const handoffs = (handoffRes.data ?? []) as Array<{
      id: string;
      profileName?: string | null;
      recipient?: string | null;
      preview?: string | null;
      lastMessageAt?: string | null;
    }>;

    return {
      available: true,
      openConversations: openRes.count ?? 0,
      unreadCount: typeof unreadRes.data === "number" ? unreadRes.data : 0,
      needsHumanCount: handoffRes.count ?? handoffs.length,
      handoffPreviews: handoffs.map((row) => {
        const rec = String(row.recipient ?? "");
        const formatted = rec.startsWith("+") ? rec : rec ? `+${rec}` : "";
        return {
          id: String(row.id),
          name: row.profileName?.trim() || formatted || "Customer",
          recipient: rec,
          preview: row.preview ?? "",
          lastMessageAt: row.lastMessageAt ?? null,
        };
      }),
    };
  } catch {
    return empty;
  }
}

async function loadWhatsAppData(
  tenantId: string,
  userId: string,
  caps: InsightsHubCapabilities,
  range: ResolvedRange
): Promise<WhatsAppInsightData> {
  const [stats, logsResult, inbox] = await Promise.all([
    caps.canViewWhatsAppBilling
      ? billingLogStats(tenantId, { from: range.from, to: range.to })
      : Promise.resolve({
          summary: { total: 0, queued: 0, sent: 0, delivered: 0, read: 0, failed: 0, unreachable: 0, amountReminded: 0 },
          byTemplate: [],
          week: [],
        }),
    caps.canViewWhatsAppBilling
      ? listBillingLog(tenantId, { page: 1, pageSize: 10 })
      : Promise.resolve({ rows: [], total: 0, capped: false }),
    caps.canViewWhatsAppInbox
      ? loadWhatsAppInboxSummary(tenantId, userId)
      : Promise.resolve({
          available: false,
          openConversations: 0,
          unreadCount: 0,
          needsHumanCount: 0,
          handoffPreviews: [],
        }),
  ]);

  return {
    stats,
    recentLogs: logsResult.rows,
    inbox,
  };
}

async function loadEmailData(
  tenantId: string,
  caps: InsightsHubCapabilities,
  range: ResolvedRange
): Promise<EmailInsightData> {
  const centerAllowed = caps.canViewEmailCenter || caps.canViewEmailInbox;
  const billingAllowed = caps.canViewEmailBilling;

  const stores = createEmailCenterStores();
  const [centerRes, billingRes] = await Promise.all([
    centerAllowed
      ? Promise.all([
          listActivity(tenantId, { limit: 15 }),
          getUsageSummary(tenantId, new Date()),
          stores.connections.listConnectionStates(tenantId),
          loadPlatformProviderViews(),
        ])
      : Promise.resolve(null),
    billingAllowed
      ? Promise.all([
          listEmailLog(tenantId, { from: range.from, to: range.to, page: 1, pageSize: 10 }),
          emailDailyUsage(tenantId),
        ])
      : Promise.resolve(null),
  ]);

  let activeSendKey = "";
  let activeRouteHealth: EmailInsightData["activeRouteHealth"] = "not_configured";
  let allowance: EmailInsightData["allowance"] = null;
  let recentActivity: EmailInsightData["recentActivity"] = [];

  if (centerRes) {
    const [activityPage, quota, states, platformProviders] = centerRes;
    const platformResend = platformProviders.find((v) => v.provider === "resend");
    const managedAvailable =
      (platformResend?.enabled === true && platformResend.hasApiKeys) ||
      readEnvResendApiKeys(process.env).length > 0;

    activeSendKey = effectiveActiveSendKey(
      states.map((s) => ({ connectionKey: s.connectionKey, active: s.active })),
      managedAvailable
    );
    const activeState = states.find((s) => s.connectionKey === activeSendKey);
    activeRouteHealth =
      activeSendKey === "managed_send"
        ? managedAvailable
          ? "managed_ready"
          : "not_configured"
        : (activeState?.health ?? "not_configured");

    allowance = {
      mode: quota.mode,
      timezone: quota.timezone,
      resetsAt: quota.resetsAt.toISOString(),
      pooled: quota.pooled,
      lanes: [quota.lanes.manual, quota.lanes.automation],
    };
    recentActivity = activityPage.rows;
  }

  let billingUsage: EmailInsightData["billingUsage"] = null;
  let billingSummary: EmailInsightData["billingSummary"] = null;
  let recentBillingLogs: EmailInsightData["recentBillingLogs"] = [];

  if (billingRes) {
    const [logPage, dailyUsage] = billingRes;
    billingUsage = dailyUsage;
    billingSummary = {
      ...logPage.summary,
      total: logPage.total,
    };
    recentBillingLogs = logPage.rows;
  }

  // Unified summary counts from whichever email ledger is available
  let total = recentActivity.length;
  let outbound = 0;
  let inbound = 0;
  let deliveredOrSent = 0;
  let failed = 0;
  let queued = 0;

  if (recentActivity.length > 0) {
    for (const row of recentActivity) {
      if (row.direction === "inbound") inbound += 1;
      else outbound += 1;
      if (row.status === "sent" || row.status === "delivered" || row.status === "opened" || row.status === "received") {
        deliveredOrSent += 1;
      } else if (row.status === "failed" || row.status === "bounced" || row.status === "complained" || row.status === "blocked") {
        failed += 1;
      } else if (row.status === "queued") {
        queued += 1;
      }
    }
  } else if (billingSummary) {
    total = billingSummary.total;
    outbound = billingSummary.total;
    deliveredOrSent = billingSummary.sentToday;
    failed = billingSummary.failed;
  }

  return {
    centerAvailable: centerAllowed,
    billingAvailable: billingAllowed,
    activeSendKey,
    activeRouteHealth,
    totals: { total, outbound, inbound, deliveredOrSent, failed, queued },
    allowance,
    billingUsage,
    billingSummary,
    recentActivity,
    recentBillingLogs,
  };
}

export async function loadInsightsHubTier2(args: {
  tenantId: string;
  userId: string;
  caps: InsightsHubCapabilities;
  range: ResolvedRange;
  onlyWidgets?: ReadonlySet<InsightsWidgetId>;
}): Promise<Partial<InsightsWidgetDataMap>> {
  const { tenantId, userId, caps, range, onlyWidgets } = args;
  const want = (id: InsightsWidgetId) => !onlyWidgets || onlyWidgets.has(id);

  const allowActivity = caps.canViewUsage && want("activity");
  const allowWhatsApp = (caps.canViewWhatsAppBilling || caps.canViewWhatsAppInbox) && want("whatsapp");
  const allowEmail =
    (caps.canViewEmailCenter || caps.canViewEmailBilling || caps.canViewEmailInbox) && want("email");

  const [activitySettled, whatsappSettled, emailSettled] = await Promise.allSettled([
    allowActivity
      ? activityHubCache.get(hubKey(tenantId, range.preset, range.today), () => loadActivityData(tenantId, range))
      : Promise.resolve(null),
    allowWhatsApp
      ? whatsappHubCache.get(
          hubKey(
            tenantId,
            userId,
            capsKey({ billing: caps.canViewWhatsAppBilling, inbox: caps.canViewWhatsAppInbox }),
            range.preset,
            range.today
          ),
          () => loadWhatsAppData(tenantId, userId, caps, range)
        )
      : Promise.resolve(null),
    allowEmail
      ? emailHubCache.get(
          hubKey(
            tenantId,
            capsKey({
              center: caps.canViewEmailCenter,
              billing: caps.canViewEmailBilling,
              inbox: caps.canViewEmailInbox,
            }),
            range.preset,
            range.today
          ),
          () => loadEmailData(tenantId, caps, range)
        )
      : Promise.resolve(null),
  ]);

  const out: Partial<InsightsWidgetDataMap> = {};

  if (want("activity")) {
    out.activity = !caps.canViewUsage
      ? { status: "forbidden" }
      : activitySettled.status === "fulfilled" && activitySettled.value
        ? { status: "ok", data: activitySettled.value }
        : { status: "error", message: "Could not load team activity." };
  }

  if (want("whatsapp")) {
    const allowed = caps.canViewWhatsAppBilling || caps.canViewWhatsAppInbox;
    out.whatsapp = !allowed
      ? { status: "forbidden" }
      : whatsappSettled.status === "fulfilled" && whatsappSettled.value
        ? { status: "ok", data: whatsappSettled.value }
        : { status: "error", message: "Could not load WhatsApp delivery data." };
  }

  if (want("email")) {
    const allowed = caps.canViewEmailCenter || caps.canViewEmailBilling || caps.canViewEmailInbox;
    out.email = !allowed
      ? { status: "forbidden" }
      : emailSettled.status === "fulfilled" && emailSettled.value
        ? { status: "ok", data: emailSettled.value }
        : { status: "error", message: "Could not load email delivery history." };
  }

  return out;
}
