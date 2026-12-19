import "server-only";

import { cache } from "react";
import { getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";
import {
  SUPERADMIN_COMPANY_OPS_KEY,
  type CompanyOpsRecord,
} from "@/lib/superadmin-company-ops";

function defaultOps(): CompanyOpsRecord {
  return {
    onboardedAt: null,
    amountPaid: null,
    lastPaidAt: null,
    billingCycle: "yearly",
    sandboxTestingDoneAt: null,
    productionLiveAt: null,
  };
}

function parseOpsMap(raw: string | null): Record<string, CompanyOpsRecord> {
  if (!raw?.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, Partial<CompanyOpsRecord>>;
    const out: Record<string, CompanyOpsRecord> = {};
    for (const [tenantId, row] of Object.entries(parsed)) {
      if (!tenantId?.trim() || !row || typeof row !== "object") continue;
      out[tenantId] = {
        onboardedAt: typeof row.onboardedAt === "string" ? row.onboardedAt.slice(0, 10) : null,
        amountPaid:
          typeof row.amountPaid === "number" && Number.isFinite(row.amountPaid) ? row.amountPaid : null,
        lastPaidAt: typeof row.lastPaidAt === "string" ? row.lastPaidAt.slice(0, 10) : null,
        billingCycle: row.billingCycle === "monthly" ? "monthly" : "yearly",
        sandboxTestingDoneAt:
          typeof row.sandboxTestingDoneAt === "string" ? row.sandboxTestingDoneAt.slice(0, 10) : null,
        productionLiveAt:
          typeof row.productionLiveAt === "string" ? row.productionLiveAt.slice(0, 10) : null,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export async function loadAllCompanyOps(): Promise<Record<string, CompanyOpsRecord>> {
  const raw = await getPlatformSetting(SUPERADMIN_COMPANY_OPS_KEY);
  return parseOpsMap(raw);
}

export async function loadCompanyOps(tenantId: string): Promise<CompanyOpsRecord> {
  const map = await loadAllCompanyOps();
  return map[tenantId] ?? defaultOps();
}

/** Parse productionLiveAt for one tenant directly from raw AppSetting JSON (zero DB calls). */
export function parseProductionLiveAtFromRaw(
  raw: string | null | undefined,
  tenantId: string | null | undefined,
): string | null {
  const target = tenantId?.trim();
  if (!target || !raw?.trim()) return null;
  const map = parseOpsMap(raw);
  return map[target]?.productionLiveAt ?? null;
}

const readProductionLiveAtCached = cache(async (target: string): Promise<string | null> => {
  try {
    return (await loadCompanyOps(target)).productionLiveAt;
  } catch {
    return null;
  }
});

/** Missing ops must not block invoice save or fiscalization. */
export async function readProductionLiveAt(tenantId: string | null | undefined): Promise<string | null> {
  const target = tenantId?.trim();
  if (!target) return null;
  if (process.env.VITEST === "true") {
    try {
      return (await loadCompanyOps(target)).productionLiveAt;
    } catch {
      return null;
    }
  }
  return readProductionLiveAtCached(target);
}

export async function saveCompanyOps(tenantId: string, patch: Partial<CompanyOpsRecord>): Promise<void> {
  const map = await loadAllCompanyOps();
  const current = map[tenantId] ?? defaultOps();
  map[tenantId] = {
    onboardedAt: patch.onboardedAt !== undefined ? patch.onboardedAt : current.onboardedAt,
    amountPaid: patch.amountPaid !== undefined ? patch.amountPaid : current.amountPaid,
    lastPaidAt: patch.lastPaidAt !== undefined ? patch.lastPaidAt : current.lastPaidAt,
    billingCycle: patch.billingCycle ?? current.billingCycle,
    sandboxTestingDoneAt:
      patch.sandboxTestingDoneAt !== undefined ? patch.sandboxTestingDoneAt : current.sandboxTestingDoneAt,
    productionLiveAt:
      patch.productionLiveAt !== undefined ? patch.productionLiveAt : current.productionLiveAt,
  };
  await setPlatformSetting(SUPERADMIN_COMPANY_OPS_KEY, JSON.stringify(map));
}

export async function removeCompanyOpsEntry(tenantId: string): Promise<void> {
  const map = await loadAllCompanyOps();
  if (!(tenantId in map)) return;
  delete map[tenantId];
  await setPlatformSetting(SUPERADMIN_COMPANY_OPS_KEY, JSON.stringify(map));
}

export async function ensureCompanyOnboardedDate(tenantId: string, isoDate?: string): Promise<void> {
  const map = await loadAllCompanyOps();
  const current = map[tenantId];
  if (current?.onboardedAt) return;
  const date = (isoDate ?? new Date().toISOString()).slice(0, 10);
  map[tenantId] = { ...(current ?? defaultOps()), onboardedAt: date };
  await setPlatformSetting(SUPERADMIN_COMPANY_OPS_KEY, JSON.stringify(map));
}
