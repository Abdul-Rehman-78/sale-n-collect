/**
 * Mailbox sync budgets and the run planner. Pure: no I/O, no clock reads.
 *
 * Ported from Amekit Sales and Collect lib/org-email-quota/constants.ts and lib/mailbox-sync/cursor.ts.
 */

/** UIDs fetched per batch (one UID range per batch). */
export const MAILBOX_SYNC_BATCH_SIZE = 50;
/** Messages examined in one manual sync request. */
export const MAILBOX_SYNC_MAX_EXAMINED = 200;
/** Wall-clock budget for one manual sync request. */
export const MAILBOX_SYNC_MAX_DURATION_MS = 45_000;
/** Ledger mutations (imports or merges) allowed in one request. */
export const MAILBOX_SYNC_MAX_MUTATIONS = 100;
/** Sync lock lease. A crashed run frees the lock after this long. */
export const MAILBOX_SYNC_LOCK_TTL_MS = 5 * 60 * 1000;
/** Lookback used when settings give no positive value (7 days). */
export const MAILBOX_SYNC_DEFAULT_LOOKBACK_MINUTES = 7 * 24 * 60;

export const MAILBOX_SYNC_BUDGET = {
  batchSize: MAILBOX_SYNC_BATCH_SIZE,
  maxExamined: MAILBOX_SYNC_MAX_EXAMINED,
  maxDurationMs: MAILBOX_SYNC_MAX_DURATION_MS,
  maxMutations: MAILBOX_SYNC_MAX_MUTATIONS,
} as const;

export type SyncStopReason =
  | "complete"
  | "budget_examined"
  | "budget_time"
  | "budget_mutations"
  | "batch_done";

export type SyncPlanState = {
  /** Highest UID processed so far (0 when none). */
  lastUidProcessed: number;
  /** Highest UID currently on the server. */
  serverHighestUid: number;
};

export type SyncPlanInput = {
  state: SyncPlanState;
  /** Current time, epoch ms or a Date. */
  now: number | Date;
  examinedSoFar: number;
  mutationsSoFar: number;
  /** Run start, epoch ms or a Date. */
  startedAt: number | Date;
};

export type SyncPlan = {
  /** true when another batch or message may be processed in this request. */
  continue: boolean;
  reason: SyncStopReason;
};

function toMs(value: number | Date): number {
  return typeof value === "number" ? value : value.getTime();
}

/**
 * Decide whether a manual sync request should keep going.
 * Order: complete beats budgets; budgets are checked examined, mutations, time.
 * When nothing stops the run, reason is 'batch_done' and continue is true.
 */
export function planSyncRun(input: SyncPlanInput): SyncPlan {
  if (input.state.lastUidProcessed >= input.state.serverHighestUid) {
    return { continue: false, reason: "complete" };
  }
  if (input.examinedSoFar >= MAILBOX_SYNC_MAX_EXAMINED) {
    return { continue: false, reason: "budget_examined" };
  }
  if (input.mutationsSoFar >= MAILBOX_SYNC_MAX_MUTATIONS) {
    return { continue: false, reason: "budget_mutations" };
  }
  const elapsed = toMs(input.now) - toMs(input.startedAt);
  if (elapsed >= MAILBOX_SYNC_MAX_DURATION_MS) {
    return { continue: false, reason: "budget_time" };
  }
  return { continue: true, reason: "batch_done" };
}
