"use server";

import type { SuperadminDailyActivityResult } from "@/actions/superadmin-analytics";
import { buildActivitySummaryResult, type RawActivitySummaryRow } from "@/lib/activity/aggregate";
import {
  formatActiveDuration,
  formatPktTime,
  isValidDayKey,
  listDayKeysBetween,
  resolveActivityRange,
  shiftDayKey,
} from "@/lib/activity/format";
import { meterCpu } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import { getCompanyStorageSummary } from "@/lib/storage-quota/server";
import type { CompanyStorageSummary } from "@/lib/storage-quota/types";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { requireTenantId } from "@/lib/tenant-scope";

async function requireCompanyUsageTenantId(): Promise<string> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("settings.usage.view" as PermissionKey, permissions);
  const tenantId = (await requireTenantId("CompanyUsage")).trim();
  if (!tenantId) {
    throw new Error("Company context is required.");
  }
  return tenantId;
}

async function queryCompanyActivity(
  tenantId: string,
  fromDayInput?: string,
  toDayInput?: string,
): Promise<SuperadminDailyActivityResult> {
  const defaultRange = resolveActivityRange("7d");
  const fromDay = isValidDayKey(fromDayInput) ? fromDayInput.trim() : defaultRange.fromDay;
  const toDay = isValidDayKey(toDayInput) ? toDayInput.trim() : defaultRange.toDay;
  const clamped = resolveActivityRange("custom", fromDay, toDay);

  const { data, error } = await getSupabaseServiceRole().rpc("superadmin_activity_summary", {
    p_from_day: clamped.fromDay,
    p_to_day: clamped.toDay,
    p_tenant_id: tenantId,
  });
  if (error) {
    throw new Error(error.message || "Could not load active time analytics.");
  }

  const rawRows = (data ?? []) as RawActivitySummaryRow[];
  return buildActivitySummaryResult(rawRows, clamped.fromDay, clamped.toDay);
}

function csvCell(value: unknown): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function getCompanyDailyActivity(input: {
  fromDay?: string;
  toDay?: string;
}): Promise<SuperadminDailyActivityResult> {
  const tenantId = await requireCompanyUsageTenantId();
  return meterCpu("action:company-usage.activity", () =>
    queryCompanyActivity(tenantId, input.fromDay, input.toDay),
  );
}

export async function exportCompanyDailyActivityCsv(input: {
  fromDay?: string;
  toDay?: string;
}): Promise<{ filename: string; csv: string }> {
  const tenantId = await requireCompanyUsageTenantId();
  const result = await meterCpu("action:company-usage.activity", () =>
    queryCompanyActivity(tenantId, input.fromDay, input.toDay),
  );

  const header = [
    "Date (PKT)",
    "Company",
    "Tenant ID",
    "User",
    "Email",
    "Role",
    "Active Duration",
    "Active Minutes",
    "Active Seconds",
    "Sessions",
    "First Seen (PKT)",
    "Last Seen (PKT)",
  ];
  const lines = [
    header.map(csvCell).join(","),
    ...result.byUserDay.map((row) =>
      [
        row.dayKey,
        row.companyName,
        row.tenantId,
        row.userName,
        row.userEmail,
        row.userRole,
        formatActiveDuration(row.activeSeconds),
        Math.round(row.activeSeconds / 60),
        row.activeSeconds,
        row.sessionCount,
        formatPktTime(row.firstSeenAt),
        formatPktTime(row.lastSeenAt),
      ]
        .map(csvCell)
        .join(","),
    ),
  ];

  const safeTenant = tenantId.replace(/[^a-zA-Z0-9_-]/g, "-");
  return {
    filename: `active-time_${safeTenant}_${result.fromDay}_to_${result.toDay}.csv`,
    csv: lines.join("\r\n"),
  };
}

export type CompanyUsagePageData = {
  companyName: string;
  storage: CompanyStorageSummary;
  initialActivity: SuperadminDailyActivityResult;
  initialPrevKpis: SuperadminDailyActivityResult["kpis"];
};

export async function getCompanyUsagePageData(): Promise<CompanyUsagePageData> {
  const tenantId = await requireCompanyUsageTenantId();
  const range = resolveActivityRange("7d");
  const len = listDayKeysBetween(range.fromDay, range.toDay).length || 7;
  const prevFrom = shiftDayKey(range.fromDay, -len);
  const prevTo = shiftDayKey(range.fromDay, -1);

  const [company, storage, initialActivity, prevActivity] = await Promise.all([
    db.company.findFirst({ where: { tenantId } }),
    getCompanyStorageSummary(tenantId),
    queryCompanyActivity(tenantId, range.fromDay, range.toDay),
    queryCompanyActivity(tenantId, prevFrom, prevTo),
  ]);

  return {
    companyName: company?.name?.trim() || "",
    storage,
    initialActivity,
    initialPrevKpis: prevActivity.kpis,
  };
}
