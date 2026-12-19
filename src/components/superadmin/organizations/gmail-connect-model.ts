/**
 * Gmail connect for an organization, started from the superadmin screen. PURE.
 *
 * The OAuth start route is the one the organization screen uses. It reads the company from the
 * session, so the superadmin first selects the company (see startGmailConnect in gmail-connect.ts)
 * and the route then runs as that company.
 */

export const GMAIL_CONNECTION_KEYS = ["gmail_send", "gmail_mailbox"] as const;
export type GmailConnectionKey = (typeof GMAIL_CONNECTION_KEYS)[number];

export function isGmailConnectionKey(value: string): value is GmailConnectionKey {
  return (GMAIL_CONNECTION_KEYS as readonly string[]).includes(value);
}

/** Same start route the organization Gmail rows link to. */
export function gmailStartHref(connectionKey: GmailConnectionKey): string {
  return `/api/email-center/gmail/start?connectionKey=${encodeURIComponent(connectionKey)}`;
}
