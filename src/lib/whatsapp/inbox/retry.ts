export const MAX_INBOX_REALTIME_RETRIES = 10;

/**
 * How long the realtime socket must stay subscribed before the retry budget and backoff are refilled.
 * Refilling on every successful subscribe let a socket that subscribes and then drops retry every
 * second without ever reaching MAX_INBOX_REALTIME_RETRIES.
 */
export const INBOX_REALTIME_STABLE_MS = 60_000;

/** Cadence of the fallback summary poll from one tab (socket down, or a page without the socket). */
export const INBOX_SYNC_MIN_INTERVAL_MS = 60_000;

/**
 * Smallest gap between any two summary reads. It only de-duplicates bursts (mount, then subscribe, then a
 * reconnect). The 60 s cadence comes from the poll timer, never from this gate, so timer jitter cannot skip
 * a poll tick and a reconnect catch-up is not held back for a minute.
 */
export const INBOX_SYNC_BURST_GAP_MS = 5_000;

/** Longest gap between fallback summary polls once the unread count has stopped changing. */
export const INBOX_SYNC_MAX_INTERVAL_MS = 300_000;

/**
 * Delay before the next fallback summary poll. It starts at the base cadence and doubles after each poll that
 * saw the same unread count, up to INBOX_SYNC_MAX_INTERVAL_MS. A changed count, a tab becoming visible, or a
 * reconnect resets `unchangedPolls` to 0, so a busy inbox still polls once a minute.
 */
export function nextInboxPollDelayMs(unchangedPolls: number): number {
  const steps = Math.max(0, Math.floor(unchangedPolls));
  return Math.min(INBOX_SYNC_MIN_INTERVAL_MS * 2 ** Math.min(steps, 10), INBOX_SYNC_MAX_INTERVAL_MS);
}

/** True when a new summary read is allowed. `lastSyncAt` is 0 before the first read. */
export function planInboxSync(lastSyncAt: number, now: number, minGapMs = INBOX_SYNC_MIN_INTERVAL_MS): boolean {
  return now - lastSyncAt >= minGapMs;
}

export function planInboxRealtimeRetry(retriesScheduled: number, delayMs: number) {
  if (retriesScheduled >= MAX_INBOX_REALTIME_RETRIES) return null;
  return {
    retriesScheduled: retriesScheduled + 1,
    delayMs,
    nextDelayMs: Math.min(delayMs * 2, 30_000),
  };
}
