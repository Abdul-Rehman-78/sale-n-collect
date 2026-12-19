import type { FinanceOverviewResponse } from "./types";

type CacheEntry = { at: number; data: FinanceOverviewResponse };

const TTL_MS = 60_000;
const store = new Map<string, CacheEntry>();

export function cacheKey(tenantId: string, query: string) {
  return `${tenantId}:${query}`;
}

export function getCachedOverview(key: string): FinanceOverviewResponse | null {
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) {
    store.delete(key);
    return null;
  }
  return hit.data;
}

export function setCachedOverview(key: string, data: FinanceOverviewResponse) {
  store.set(key, { at: Date.now(), data });
}
