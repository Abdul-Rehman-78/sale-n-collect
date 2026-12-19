import "server-only";

/**
 * Lightweight server-only registry so non-collections actions (e.g. Maintain party updates)
 * can clear Collections server caches without circular `"use server"` module imports.
 */
const invalidators = new Set<() => void>();

export function registerCollectionsCacheInvalidator(fn: () => void): void {
  invalidators.add(fn);
}

export function invalidateCollectionsCaches(): void {
  for (const fn of invalidators) {
    try {
      fn();
    } catch {
      // Cache invalidation is best-effort.
    }
  }
}
