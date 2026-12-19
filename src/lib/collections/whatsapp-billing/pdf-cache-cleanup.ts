import "server-only";

import { after } from "next/server";
import { recomputeCompanyStorage } from "@/lib/storage-quota/server";
import { getSupabaseServiceRole } from "@/lib/supabase/server";

export const COLLECTION_PDF_CACHE_BUCKET = "collection-pdf-cache";
export const DEFAULT_PDF_CACHE_TTL_DAYS = 14;
const REMOVE_BATCH_SIZE = 100;
const PRUNE_INTERVAL_MS = 12 * 60 * 60 * 1000;

let lastPruneAttemptAt = 0;

type ExpiredCacheRow = {
  object_name?: unknown;
  tenant_id?: unknown;
  size_bytes?: unknown;
};

export type PdfCacheCleanupResult = {
  ok: boolean;
  checked: number;
  deleted: number;
  reclaimedBytes: number;
  affectedTenants: string[];
  error?: string;
};

function isMissingCleanupRpc(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42883" ||
    error.code === "42P01" ||
    /does not exist|schema cache/i.test(error.message ?? "")
  );
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

/**
 * Deletes expired objects from `collection-pdf-cache` via the official Supabase Storage API
 * (never direct SQL against `storage.objects`) in batches of 100, then refreshes affected
 * companies' `CompanyStorageUsage` snapshots best-effort.
 */
export async function pruneExpiredCollectionPdfCache(options?: {
  ttlDays?: number;
  limit?: number;
  dryRun?: boolean;
}): Promise<PdfCacheCleanupResult> {
  const ttlDays = clampInt(options?.ttlDays, DEFAULT_PDF_CACHE_TTL_DAYS, 1, 365);
  const limit = clampInt(options?.limit, 500, 1, 1000);
  const dryRun = options?.dryRun === true;

  const sb = getSupabaseServiceRole();
  const { data, error } = await sb.rpc("list_expired_collection_pdf_cache_paths", {
    p_ttl_days: ttlDays,
    p_limit: limit,
  });

  if (error) {
    if (isMissingCleanupRpc(error)) {
      return { ok: true, checked: 0, deleted: 0, reclaimedBytes: 0, affectedTenants: [] };
    }
    return {
      ok: false,
      checked: 0,
      deleted: 0,
      reclaimedBytes: 0,
      affectedTenants: [],
      error: error.message || "Could not list expired PDF cache objects.",
    };
  }

  const rows = ((data ?? []) as ExpiredCacheRow[])
    .map((row) => ({
      objectName: typeof row.object_name === "string" ? row.object_name.trim() : "",
      tenantId: typeof row.tenant_id === "string" ? row.tenant_id.trim() : "",
      sizeBytes: Math.max(0, Number(row.size_bytes ?? 0) || 0),
    }))
    .filter((row) => row.objectName.length > 0);

  if (rows.length === 0) {
    return { ok: true, checked: 0, deleted: 0, reclaimedBytes: 0, affectedTenants: [] };
  }

  if (dryRun) {
    const affectedTenants = [...new Set(rows.map((r) => r.tenantId).filter(Boolean))];
    const reclaimedBytes = rows.reduce((sum, r) => sum + r.sizeBytes, 0);
    return {
      ok: true,
      checked: rows.length,
      deleted: 0,
      reclaimedBytes,
      affectedTenants,
    };
  }

  let deleted = 0;
  let reclaimedBytes = 0;
  const affectedTenantSet = new Set<string>();
  let lastBatchError: string | undefined;

  for (let i = 0; i < rows.length; i += REMOVE_BATCH_SIZE) {
    const batch = rows.slice(i, i + REMOVE_BATCH_SIZE);
    const paths = batch.map((r) => r.objectName);
    const removeRes = await sb.storage.from(COLLECTION_PDF_CACHE_BUCKET).remove(paths);
    if (removeRes.error) {
      lastBatchError = removeRes.error.message || "Storage remove failed.";
      console.warn("[collection-pdf-cache] cleanup batch failed:", lastBatchError);
      continue;
    }
    deleted += batch.length;
    for (const item of batch) {
      reclaimedBytes += item.sizeBytes;
      if (item.tenantId) affectedTenantSet.add(item.tenantId);
    }
  }

  const affectedTenants = [...affectedTenantSet];
  for (const tenantId of affectedTenants) {
    await recomputeCompanyStorage(tenantId).catch((err) => {
      console.warn("[collection-pdf-cache] storage recompute failed:", tenantId, err);
    });
  }

  return {
    ok: !lastBatchError || deleted > 0,
    checked: rows.length,
    deleted,
    reclaimedBytes,
    affectedTenants,
    ...(lastBatchError ? { error: lastBatchError } : {}),
  };
}

/**
 * Throttled background cache prune (at most once every 12h per server instance) so
 * `collection-pdf-cache` stays bounded even without pg_cron Vault secrets configured.
 */
export function scheduleOpportunisticPdfCachePrune(): void {
  if (process.env.VITEST === "true") return;
  const now = Date.now();
  if (now - lastPruneAttemptAt < PRUNE_INTERVAL_MS) return;
  lastPruneAttemptAt = now;

  const work = () =>
    pruneExpiredCollectionPdfCache({
      ttlDays: DEFAULT_PDF_CACHE_TTL_DAYS,
      limit: 200,
    }).catch((err) => {
      console.warn("[collection-pdf-cache] background prune failed:", err);
    });

  try {
    after(work);
  } catch {
    void work();
  }
}
