import "server-only";

import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";

export const URDU_PHRASE_CACHE_KEY = "urdu_phrase_cache";
export const URDU_PHRASE_CACHE_MAX_ENTRIES = 500;

export type UrduPhraseCacheEntry = {
  english: string;
  urdu: string;
  updatedAt: string;
};

export type UrduPhraseCacheStore = {
  entries: Record<string, UrduPhraseCacheEntry>;
  /** Normalized keys, oldest first (for eviction). */
  order: string[];
};

export function normalizeUrduPhraseCacheKey(english: string): string {
  return english.trim().replace(/\s+/g, " ").toLowerCase();
}

export function parseUrduPhraseCache(raw: string | null): UrduPhraseCacheStore {
  if (!raw) return { entries: {}, order: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<UrduPhraseCacheStore>;
    const entries = parsed.entries && typeof parsed.entries === "object" ? parsed.entries : {};
    const order = Array.isArray(parsed.order)
      ? parsed.order.filter((key) => typeof key === "string" && entries[key])
      : Object.keys(entries);
    return { entries, order };
  } catch {
    return { entries: {}, order: [] };
  }
}

async function readCacheRaw(tenantId: string): Promise<string | null> {
  const row = await db.appSetting.findFirst({ where: { tenantId, key: URDU_PHRASE_CACHE_KEY } });
  return row?.value ?? null;
}

async function writeCacheRaw(tenantId: string, store: UrduPhraseCacheStore): Promise<void> {
  const payload = JSON.stringify(store);
  const existing = await db.appSetting.findFirst({ where: { tenantId, key: URDU_PHRASE_CACHE_KEY } });
  if (existing) {
    await db.appSetting.update({ where: { id: existing.id }, data: { value: payload } });
    return;
  }
  await db.appSetting.create({ data: { tenantId, key: URDU_PHRASE_CACHE_KEY, value: payload } });
}

/** The whole phrase cache in one read, for callers that look up several phrases (invoice print). */
export async function loadUrduPhraseCacheStore(tenantId: string): Promise<UrduPhraseCacheStore> {
  return parseUrduPhraseCache(await readCacheRaw(tenantId));
}

/** Cached Urdu for a phrase from an already loaded store, or null. */
export function lookupUrduPhrase(store: UrduPhraseCacheStore, english: string): string | null {
  const key = normalizeUrduPhraseCacheKey(english);
  const hit = key ? store.entries[key] : undefined;
  return hit?.urdu?.trim() || null;
}

export async function getCachedUrduPhrase(tenantId: string, english: string): Promise<string | null> {
  const key = normalizeUrduPhraseCacheKey(english);
  if (!key) return null;
  const store = parseUrduPhraseCache(await readCacheRaw(tenantId));
  const hit = store.entries[key];
  if (!hit?.urdu?.trim()) return null;
  return hit.urdu.trim();
}

export async function putUrduPhraseCache(
  tenantId: string,
  english: string,
  urdu: string,
): Promise<void> {
  const trimmedEnglish = english.trim().replace(/\s+/g, " ");
  const trimmedUrdu = urdu.trim();
  if (!trimmedEnglish || !trimmedUrdu) return;

  const key = normalizeUrduPhraseCacheKey(trimmedEnglish);
  const store = parseUrduPhraseCache(await readCacheRaw(tenantId));
  const nextOrder = store.order.filter((entryKey) => entryKey !== key);
  nextOrder.push(key);

  store.entries[key] = {
    english: trimmedEnglish,
    urdu: trimmedUrdu,
    updatedAt: nowIso(),
  };

  while (nextOrder.length > URDU_PHRASE_CACHE_MAX_ENTRIES) {
    const evict = nextOrder.shift();
    if (evict) delete store.entries[evict];
  }

  store.order = nextOrder;
  await writeCacheRaw(tenantId, store);
}
