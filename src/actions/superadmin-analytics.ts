"use server";

import { revalidatePath } from "next/cache";
import { getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";
import { requireSuperadmin } from "@/lib/auth/session";
import { meterCpu } from "@/lib/cpu-meter";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { getCompanyPlanSummary, type CompanyPlanSummary } from "@/lib/plans-server";
import { buildWhatsAppCostExportFile } from "@/lib/whatsapp/pricing/cost-excel";
import {
  loadOrganizationWhatsAppCost,
  saveTenantPricingSettings,
} from "@/lib/whatsapp/pricing/service";
import {
  buildActivitySummaryResult,
  type ActivityCompanySummaryRow,
  type ActivityDailyChartPoint,
  type ActivitySummaryResult,
  type ActivityUserDayRow,
  type ActivityUserSummaryRow,
  type RawActivitySummaryRow,
} from "@/lib/activity/aggregate";
import {
  formatActiveDuration,
  formatPktTime,
  isValidDayKey,
  resolveActivityRange,
} from "@/lib/activity/format";
import {
  evaluateStorageStatus,
  normalizeEnforcementMode,
  resolveEffectiveStorageLimit,
} from "@/lib/storage-quota/evaluate";
import { getCompanyStorageSummary, recomputeCompanyStorage } from "@/lib/storage-quota/server";
import type {
  CompanyStorageSummary,
  StorageEnforcementMode,
  StorageLevel,
  StorageLimitMode,
} from "@/lib/storage-quota/types";
import { revalidateSuperadminCompany } from "@/lib/superadmin/revalidate-company";
import { getSupabaseServiceRole } from "@/lib/supabase/server";

const FULL_RECOMPUTE_COOLDOWN_MS = 60_000;
// Durable (not module-memory) so the cooldown holds across Vercel's separate serverless instances and cold starts.
const FULL_RECOMPUTE_SETTING_KEY = "storage_last_full_recompute_at";

export type SuperadminStorageCompanyRow = {
  tenantId: string;
  companyName: string;
  companyActive: boolean;
  planId: string | null;
  planName: string | null;
  planLimitMb: number | null;
  overrideMode: StorageLimitMode;
  overrideLimitMb: number | null;
  enforcement: StorageEnforcementMode;
  effectiveLimitMb: number | null;
  effectiveLimitBytes: number | null;
  limitSource: "plan" | "override" | "unlimited";
  fileBytes: number;
  dbBytes: number;
  cacheBytes: number;
  totalBytes: number;
  fileCount: number;
  dbRowCount: number;
  level: StorageLevel;
  percentUsed: number | null;
  remainingBytes: number | null;
  computedAt: string | null;
  updatedAt: string | null;
};

export type SuperadminStorageOverview = {
  companies: SuperadminStorageCompanyRow[];
  totals: {
    companyCount: number;
    totalBytes: number;
    fileBytes: number;
    dbBytes: number;
    cacheBytes: number;
    approachingCount: number;
    fullCount: number;
  };
};

export async function getSuperadminStorageOverview(): Promise<SuperadminStorageOverview> {
  await requireSuperadmin();
  const { data, error } = await getSupabaseServiceRole().rpc("superadmin_storage_overview");
  if (error) throw new Error(error.message || "Could not load storage overview.");

  const rawRows = (data ?? []) as Array<{
    tenant_id: string;
    company_name: string;
    company_active: boolean;
    plan_id: string | null;
    plan_name: string | null;
    plan_storage_limit_mb: number | null;
    override_mode: string | null;
    override_limit_mb: number | null;
    storage_enforcement: string | null;
    file_bytes: number;
    db_bytes: number;
    cache_bytes: number;
    total_bytes: number;
    file_count: number;
    db_row_count: number;
    computed_at: string | null;
    updated_at: string | null;
  }>;

  let totalBytes = 0;
  let fileBytes = 0;
  let dbBytes = 0;
  let cacheBytes = 0;
  let approachingCount = 0;
  let fullCount = 0;

  const companies: SuperadminStorageCompanyRow[] = rawRows.map((row) => {
    const overrideMode: StorageLimitMode =
      row.override_mode === "unlimited" || row.override_mode === "custom" ? row.override_mode : "plan";
    const resolved = resolveEffectiveStorageLimit({
      planLimitMb: row.plan_storage_limit_mb,
      overrideMode,
      overrideLimitMb: row.override_limit_mb,
    });
    const rowFileBytes = Math.max(0, Number(row.file_bytes ?? 0) || 0);
    const rowDbBytes = Math.max(0, Number(row.db_bytes ?? 0) || 0);
    const rowCacheBytes = Math.max(0, Number(row.cache_bytes ?? 0) || 0);
    const rowTotalBytes = Math.max(0, Number(row.total_bytes ?? rowFileBytes + rowDbBytes) || 0);
    const status = evaluateStorageStatus(rowTotalBytes, resolved.limitBytes);

    totalBytes += rowTotalBytes;
    fileBytes += rowFileBytes;
    dbBytes += rowDbBytes;
    cacheBytes += rowCacheBytes;
    if (status.level === "warning" || status.level === "critical") approachingCount += 1;
    if (status.level === "full") fullCount += 1;

    return {
      tenantId: row.tenant_id,
      companyName: row.company_name,
      companyActive: Boolean(row.company_active),
      planId: row.plan_id,
      planName: row.plan_name,
      planLimitMb: row.plan_storage_limit_mb,
      overrideMode,
      overrideLimitMb: row.override_limit_mb,
      enforcement: normalizeEnforcementMode(row.storage_enforcement),
      effectiveLimitMb: resolved.limitMb,
      effectiveLimitBytes: resolved.limitBytes,
      limitSource: resolved.source,
      fileBytes: rowFileBytes,
      dbBytes: rowDbBytes,
      cacheBytes: rowCacheBytes,
      totalBytes: rowTotalBytes,
      fileCount: Math.max(0, Number(row.file_count ?? 0) || 0),
      dbRowCount: Math.max(0, Number(row.db_row_count ?? 0) || 0),
      level: status.level,
      percentUsed: status.percentUsed,
      remainingBytes: status.remainingBytes,
      computedAt: row.computed_at,
      updatedAt: row.updated_at,
    };
  });

  return {
    companies,
    totals: {
      companyCount: companies.length,
      totalBytes,
      fileBytes,
      dbBytes,
      cacheBytes,
      approachingCount,
      fullCount,
    },
  };
}

export type SuperadminCompanyStorageDetail = {
  summary: CompanyStorageSummary;
  planSummary: CompanyPlanSummary;
};

export async function getSuperadminCompanyStorageDetail(
  tenantId: string,
): Promise<SuperadminCompanyStorageDetail> {
  await requireSuperadmin();
  const scope = tenantId.trim();
  const [summary, planSummary] = await Promise.all([
    getCompanyStorageSummary(scope),
    getCompanyPlanSummary(scope),
  ]);
  return { summary, planSummary };
}

export async function recomputeSuperadminStorage(
  tenantId?: string,
): Promise<{ ok: true; updatedCount: number } | { ok: false; message: string }> {
  await requireSuperadmin();
  const scope = tenantId?.trim() || undefined;
  const now = Date.now();
  if (!scope) {
    const lastRaw = await getPlatformSetting(FULL_RECOMPUTE_SETTING_KEY);
    const lastAt = lastRaw ? Number(lastRaw) : 0;
    const remainingSec = Math.ceil((FULL_RECOMPUTE_COOLDOWN_MS - (now - lastAt)) / 1000);
    if (Number.isFinite(lastAt) && lastAt > 0 && remainingSec > 0) {
      return {
        ok: false,
        message: `Please wait ${remainingSec}s before running a full platform recalculation again.`,
      };
    }
  }

  const updatedCount = await recomputeCompanyStorage(scope);
  if (!scope) await setPlatformSetting(FULL_RECOMPUTE_SETTING_KEY, String(Date.now()));
  revalidatePath("/superadmin/analytics");
  if (scope) revalidateSuperadminCompany(scope);
  return { ok: true, updatedCount };
}

// Re-exported for existing importers; the shapes and the aggregation that builds them now live
// in src/lib/activity/aggregate.ts so the superadmin and per-company (company-usage.ts) views share one pipeline.
export type {
  ActivityCompanySummaryRow,
  ActivityDailyChartPoint,
  ActivityUserDayRow,
  ActivityUserSummaryRow,
};
export type SuperadminDailyActivityResult = ActivitySummaryResult;

export async function getSuperadminDailyActivity(input: {
  fromDay?: string;
  toDay?: string;
  tenantId?: string | null;
}): Promise<SuperadminDailyActivityResult> {
  await requireSuperadmin();
  const defaultRange = resolveActivityRange("7d");
  const fromDay = isValidDayKey(input.fromDay) ? input.fromDay.trim() : defaultRange.fromDay;
  const toDay = isValidDayKey(input.toDay) ? input.toDay.trim() : defaultRange.toDay;
  const clamped = resolveActivityRange("custom", fromDay, toDay);
  const scope = input.tenantId?.trim() || null;

  const { data, error } = await getSupabaseServiceRole().rpc("superadmin_activity_summary", {
    p_from_day: clamped.fromDay,
    p_to_day: clamped.toDay,
    p_tenant_id: scope,
  });
  if (error) throw new Error(error.message || "Could not load active time analytics.");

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

export async function exportSuperadminDailyActivityCsv(input: {
  fromDay?: string;
  toDay?: string;
  tenantId?: string | null;
}): Promise<{ filename: string; csv: string }> {
  const result = await getSuperadminDailyActivity(input);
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

  const rawScope = input.tenantId?.trim();
  const scopeSlug = rawScope ? `${rawScope.replace(/[^a-zA-Z0-9_-]/g, "-")}_` : "all-companies_";
  return {
    filename: `active-time_${scopeSlug}${result.fromDay}_to_${result.toDay}.csv`,
    csv: lines.join("\r\n"),
  };
}

export async function getSuperadminCompanyWhatsAppCost(
  tenantId: string,
  input?: { month?: string; forceRefresh?: boolean },
) {
  await requireSuperadmin();
  const scope = tenantId.trim();
  if (!scope) throw new Error("Choose a company before loading WhatsApp API cost.");
  return meterCpu("action:superadmin-analytics.getSuperadminCompanyWhatsAppCost", () =>
    loadOrganizationWhatsAppCost({
      tenantId: scope,
      month: input?.month,
      forceRefresh: input?.forceRefresh,
    }),
  );
}

export async function exportSuperadminCompanyWhatsAppCostExcel(
  tenantId: string,
  input?: { month?: string },
) {
  await requireSuperadmin();
  const scope = tenantId.trim();
  if (!scope) throw new Error("Choose a company before exporting WhatsApp API cost.");
  return meterCpu("action:superadmin-analytics.exportSuperadminCompanyWhatsAppCostExcel", async () => {
    const [report, company] = await Promise.all([
      loadOrganizationWhatsAppCost({ tenantId: scope, month: input?.month }),
      resolveCompanyForTenant(scope),
    ]);
    return buildWhatsAppCostExportFile(report, company?.name);
  });
}

export async function saveSuperadminCompanyWhatsAppExchangeRate(
  tenantId: string,
  rate: number,
  intlTaxPct?: number,
) {
  await requireSuperadmin();
  const scope = tenantId.trim();
  if (!scope) throw new Error("Choose a company before saving exchange rate.");
  const saved = await saveTenantPricingSettings(scope, rate, intlTaxPct);
  revalidateSuperadminCompany(scope);
  return { ok: true as const, rate: saved.rate, intlTaxPct: saved.intlTaxPct };
}
