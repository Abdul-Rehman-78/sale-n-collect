/**
 * Custom IMAP mailbox limit, shared by the organization and superadmin add paths. PURE.
 *
 * The store enforces the same number (MAX_IMAP_MAILBOXES in store/imap-store.ts, which is
 * server-only). This module keeps the refusal text and its matcher in one place, so both
 * screens map the limit to the same copy instead of the generic failure text.
 */

export const CUSTOM_IMAP_MAILBOX_LIMIT = 10;

/** Refusal text the connection service attaches to the "mailbox" field when the limit is reached. */
export const IMAP_MAILBOX_LIMIT_MESSAGE = `Up to ${CUSTOM_IMAP_MAILBOX_LIMIT} mailboxes can be connected.`;

const LIMIT_PATTERN = /up to \d+ mailboxes can be connected|maximum of \d+ custom imap mailboxes reached/i;

/** True when a server message reports the custom IMAP mailbox limit. */
export function isMailboxLimitMessage(message: string | null | undefined): boolean {
  return Boolean(message && LIMIT_PATTERN.test(message));
}

export type MailboxAddRefusal = {
  code: "mailbox_limit" | "failed";
  message: string;
};

/**
 * Maps a failed mailbox add to what the screen shows. The limit arrives as a field error on
 * "mailbox", not as the top-level message, so both places are checked. Any other refusal keeps
 * its own message, or the generic fallback when the server sent none.
 */
export function mailboxAddRefusal(input: {
  message?: string | null;
  fieldErrors?: { mailbox?: string | null } | null;
}): MailboxAddRefusal {
  const mailboxError = input.fieldErrors?.mailbox ?? null;
  if (isMailboxLimitMessage(mailboxError) || isMailboxLimitMessage(input.message)) {
    return { code: "mailbox_limit", message: IMAP_MAILBOX_LIMIT_MESSAGE };
  }
  const message = mailboxError || input.message || "The mailbox could not be added.";
  return { code: "failed", message };
}

/** True when the company already holds the maximum number of custom mailboxes. */
export function atMailboxLimit(mailboxCount: number): boolean {
  return mailboxCount >= CUSTOM_IMAP_MAILBOX_LIMIT;
}
