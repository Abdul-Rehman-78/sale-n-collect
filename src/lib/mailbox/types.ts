export type MailboxAccount = {
  id: string;
  tenantId: string;
  name: string;
  address: string;
  provider: "gmail" | "imap";
  visibility: "private" | "shared";
  ownerId: string;
  connectionKey: string | null;
  lastSyncAt: string | null;
  syncError: string;
  historyDays: number;
  canSend: boolean;
};
export type MailboxFolder = {
  id: string;
  mailboxId: string;
  path: string;
  name: string;
  role: string;
};
export type MailboxMessage = {
  id: string;
  avatarSeed?: string;
  mailboxId: string;
  providerId: string;
  threadId: string;
  folder: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  toEmails: string[];
  ccEmails: string[];
  snippet: string;
  text: string;
  html: string;
  receivedAt: string;
  read: boolean;
  starred: boolean;
  attachments: {
    id: string;
    filename: string;
    contentType: string;
    size: number;
  }[];
  headers: string;
  inReplyTo: string;
  rfcMessageId: string;
  assignedTo: string | null;
  /** Platform-email (send-only) rows: transport status of the sent mail. */
  delivery?: { status: string; error: string };
  /** Platform-email (send-only) rows: false when the body was not stored (mail sent before bodies were kept). */
  contentStored?: boolean;
};
export type MailboxDraft = {
  id: string;
  mailboxId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html: string;
  version: number;
  inReplyTo: string;
  references: string;
  attachmentIds?: string[];
  updatedAt: string;
};
export type MailboxOperation =
  | "read"
  | "unread"
  | "star"
  | "unstar"
  | "archive"
  | "trash"
  | "restore"
  | "spam"
  | "notSpam"
  | "delete";
export type MailboxSnapshot = {
  /** Company manual-sync lookback (Inbound settings), in minutes. */
  syncLookbackMinutes?: number;
  accounts: MailboxAccount[];
  folders: MailboxFolder[];
  messages: MailboxMessage[];
  drafts: MailboxDraft[];
  outbox: {
    id: string;
    mailboxId: string;
    subject: string;
    status: string;
    notBefore: string;
  }[];
  needsMigration?: boolean;
  /** Read-only view of mail sent through JadeedX-managed email (no connected mailbox). */
  sendOnly?: boolean;
  /** Send-only view: cursor for the next page of older sent mail, or null at the end. */
  nextCursor?: string | null;
};
export type MailboxActor = { userId: string; tenantId: string; role: string };
export function canAccessMailbox(
  actor: MailboxActor,
  account: MailboxAccount,
  memberIds: string[],
): boolean {
  if (actor.tenantId !== account.tenantId) return false;
  if (account.visibility === "private") return actor.userId === account.ownerId;
  return (
    actor.role === "admin" ||
    actor.role === "superadmin" ||
    memberIds.includes(actor.userId)
  );
}
export const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
/**
 * The person a message is with. Inbound mail is from the sender; a sent copy is to the
 * recipient, since its sender is the company's own mailbox address.
 */
export function mailboxContact(
  message: Pick<
    MailboxMessage,
    "folder" | "fromName" | "fromEmail" | "toEmails"
  >,
): { name: string; email: string } {
  if (message.folder === "sent") {
    const to = message.toEmails.find(Boolean);
    if (to) return { name: "", email: to };
  }
  return { name: message.fromName, email: message.fromEmail };
}

export function parseRecipients(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[;,\n]+/)
        .map((v) => v.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}
export function matchesMailboxSearch(
  message: MailboxMessage,
  query: string,
): boolean {
  const parts = query.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  return parts.every((raw) => {
    const term = raw.replaceAll('"', "").toLowerCase();
    const colon = term.indexOf(":");
    const key = term.slice(0, colon);
    const value = term.slice(colon + 1);
    if (colon > 0) {
      if (key === "from")
        return `${message.fromName} ${message.fromEmail}`
          .toLowerCase()
          .includes(value);
      if (key === "to")
        return message.toEmails.some((v) => v.toLowerCase().includes(value));
      if (key === "subject")
        return message.subject.toLowerCase().includes(value);
      if (key === "is")
        return value === "unread"
          ? !message.read
          : value === "starred"
            ? message.starred
            : false;
      if (key === "has")
        return value === "attachment" && message.attachments.length > 0;
      if (key === "after" || key === "before") {
        const date = Date.parse(value);
        return (
          Number.isFinite(date) &&
          (key === "after"
            ? Date.parse(message.receivedAt) >= date
            : Date.parse(message.receivedAt) < date)
        );
      }
    }
    return `${message.subject} ${message.fromName} ${message.fromEmail} ${message.text}`
      .toLowerCase()
      .includes(term);
  });
}

/** Collections billing copies live in a system mailbox that has no provider connection. */
export const COLLECTIONS_BILLING_KEY_PREFIX = "system:collections-billing:";
export function isCollectionsBillingMailbox(
  account: Pick<MailboxAccount, "connectionKey">,
): boolean {
  return (
    account.connectionKey?.startsWith(COLLECTIONS_BILLING_KEY_PREFIX) === true
  );
}

/** Demo connections are local fixtures and must never contact a mail provider. */
export function isDemoMailbox(
  account: Pick<MailboxAccount, "connectionKey">,
): boolean {
  return account.connectionKey?.startsWith("demo:mailbox-ui:") === true;
}
