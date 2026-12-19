import { cacheMeterHooks } from "@/lib/cpu-meter";
import { createTtlCache } from "@/lib/ttl-cache";

// Sidebar Approvals badge, read by the ERP layout on every navigation. The count only changes when an approval
// is created, decided, closed or used, or a decision notification is read or written. Every one of those paths
// clears this instance's entries through invalidatePendingApprovalCounts (notify() covers the approval writers,
// which always notify). Invalidation only reaches this instance, so the TTL stays short for other instances.
const pendingApprovalCountCache = createTtlCache<number>(5_000, 500, Date.now, cacheMeterHooks("approval-count"));

export function getCachedPendingApprovalCount(tenantId: string, userId: string, load: () => Promise<number>): Promise<number> {
  return pendingApprovalCountCache.get(`${tenantId}|${userId}`, load);
}

/** Clears every cached badge count. Cheap: at most a few hundred small entries per instance. */
export function invalidatePendingApprovalCounts(): void {
  pendingApprovalCountCache.invalidate();
}
