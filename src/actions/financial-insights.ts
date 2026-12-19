"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { cache } from "react";
import { loadInsightsDocumentBundle, loadFbrLogsForInvoices, pickFailedSaleInvoiceIds, fbrLogLookbackIso } from "@/lib/analytics/queries";
import { guardPermission, requireSessionPermissions } from "@/lib/permissions/session-guard";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { currentTenantId } from "@/lib/tenant-scope";
import { db } from "@/lib/db";
import { buildFinanceOverview } from "@/lib/insights/finance/rollup";
import { buildInsightsFiscalYears } from "@/lib/insights/finance/fiscal-year";
import { mockFinanceOverview, isMockInsightsFinanceEnabled } from "@/lib/insights/finance/mock-data";
import { parseFinanceSearchParams, financeFiltersQueryString } from "@/lib/insights/finance/url-state";
import type { FinanceFilters, FinanceOverviewResponse, SavedFinanceView } from "@/lib/insights/finance/types";
import { cacheKey, getCachedOverview, setCachedOverview } from "@/lib/insights/finance/cache";
import type { FinancialYear } from "@/types/database";

const loadYears = cache(async (tenantId: string) => {
  return db.financialYear.findMany({ where: { tenantId }, orderBy: { startDate: "desc" } });
});

async function loadBundle() {
  const bundle = await loadInsightsDocumentBundle();
  const failedIds = pickFailedSaleInvoiceIds(bundle.sales);
  const fbrLogs = await loadFbrLogsForInvoices(failedIds, fbrLogLookbackIso(90));
  return { ...bundle, fbrLogs };
}

async function getFinancialInsightsOverviewImpl(
  rawParams: Record<string, string | string[] | undefined>
): Promise<FinanceOverviewResponse> {
  const { permissions } = await requireSessionPermissions();
  guardPermission("main.ai.view" as PermissionKey, permissions);

  const filters = parseFinanceSearchParams(rawParams);

  if (isMockInsightsFinanceEnabled()) {
    return mockFinanceOverview(filters.trendType);
  }

  const tenantId = await currentTenantId();
  if (!tenantId) {
    throw new Error("No company context");
  }
  const query = financeFiltersQueryString(filters);
  const key = cacheKey(tenantId, query);
  const cached = getCachedOverview(key);
  if (cached) return cached;

  const years = await loadYears(tenantId);
  const bundle = await loadBundle();
  const data = await buildFinanceOverview(filters, years as FinancialYear[], bundle);
  setCachedOverview(key, data);
  return data;
}

/** Saved financial years plus the current and prior July-start years when they are not saved yet. */
export async function listFinancialYearsForInsights(): Promise<FinancialYear[]> {
  const tenantId = await currentTenantId();
  if (!tenantId) return [];
  return buildInsightsFiscalYears((await loadYears(tenantId)) as FinancialYear[]);
}

const VIEWS_KEY = (tenantId: string) => `finance_insights_views:${tenantId}`;

export async function saveFinanceInsightsView(name: string, filters: Partial<FinanceFilters>) {
  const { permissions } = await requireSessionPermissions();
  guardPermission("main.ai.view" as PermissionKey, permissions);
  const tenantId = await currentTenantId();
  if (!tenantId) return { ok: false as const, message: "No company" };

  const trimmed = name.trim();
  if (!trimmed) return { ok: false as const, message: "Name required" };

  const key = VIEWS_KEY(tenantId);
  const row = await db.appSetting.findFirst({ where: { tenantId, key } });
  const existing: SavedFinanceView[] = row?.value ? JSON.parse(row.value) : [];
  const next: SavedFinanceView = {
    id: crypto.randomUUID(),
    name: trimmed,
    filters,
    createdAt: new Date().toISOString(),
  };
  const merged = [next, ...existing].slice(0, 20);
  if (row) {
    await db.appSetting.update({ where: { id: row.id }, data: { value: JSON.stringify(merged) } });
  } else {
    await db.appSetting.create({
      data: { tenantId, key, value: JSON.stringify(merged) },
    });
  }
  return { ok: true as const, view: next };
}

export async function listFinanceInsightsViews(): Promise<SavedFinanceView[]> {
  const tenantId = await currentTenantId();
  if (!tenantId) return [];
  const row = await db.appSetting.findFirst({ where: { tenantId, key: VIEWS_KEY(tenantId) } });
  if (!row?.value) return [];
  try {
    return JSON.parse(row.value) as SavedFinanceView[];
  } catch {
    return [];
  }
}

export async function getFinancialInsightsOverview(...args: Parameters<typeof getFinancialInsightsOverviewImpl>): ReturnType<typeof getFinancialInsightsOverviewImpl> {
  return meterCpu("action:financial-insights.getFinancialInsightsOverview", () => getFinancialInsightsOverviewImpl(...args));
}
