/**
 * Master switch for AUTOMATIC mailbox syncing from the scheduled jobs (the per-minute `mailbox-sync` cron and the
 * mailbox step of the 5-minute email tick). Paused by default to save compute; set
 * `EMAIL_INBOX_BACKGROUND_SYNC=on` and redeploy to resume. The manual Refresh button always syncs, and
 * sending, undo-send and the outbox worker are unaffected.
 */
export function isMailboxBackgroundSyncEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.EMAIL_INBOX_BACKGROUND_SYNC?.trim().toLowerCase() === "on";
}
