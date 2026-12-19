import type { EmailMessageStatus } from "@/lib/email-center/contracts";
import type { EmailStatusTone } from "@/components/email-center/ui/health";

/**
 * Badge tone for a ledger message status. The tone sets the colour only; the translated label
 * carries the meaning, so colour is never the only cue.
 *
 * EmailStatusTone has no violet entry. "pending" and "verifying" both render the violet badge,
 * so queued (in flight) uses "pending" and received (inbound, informational) uses "verifying".
 */
const TONE_BY_STATUS: Record<EmailMessageStatus, EmailStatusTone> = {
  queued: "pending",
  sent: "ready",
  delivered: "ready",
  opened: "ready",
  received: "verifying",
  failed: "danger",
  bounced: "danger",
  complained: "danger",
  blocked: "danger",
};

/** Tone for a thread row. Unknown values from the database fall back to neutral. */
export function messageStatusTone(status: EmailMessageStatus): EmailStatusTone {
  return TONE_BY_STATUS[status] ?? "neutral";
}
