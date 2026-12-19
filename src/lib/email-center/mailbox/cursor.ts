/**
 * UID cursor helpers for IMAP and Gmail mailbox sync. Pure.
 *
 * The cursor is the highest UID processed for the current UIDVALIDITY.
 * A changed UIDVALIDITY invalidates every stored UID, so the cursor resets.
 */

import {
  MAILBOX_SYNC_BATCH_SIZE,
  MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES,
} from "./budget";

/** Persisted cursor state for one mailbox connection (EmailMailboxSyncState subset). */
export type MailboxCursorState = {
  uidValidity: number | null;
  lastUidProcessed: number | null;
};

export type UidValidityReconciliation = {
  /** true when the stored UIDVALIDITY differs from the server's. Must be reported. */
  resetCursor: boolean;
  /** UIDVALIDITY to store after this run. */
  uidValidity: number;
  /** Cursor after reconciliation. 0 after a reset, null when there is no cursor yet. */
  lastUidProcessed: number | null;
};

/**
 * Compare the stored UIDVALIDITY with the server's. A change resets the cursor to 0.
 * A missing stored value (first sync) is not a change.
 */
export function reconcileUidValidity(input: {
  storedUidValidity: number | null | undefined;
  lastUidProcessed: number | null | undefined;
  serverUidValidity: number;
}): UidValidityReconciliation {
  const stored = input.storedUidValidity;
  if (stored != null && stored !== input.serverUidValidity) {
    return {
      resetCursor: true,
      uidValidity: input.serverUidValidity,
      lastUidProcessed: 0,
    };
  }
  return {
    resetCursor: false,
    uidValidity: input.serverUidValidity,
    lastUidProcessed: input.lastUidProcessed ?? null,
  };
}

export type UidRange = {
  /** True when the UIDVALIDITY changed, so the cursor restarted from 0. */
  resetCursor: boolean;
  /** First UID of the batch (inclusive). */
  from: number;
  /** Last UID of the batch (inclusive). to < from means there is nothing to fetch. */
  to: number;
};

/**
 * Next UID batch after the cursor, capped at the server's highest UID.
 * Pass the already-reconciled UIDVALIDITY as `uidValidity` for a run that has
 * reset; the reset flag is still reported for logging.
 */
export function nextUidRange(input: {
  lastUidProcessed: number | null | undefined;
  uidValidity: number | null | undefined;
  serverUidValidity: number;
  serverHighestUid: number;
  batchSize?: number;
}): UidRange {
  const resetCursor =
    input.uidValidity != null && input.uidValidity !== input.serverUidValidity;
  const base = resetCursor ? 0 : Math.max(0, input.lastUidProcessed ?? 0);
  const batch = input.batchSize ?? MAILBOX_SYNC_BATCH_SIZE;
  const from = base + 1;
  const to = Math.min(input.serverHighestUid, base + batch);
  return { resetCursor, from, to };
}

/** Lookback window in minutes. Non-positive or non-finite values use the default. */
export function resolveLookbackMinutes(value: number | null | undefined): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return Math.floor(value);
  }
  return MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES;
}

/**
 * SINCE date for the first run (no cursor yet). IMAP SEARCH SINCE is day-granular,
 * so the server may return a few messages older than the window; they are still
 * processed once and dedupe handles any repeats.
 */
export function sinceForLookback(now: Date, lookbackMinutes: number): Date {
  return new Date(now.getTime() - resolveLookbackMinutes(lookbackMinutes) * 60 * 1000);
}

/**
 * Cursor base for a first run: the UID just below the oldest message found in
 * the lookback window. Returns null when the window holds no messages.
 */
export function cursorBaseFromLookbackUids(uids: readonly number[]): number | null {
  if (uids.length === 0) return null;
  let min = uids[0];
  for (const uid of uids) {
    if (uid < min) min = uid;
  }
  return Math.max(0, min - 1);
}
