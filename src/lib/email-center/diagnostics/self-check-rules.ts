/**
 * Rules for the Gmail mailbox self-check. Pure: no I/O, so the client panel and the
 * server check read the same cooldown.
 *
 * Each "Check mailbox" click (or each run that reaches the imap_challenge stage) sends one
 * self-sent message. The imap_challenge stage's checkedAt is the time of the last message,
 * so the cooldown needs no extra column and no migration.
 */

/** Minimum gap between two self-sent challenges for one Gmail mailbox route. */
export const MAILBOX_SELF_CHECK_COOLDOWN_MS = 60 * 1000;

/** Stage detail stored while the self-sent message is waiting to be seen. Server text, English. */
export const GMAIL_SELF_CHECK_WAITING_DETAIL =
  "A mailbox sync check message was sent to your Gmail inbox. Click Check mailbox to finish verification.";

type StageLike = { id: string; status: string; checkedAt?: string | null };

/**
 * Milliseconds left before another self-sent challenge may be sent. Zero when one may be sent.
 * Only a running imap_challenge stage counts: a pending or finished stage has no open challenge.
 */
export function mailboxSelfCheckWaitMs(stages: readonly StageLike[], nowMs: number): number {
  const stage = stages.find((item) => item.id === "imap_challenge");
  if (!stage || stage.status !== "running" || !stage.checkedAt) return 0;
  const sentMs = Date.parse(stage.checkedAt);
  if (Number.isNaN(sentMs)) return 0;
  return Math.max(0, sentMs + MAILBOX_SELF_CHECK_COOLDOWN_MS - nowMs);
}

/** Whole seconds to show in the countdown, rounded up. Zero when the button may be used. */
export function mailboxSelfCheckRetrySeconds(stages: readonly StageLike[], nowMs: number): number {
  return Math.ceil(mailboxSelfCheckWaitMs(stages, nowMs) / 1000);
}
