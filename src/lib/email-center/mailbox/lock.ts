/**
 * Single-flight lock for mailbox sync, built on MailboxSyncStore.
 */

import type { MailboxSyncStore } from "@/lib/email-center/contracts";
import { MAILBOX_SYNC_LOCK_TTL_MS } from "./budget";

export type WithSyncLockResult<T> =
  | { status: "ran"; value: T }
  | { status: "busy" };

/**
 * Run `fn` while holding the sync lock for (tenantId, connectionKey).
 *
 * - Another run holds the lock: returns { status: 'busy' } and does not call fn.
 * - Otherwise fn runs with the lock generation. The lock is always released in
 *   `finally`, even when fn throws (the error is rethrown after release).
 * - A release failure is swallowed: the lease expires after `ttlMs` anyway, and
 *   a release error must not hide fn's result.
 */
export async function withSyncLock<T>(
  store: MailboxSyncStore,
  tenantId: string,
  connectionKey: string,
  fn: (generation: number) => Promise<T>,
  ttlMs: number = MAILBOX_SYNC_LOCK_TTL_MS,
): Promise<WithSyncLockResult<T>> {
  const generation = await store.acquireLock(tenantId, connectionKey, ttlMs);
  if (generation == null) {
    return { status: "busy" };
  }
  try {
    const value = await fn(generation);
    return { status: "ran", value };
  } finally {
    try {
      await store.releaseLock(tenantId, connectionKey, generation);
    } catch {
      // Lease expiry (ttlMs) frees the lock if the release write fails.
    }
  }
}
