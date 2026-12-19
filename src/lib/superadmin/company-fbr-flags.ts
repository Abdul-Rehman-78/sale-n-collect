import "server-only";

import { DEFAULT_ASSIGNED_SCENARIOS } from "@/lib/fbr-scenarios";
import {
  deriveCompanyFbrPhase,
  deriveCompanyRowFbrTone,
  sandboxProgressDone,
  type CompanyFbrPhase,
  type CompanyRowFbrTone,
} from "@/lib/superadmin-company-ops";
import { getSupabaseServiceRole } from "@/lib/supabase/server";

/** FBR row without token text. Score matches selectActiveFbrConfig when a company has duplicates. */
export type CompanyFbrFlagRow = {
  tenantId: string;
  environment: string;
  useSimulator: boolean;
  businessActivity: string;
  businessSector: string;
  assignedScenarios: string;
  statlCheckEnabled: boolean;
  refDataSyncedAt: string | null;
  updatedAt: string;
  sandboxTokenSaved: boolean;
  productionTokenSaved: boolean;
};

type FlagRpcRow = {
  tenant_id: string;
  environment: string | null;
  use_simulator: boolean | null;
  business_activity: string | null;
  business_sector: string | null;
  assigned_scenarios: string | null;
  statl_check_enabled: boolean | null;
  ref_data_synced_at: string | null;
  updated_at: string | null;
  sandbox_token_saved: boolean | null;
  production_token_saved: boolean | null;
};

function mapFlagRow(row: FlagRpcRow): CompanyFbrFlagRow {
  return {
    tenantId: row.tenant_id,
    environment: row.environment ?? "sandbox",
    useSimulator: row.use_simulator ?? true,
    businessActivity: row.business_activity ?? "",
    businessSector: row.business_sector ?? "",
    assignedScenarios: row.assigned_scenarios ?? "",
    statlCheckEnabled: row.statl_check_enabled ?? true,
    refDataSyncedAt: row.ref_data_synced_at,
    updatedAt: row.updated_at ?? "",
    sandboxTokenSaved: Boolean(row.sandbox_token_saved),
    productionTokenSaved: Boolean(row.production_token_saved),
  };
}

function flagScore(row: CompanyFbrFlagRow) {
  return (
    (row.productionTokenSaved ? 4 : 0) +
    (row.environment === "production" ? 2 : 0) +
    (row.useSimulator ? 0 : 1)
  );
}

export function pickActiveFbrFlagRow(rows: CompanyFbrFlagRow[]): CompanyFbrFlagRow | null {
  if (!rows.length) return null;
  return [...rows].sort((a, b) => {
    const byScore = flagScore(b) - flagScore(a);
    if (byScore) return byScore;
    return (b.updatedAt || "").localeCompare(a.updatedAt || "");
  })[0];
}

export async function loadSuperadminFbrFlags(tenantId?: string | null): Promise<CompanyFbrFlagRow[]> {
  const { data, error } = await getSupabaseServiceRole().rpc("superadmin_company_fbr_flags", {
    p_tenant_id: tenantId?.trim() || null,
  });
  if (error) throw new Error(error.message || "Could not load company FBR status.");
  return ((data ?? []) as FlagRpcRow[]).map(mapFlagRow);
}

export function resolveCompanyFbrSignals(input: {
  flags: CompanyFbrFlagRow | null;
  fiscalizedScenarioIds: readonly string[];
  sandboxTestingDoneAt?: string | null;
  productionLiveAt?: string | null;
}): {
  sandboxTokenSaved: boolean;
  productionTokenSaved: boolean;
  fbrEnvironment: string | null;
  fbrTokenSaved: boolean;
  scenarioList: string[];
  doneIds: string[];
  remainingIds: string[];
  sandboxProgressDone: boolean;
  fbrPhase: CompanyFbrPhase;
  fbrRowTone: CompanyRowFbrTone;
} {
  const sandboxTokenSaved = Boolean(input.flags?.sandboxTokenSaved);
  const productionTokenSaved = Boolean(input.flags?.productionTokenSaved);
  const fbrEnvironment = input.flags?.environment ?? null;
  const assigned = (input.flags?.assignedScenarios ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const scenarioList = assigned.length ? assigned : [...DEFAULT_ASSIGNED_SCENARIOS];
  const fiscalized = new Set(input.fiscalizedScenarioIds);
  const doneIds = scenarioList.filter((id) => fiscalized.has(id));
  const remainingIds = scenarioList.filter((id) => !fiscalized.has(id));
  const sandboxProgressDoneFlag = sandboxProgressDone(
    scenarioList,
    doneIds.map((id) => ({ scenarioId: id, fbrStatus: "fiscalized" })),
  );

  return {
    sandboxTokenSaved,
    productionTokenSaved,
    fbrEnvironment,
    fbrTokenSaved: Boolean(
      input.flags && (fbrEnvironment === "production" ? productionTokenSaved : sandboxTokenSaved),
    ),
    scenarioList,
    doneIds,
    remainingIds,
    sandboxProgressDone: sandboxProgressDoneFlag,
    fbrPhase: deriveCompanyFbrPhase({
      sandboxTokenSaved,
      productionTokenSaved,
      sandboxProgressDone: sandboxProgressDoneFlag,
      fbrEnvironment,
      sandboxTestingDoneManual: Boolean(input.sandboxTestingDoneAt),
      productionLiveAt: input.productionLiveAt ?? null,
    }),
    fbrRowTone: deriveCompanyRowFbrTone({
      sandboxTokenSaved,
      productionTokenSaved,
      fbrEnvironment,
      productionLiveAt: input.productionLiveAt ?? null,
    }),
  };
}
