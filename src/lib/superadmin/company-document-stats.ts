import "server-only";

import {
  documentGrossAmount,
  grossPostedSalesTotal,
  netPurchaseSpend,
  PURCHASE_RETURN_TYPES,
  PURCHASE_SPEND_TYPES,
  SALE_COHORT_TYPES,
} from "@/lib/analytics/cohorts";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import type { Document } from "@/types/database";

const SALE_TYPES = new Set<string>(SALE_COHORT_TYPES);
const PURCHASE_SPEND = new Set<string>(PURCHASE_SPEND_TYPES);
const PURCHASE_RETURN = new Set<string>(PURCHASE_RETURN_TYPES);

export type CompanyDocumentStatInput = {
  type: string;
  status: string;
  fbrStatus: string | null;
  grandTotal: number;
  /** Bill templates: the amount payable (incl. income tax). Other documents keep grandTotal. */
  totalPayable?: number | null;
  invoiceTemplateId?: string | null;
  cancelled?: boolean | null;
  scenarioId?: string | null;
  createdAt?: string | null;
};

export type CompanyDocumentStats = {
  tenantId: string;
  documentCount: number;
  fiscalizedCount: number;
  salesTotal: number;
  purchaseTotal: number;
  firstActivity: string | null;
  lastActivity: string | null;
  fiscalizedScenarioIds: string[];
};

function asNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function asText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function asScenarioIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
}

/**
 * Same totals the companies list and FBR phase use.
 * Posted, non-cancelled sales and purchases follow `cohorts.ts`.
 * Sandbox progress is any fiscalized sale invoice scenario, including cancelled rows.
 */
export function summarizeCompanyDocuments(docs: CompanyDocumentStatInput[]): Omit<
  CompanyDocumentStats,
  "tenantId"
> {
  let salesTotal = 0;
  let purchaseTotal = 0;
  let fiscalizedCount = 0;
  let firstActivity: string | null = null;
  let lastActivity: string | null = null;
  const scenarios = new Set<string>();

  for (const doc of docs) {
    if (doc.fbrStatus === "fiscalized") fiscalizedCount += 1;
    const createdAt = doc.createdAt?.trim() || "";
    if (createdAt) {
      if (!firstActivity || createdAt < firstActivity) firstActivity = createdAt;
      if (!lastActivity || createdAt > lastActivity) lastActivity = createdAt;
    }

    const activePosted = !doc.cancelled && doc.status === "posted";
    if (activePosted && SALE_TYPES.has(doc.type)) {
      salesTotal += documentGrossAmount(doc);
    }
    if (activePosted && PURCHASE_SPEND.has(doc.type)) purchaseTotal += doc.grandTotal;
    if (activePosted && PURCHASE_RETURN.has(doc.type)) purchaseTotal -= Math.abs(doc.grandTotal);

    const scenarioId = doc.scenarioId?.trim() || "";
    if (doc.type === "sale_invoice" && doc.fbrStatus === "fiscalized" && scenarioId) {
      scenarios.add(scenarioId);
    }
  }

  return {
    documentCount: docs.length,
    fiscalizedCount,
    salesTotal,
    purchaseTotal,
    firstActivity,
    lastActivity,
    fiscalizedScenarioIds: [...scenarios],
  };
}

/** Guard used by the unit test so the SQL aggregate cannot drift from cohorts.ts. */
export function cohortTotals(docs: Document[]) {
  return {
    salesTotal: grossPostedSalesTotal(docs),
    purchaseTotal: netPurchaseSpend(docs),
  };
}

type StatsRpcRow = {
  tenant_id: string;
  document_count: number | string;
  fiscalized_count: number | string;
  sales_total: number | string;
  purchase_total: number | string;
  first_activity: string | null;
  last_activity: string | null;
  fiscalized_scenario_ids: string[] | null;
};

function mapStatsRow(row: StatsRpcRow): CompanyDocumentStats {
  return {
    tenantId: row.tenant_id,
    documentCount: asNumber(row.document_count),
    fiscalizedCount: asNumber(row.fiscalized_count),
    salesTotal: asNumber(row.sales_total),
    purchaseTotal: asNumber(row.purchase_total),
    firstActivity: asText(row.first_activity),
    lastActivity: asText(row.last_activity),
    fiscalizedScenarioIds: asScenarioIds(row.fiscalized_scenario_ids),
  };
}

/** One row per tenant. Pass a tenant id to read a single company. */
export async function loadSuperadminDocumentStats(tenantId?: string | null): Promise<CompanyDocumentStats[]> {
  const { data, error } = await getSupabaseServiceRole().rpc("superadmin_company_document_stats", {
    p_tenant_id: tenantId?.trim() || null,
  });
  if (error) throw new Error(error.message || "Could not load company document totals.");
  return ((data ?? []) as StatsRpcRow[]).map(mapStatsRow);
}
