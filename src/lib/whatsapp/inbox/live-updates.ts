/**
 * Master switch for WhatsApp inbox live updates (Supabase Realtime socket, unread-badge polling, and the
 * background list/thread reconcile). Paused by default to save Vercel compute; set
 * `WHATSAPP_INBOX_LIVE_UPDATES=on` and redeploy to resume. The inbox itself keeps working while paused.
 */
export function isWhatsAppInboxLiveUpdatesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.WHATSAPP_INBOX_LIVE_UPDATES?.trim().toLowerCase() === "on";
}
