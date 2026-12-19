import "server-only";

import { cacheMeterHooks } from "@/lib/cpu-meter";
import { createTtlCache, type TtlCache } from "@/lib/ttl-cache";

/**
 * Per-instance caches for the Insights hub.
 *
 * Every widget loader reads several modules (documents, parties, bank rows, collections, WhatsApp, email,
 * activity). Without a cache, each navigation to /ai, each range switch and each inspect sheet repeated all
 * of that work. Entries are keyed by tenant first, so a tenant's cache can be cleared as one unit, and
 * they carry the caller's role and capability set, so one user's permissions never answer another user's read.
 *
 * Staleness is bounded by INSIGHTS_HUB_TTL_MS. The explicit Refresh button can skip the cache through
 * consumeForcedRefresh, which is rate-limited per tenant so a burst of clicks costs one recompute.
 */
export const INSIGHTS_HUB_TTL_MS = 60_000;
export const INSIGHTS_HUB_FORCE_COOLDOWN_MS = 10_000;

type Clearable = { invalidate(prefixOrKey?: string): void };

const registry = new Set<Clearable>();

/** Creates a TTL cache for one family of hub reads and registers it for tenant-wide clearing. */
export function createInsightsHubCache<T>(name: string): TtlCache<T> {
  const cache = createTtlCache<T>(INSIGHTS_HUB_TTL_MS, 300, Date.now, cacheMeterHooks(`insights-${name}`));
  registry.add(cache);
  return cache;
}

/** Joins the tenant and the discriminating parts into one key. Tenant first, so prefix clears work. */
export function hubKey(tenantId: string, ...parts: Array<string | number | boolean | null | undefined>): string {
  return [tenantId, ...parts.map((part) => (part === null || part === undefined ? "-" : String(part)))].join("|");
}

/** Stable, order-independent key for a set of capability flags. Only the true flags matter. */
export function capsKey(flags: Record<string, boolean>): string {
  return Object.entries(flags)
    .filter(([, on]) => on === true)
    .map(([name]) => name)
    .sort()
    .join(",");
}

const lastForcedRefreshAt = new Map<string, number>();

/**
 * Clears this tenant's hub entries and returns true when a forced refresh is allowed now. Returns false
 * inside the cooldown, and the caller then serves the cached result. The check is per instance, which is
 * enough to stop click bursts from one browser or from many users in the same company.
 */
export function consumeForcedRefresh(tenantId: string, now: number = Date.now()): boolean {
  const last = lastForcedRefreshAt.get(tenantId);
  if (last !== undefined && now - last < INSIGHTS_HUB_FORCE_COOLDOWN_MS) return false;
  if (lastForcedRefreshAt.size > 2_000) lastForcedRefreshAt.clear();
  lastForcedRefreshAt.set(tenantId, now);
  invalidateInsightsHubTenant(tenantId);
  return true;
}

/** Drops every cached hub read for one tenant on this instance. Other instances catch up within the TTL. */
export function invalidateInsightsHubTenant(tenantId: string): void {
  const prefix = `${tenantId}|`;
  for (const cache of registry) cache.invalidate(prefix);
}
