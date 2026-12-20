import "server-only";

import { cacheMeterHooks } from "@/lib/cpu-meter";
import { getSupabase, getSupabaseServiceRole } from "@/lib/supabase/server";
import { createTtlCache } from "@/lib/ttl-cache";
import {
  emptyStorageBreakdown,
  evaluateStorageStatus,
  formatStorageBytes,
  normalizeEnforcementMode,
  parseStorageBreakdown,
  resolveEffectiveStorageLimit,
} from "./evaluate";
import type {
  CompanyStorageSummary,
  StorageAllowanceResult,
  StorageCategoryKey,
  StorageLimitMode,
} from "./types";

// Writers on this instance call invalidateCompanyStorageCache; other instances catch up within this TTL, so it stays short
// because plan and limit changes affect upload enforcement. Misses cost one RPC.
const STORAGE_SUMMARY_TTL_MS = 5 * 60_000;

// Once the RPC is known to be missing (migration not applied) skip it for a while instead of failing first every time.
let storageRpcMissingUntil = 0;

const companyStorageCache = createTtlCache<CompanyStorageSummary>(
  STORAGE_SUMMARY_TTL_MS,
  500,
  Date.now,
  cacheMeterHooks("company-storage"),
);

function hasSupabaseEnv(): boolean {
  return Boolean(
    (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) &&
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

function isMissingStorageSchema(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "42883" ||
    /does not exist|schema cache/i.test(error.message ?? "")
  );
}

export function invalidateCompanyStorageCache(tenantId?: string): void {
  const scope = tenantId?.trim();
  companyStorageCache.invalidate(scope || undefined);
}

function emptySummary(tenantId: string): CompanyStorageSummary {
  return {
    tenantId,
    fileBytes: 0,
    dbBytes: 0,
    cacheBytes: 0,
    totalBytes: 0,
    fileCount: 0,
    dbRowCount: 0,
    breakdown: emptyStorageBreakdown(0),
    planName: null,
    planLimitMb: null,
    overrideMode: "plan",
    overrideLimitMb: null,
    enforcement: "block_uploads",
    effectiveLimitMb: null,
    effectiveLimitBytes: null,
    limitSource: "unlimited",
    level: "ok",
    percentUsed: null,
    remainingBytes: null,
    computedAt: null,
    updatedAt: null,
  };
}


export type StorageInputs = { usage: unknown; plan: unknown; override: unknown };

async function loadStorageInputs(scope: string): Promise<StorageInputs | "missing-schema"> {
  if (Date.now() >= storageRpcMissingUntil) {
    const rpc = await getSupabaseServiceRole().rpc("get_company_storage_inputs", { p_tenant: scope });
    if (!rpc.error && rpc.data && typeof rpc.data === "object") {
      const data = rpc.data as { usage?: unknown; plan?: unknown; override?: unknown };
      return { usage: data.usage ?? null, plan: data.plan ?? null, override: data.override ?? null };
    }
    if (rpc.error && isMissingStorageSchema(rpc.error)) storageRpcMissingUntil = Date.now() + 10 * 60_000;
  }

  const sb = getSupabase();
  const [usageRes, planRes, overrideRes] = await Promise.all([
    sb
      .from("CompanyStorageUsage")
      .select("tenantId,fileBytes,dbBytes,cacheBytes,totalBytes,fileCount,dbRowCount,breakdown,computedAt,updatedAt")
      .eq("tenantId", scope)
      .maybeSingle(),
    sb
      .from("CompanyPlan")
      .select("planId, plan:Plan!inner(name,storageLimitMb,active)")
      .eq("tenantId", scope)
      .eq("active", true)
      .maybeSingle(),
    sb
      .from("CompanyLimitOverride")
      .select("storageLimitMode,storageLimitMb,storageEnforcement")
      .eq("tenantId", scope)
      .maybeSingle(),
  ]);

  // Rollout tolerance: if migration isn't applied yet, report uncapped 0 usage instead of breaking ERP screens.
  if (
    isMissingStorageSchema(usageRes.error) ||
    isMissingStorageSchema(planRes.error) ||
    isMissingStorageSchema(overrideRes.error)
  ) {
    return "missing-schema";
  }
  if (usageRes.error) throw new Error(usageRes.error.message || "Could not load storage usage.");
  if (planRes.error) throw new Error(planRes.error.message || "Could not load plan storage cap.");
  if (overrideRes.error) throw new Error(overrideRes.error.message || "Could not load storage override.");

  const planJoin = planRes.data as { plan?: unknown } | null;
  return { usage: usageRes.data, plan: planJoin?.plan ?? null, override: overrideRes.data };
}

export async function getCompanyStorageSummary(tenantId: string): Promise<CompanyStorageSummary> {
  const scope = tenantId.trim();
  if (!scope || !hasSupabaseEnv()) return emptySummary(scope);

  // One round trip through get_company_storage_inputs. While that migration is not applied the three
  // original reads below still work, so the banner never breaks during rollout.
  const inputs = await loadStorageInputs(scope);
  if (inputs === "missing-schema") return emptySummary(scope);
  return summarizeStorageInputs(scope, inputs);
}

/** Builds the summary from the raw inputs, so the ERP layout bundle can reuse it without a second read. */
export function summarizeStorageInputs(scope: string, inputs: StorageInputs): CompanyStorageSummary {
  const usage = inputs.usage as {
    fileBytes?: number;
    dbBytes?: number;
    cacheBytes?: number;
    totalBytes?: number;
    fileCount?: number;
    dbRowCount?: number;
    breakdown?: unknown;
    computedAt?: string | null;
    updatedAt?: string | null;
  } | null;

  const plan = inputs.plan as { name?: string | null; storageLimitMb?: number | null; active?: boolean } | null;

  const override = inputs.override as {
    storageLimitMode?: string | null;
    storageLimitMb?: number | null;
    storageEnforcement?: string | null;
  } | null;

  const fileBytes = Math.max(0, Number(usage?.fileBytes ?? 0) || 0);
  const dbBytes = Math.max(0, Number(usage?.dbBytes ?? 0) || 0);
  const cacheBytes = Math.max(0, Number(usage?.cacheBytes ?? 0) || 0);
  const totalBytes = Math.max(0, Number(usage?.totalBytes ?? fileBytes + dbBytes) || 0);
  const fileCount = Math.max(0, Number(usage?.fileCount ?? 0) || 0);
  const dbRowCount = Math.max(0, Number(usage?.dbRowCount ?? 0) || 0);

  const overrideMode: StorageLimitMode =
    override?.storageLimitMode === "unlimited" || override?.storageLimitMode === "custom"
      ? override.storageLimitMode
      : "plan";
  const overrideLimitMb =
    override?.storageLimitMb !== null && override?.storageLimitMb !== undefined
      ? Number(override.storageLimitMb)
      : null;
  const planLimitMb =
    plan?.storageLimitMb !== null && plan?.storageLimitMb !== undefined ? Number(plan.storageLimitMb) : null;

  const resolved = resolveEffectiveStorageLimit({
    planLimitMb,
    overrideMode,
    overrideLimitMb,
  });
  const status = evaluateStorageStatus(totalBytes, resolved.limitBytes);

  return {
    tenantId: scope,
    fileBytes,
    dbBytes,
    cacheBytes,
    totalBytes,
    fileCount,
    dbRowCount,
    breakdown: parseStorageBreakdown(usage?.breakdown, dbBytes),
    planName: plan?.name ?? null,
    planLimitMb,
    overrideMode,
    overrideLimitMb,
    enforcement: normalizeEnforcementMode(override?.storageEnforcement),
    effectiveLimitMb: resolved.limitMb,
    effectiveLimitBytes: resolved.limitBytes,
    limitSource: resolved.source,
    level: status.level,
    percentUsed: status.percentUsed,
    remainingBytes: status.remainingBytes,
    computedAt: usage?.computedAt ?? null,
    updatedAt: usage?.updatedAt ?? null,
  };
}

export function getCompanyStorageSummaryCached(tenantId: string): Promise<CompanyStorageSummary> {
  const scope = tenantId.trim();
  if (!scope) return Promise.resolve(emptySummary(""));
  return companyStorageCache.get(scope, () => getCompanyStorageSummary(scope));
}

export async function assertStorageAllowance(
  tenantId: string,
  incomingBytes: number,
): Promise<StorageAllowanceResult> {
  const scope = tenantId.trim();
  if (!scope) return { ok: true };
  // Read live (not the 5-min TTL cache) so this enforcement check isn't decided against a stale
  // totalBytes: concurrent uploads within the cache window would otherwise all pass against the
  // same stale figure and together push the company over a block_uploads cap.
  const summary = await getCompanyStorageSummary(scope);
  if (summary.effectiveLimitBytes === null || summary.enforcement === "warn_only") {
    return { ok: true };
  }
  const addBytes = Math.max(0, Number.isFinite(incomingBytes) ? incomingBytes : 0);
  if (summary.totalBytes + addBytes > summary.effectiveLimitBytes) {
    return {
      ok: false,
      summary,
      message: `Your company has reached its storage limit (${formatStorageBytes(summary.totalBytes)} of ${formatStorageBytes(summary.effectiveLimitBytes)}). Contact your Amekit Sales and Collect administrator to upgrade your plan or free up space.`,
    };
  }
  return { ok: true };
}

/**
 * Best-effort instant file delta update after an upload or delete.
 * Never throws so telemetry never aborts an already-committed business write.
 */
export async function adjustCompanyFileStorageBytes(
  tenantId: string,
  category: StorageCategoryKey,
  deltaBytes: number,
  deltaFiles = 0,
): Promise<void> {
  const scope = tenantId.trim();
  if (!scope || !hasSupabaseEnv()) return;
  const bytes = Math.trunc(Number.isFinite(deltaBytes) ? deltaBytes : 0);
  const files = Math.trunc(Number.isFinite(deltaFiles) ? deltaFiles : 0);
  if (bytes === 0 && files === 0) return;

  try {
    const { error } = await getSupabaseServiceRole().rpc("adjust_company_file_storage_bytes", {
      p_tenant_id: scope,
      p_category: category,
      p_delta_bytes: bytes,
      p_delta_files: files,
    });
    if (error && !isMissingStorageSchema(error)) {
      console.warn("[storage-quota] adjust_company_file_storage_bytes failed:", error.message);
    }
  } catch (err) {
    console.warn("[storage-quota] adjust_company_file_storage_bytes error:", err);
  } finally {
    invalidateCompanyStorageCache(scope);
  }
}

export async function recomputeCompanyStorage(tenantId?: string): Promise<number> {
  const scope = tenantId?.trim() || null;
  const { data, error } = await getSupabaseServiceRole().rpc("recompute_company_storage_usage", {
    p_tenant_id: scope,
  });
  if (error) throw new Error(error.message || "Could not recalculate storage usage.");
  invalidateCompanyStorageCache(scope ?? undefined);
  return Number(data ?? 0) || 0;
}
