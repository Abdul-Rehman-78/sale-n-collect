/**
 * Small per-instance cache of in-flight and recent async reads.
 *
 * It spares polls and navigations repeated database round trips for data that changes rarely. Entries
 * expire after `ttlMs`, a rejected load is never kept, and the oldest entries go first once `max` is
 * reached. Each serverless instance has its own copy, so writers should call `invalidate` for the keys
 * they change to make this instance see the write at once; other instances catch up within the TTL.
 */
export type TtlCache<T> = {
  get(key: string, load: () => Promise<T>): Promise<T>;
  invalidate(prefixOrKey?: string): void;
  size(): number;
};

export type TtlCacheHooks = {
  /** Called when a fresh entry answers a read. Used by the CPU meter to count cache effectiveness. */
  onHit?: () => void;
  /** Called when a read has to run its loader. */
  onMiss?: () => void;
};

export function createTtlCache<T>(
  ttlMs: number,
  max = 500,
  now: () => number = Date.now,
  hooks: TtlCacheHooks = {},
): TtlCache<T> {
  const entries = new Map<string, { expiresAt: number; value: Promise<T> }>();
  return {
    get(key, load) {
      const hit = entries.get(key);
      if (hit && hit.expiresAt > now()) {
        hooks.onHit?.();
        return hit.value;
      }
      hooks.onMiss?.();
      const value = load();
      entries.set(key, { expiresAt: now() + ttlMs, value });
      value.catch(() => {
        if (entries.get(key)?.value === value) entries.delete(key);
      });
      while (entries.size > max) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
      return value;
    },
    invalidate(prefixOrKey) {
      if (!prefixOrKey) {
        entries.clear();
        return;
      }
      for (const key of [...entries.keys()]) {
        if (key.startsWith(prefixOrKey)) entries.delete(key);
      }
    },
    size: () => entries.size,
  };
}
