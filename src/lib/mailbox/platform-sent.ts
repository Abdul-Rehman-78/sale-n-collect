import "server-only";
import { createHash } from "node:crypto";
import sanitizeHtml from "sanitize-html";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { createEmailCenterStores } from "@/lib/email-center/store";
import { hasActiveCompanySendRoute } from "@/lib/email-center/engine/readiness";
import { EMAIL_FAILURE_MESSAGES } from "@/lib/email-center/copy";
import { decodeActivityCursor, encodeActivityCursor } from "@/lib/email-center/activity/list";
import type { EmailFailureCode } from "@/lib/email-center/contracts";
import { lakeCityBillLogoDataUrl } from "@/lib/document-email/bill-email";
import { LAKE_CITY_BILL_LOGO_CID } from "@/lib/document-email/lake-city-bill-shell";
import { mailboxActor } from "./server";
import type {
  MailboxAccount,
  MailboxActor,
  MailboxFolder,
  MailboxMessage,
  MailboxSnapshot,
} from "./types";

/**
 * Read-only view of customer mail a company sent through Amekit-managed email, the email
 * counterpart of the WhatsApp send-only inbox (`accessSendOnly`). Rows come from the EmailMessage
 * transport ledger: outbound, platform route, manual and automation lanes only. System mail
 * (OTP, password, invitations) is excluded and never has a stored body.
 */

export const PLATFORM_MAILBOX_ID = "platform-email";
export const PLATFORM_SENT_PAGE_SIZE = 25;
const MAX_QUERY_LENGTH = 100;
const TABLE = "EmailMessage";
const LIST_COLUMNS =
  "id,subject,fromEmail,toEmails,ccEmails,status,errorCode,bodyText,createdAt,sentAt";
const THREAD_COLUMNS = `${LIST_COLUMNS},bodyHtml,attachments,rfcMessageId`;

export type PlatformSentRow = {
  id: string;
  subject: string;
  fromEmail: string;
  toEmails: string[];
  ccEmails: string[];
  status: string;
  errorCode: string;
  bodyText: string;
  bodyHtml: string;
  attachments: { filename: string; contentType: string; size: number }[];
  rfcMessageId: string;
  createdAt: string;
  sentAt: string | null;
};

const text = (value: unknown) => (typeof value === "string" ? value : "");
const strings = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

function toRow(raw: Record<string, unknown>): PlatformSentRow {
  const attachments = Array.isArray(raw.attachments) ? raw.attachments : [];
  return {
    id: text(raw.id),
    subject: text(raw.subject),
    fromEmail: text(raw.fromEmail),
    toEmails: strings(raw.toEmails),
    ccEmails: strings(raw.ccEmails),
    status: text(raw.status),
    errorCode: text(raw.errorCode),
    bodyText: text(raw.bodyText),
    bodyHtml: text(raw.bodyHtml),
    attachments: attachments.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const a = item as Record<string, unknown>;
      return [{ filename: text(a.filename), contentType: text(a.contentType), size: Number(a.size) || 0 }];
    }),
    rfcMessageId: text(raw.rfcMessageId),
    createdAt: text(raw.createdAt),
    sentAt: raw.sentAt ? text(raw.sentAt) : null,
  };
}

/** True when the company sends through Amekit-managed email (it has no send route of its own). */
export async function usesPlatformEmail(tenantId: string): Promise<boolean> {
  const states = await createEmailCenterStores().connections.listConnectionStates(tenantId);
  return !hasActiveCompanySendRoute(states, tenantId);
}

/** Message HTML renders inside a script-free sandboxed iframe; this still drops anything executable. */
export function sanitizeSentHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2", "span", "div", "center"]),
    allowedAttributes: {
      "*": ["style", "align", "dir", "class", "width", "height", "bgcolor"],
      a: ["href", "name", "target", "rel"],
      img: ["src", "alt", "width", "height"],
      td: ["colspan", "rowspan", "valign"],
    },
    // The <title> is not message content; without this its text would show above the body.
    nonTextTags: ["script", "style", "textarea", "option", "noscript", "title"],
    allowedSchemes: ["http", "https", "mailto", "tel", "cid"],
    allowedSchemesByTag: { img: ["http", "https", "cid"] },
  });
}

function failureLine(code: string): string {
  if (!code) return "";
  return (EMAIL_FAILURE_MESSAGES as Record<string, string>)[code as EmailFailureCode] ?? "";
}

function snippetOf(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 160);
}

/** Escape LIKE wildcards and the PostgREST filter delimiters from a user search term. */
function searchTerm(raw: string): string {
  return raw
    .trim()
    .slice(0, MAX_QUERY_LENGTH)
    .replace(/[\\%_,(){}"]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Conversation key: the customer a mail was sent to (first To address, lowercased). */
export function conversationKey(row: Pick<PlatformSentRow, "toEmails">): string {
  return (row.toEmails.find(Boolean) ?? "").trim().toLowerCase();
}

export function toMailboxMessage(row: PlatformSentRow, opts: { withBody: boolean }): MailboxMessage {
  const to = conversationKey(row);
  return {
    id: row.id,
    avatarSeed: createHash("sha256").update(`${PLATFORM_MAILBOX_ID}:${to.trim().toLowerCase()}`).digest("hex"),
    mailboxId: PLATFORM_MAILBOX_ID,
    providerId: row.id,
    threadId: to,
    folder: "sent",
    subject: row.subject,
    fromName: "",
    fromEmail: row.fromEmail,
    toEmails: row.toEmails,
    ccEmails: row.ccEmails,
    snippet: snippetOf(row.bodyText),
    text: row.bodyText,
    html: opts.withBody ? sanitizeSentHtml(row.bodyHtml) : "",
    receivedAt: row.sentAt ?? row.createdAt,
    read: true,
    starred: false,
    attachments: row.attachments.map((a, index) => ({
      id: `${row.id}:${index}`,
      filename: a.filename,
      contentType: a.contentType,
      size: a.size,
    })),
    headers: "",
    inReplyTo: "",
    rfcMessageId: row.rfcMessageId,
    assignedTo: null,
    delivery: { status: row.status, error: failureLine(row.errorCode) },
    contentStored: Boolean(row.bodyHtml || row.bodyText),
  };
}

function platformAccount(actor: MailboxActor): MailboxAccount {
  return {
    id: PLATFORM_MAILBOX_ID,
    tenantId: actor.tenantId,
    name: "Amekit Sales and Collect Email",
    address: "",
    provider: "imap",
    visibility: "shared",
    ownerId: "",
    connectionKey: null,
    lastSyncAt: null,
    syncError: "",
    historyDays: 0,
    canSend: false,
  };
}

const SENT_FOLDER: MailboxFolder = {
  id: `${PLATFORM_MAILBOX_ID}:sent`,
  mailboxId: PLATFORM_MAILBOX_ID,
  path: "sent",
  name: "Sent",
  role: "sent",
};

/**
 * One page of platform-route customer mail for the actor's company, newest first.
 * The tenant always comes from the session actor, never from the client.
 */
export async function listPlatformSent(
  actor: MailboxActor,
  options: { cursor?: string | null; q?: string; limit?: number } = {},
): Promise<{ rows: PlatformSentRow[]; nextCursor: string | null }> {
  const limit = Math.min(100, Math.max(1, Math.floor(options.limit ?? PLATFORM_SENT_PAGE_SIZE)));
  const cursor = decodeActivityCursor(options.cursor);
  let query = getSupabaseServiceRole()
    .from(TABLE)
    .select(LIST_COLUMNS)
    .eq("tenantId", actor.tenantId)
    .eq("direction", "outbound")
    .eq("usedPlatformFallback", true)
    .in("lane", ["manual", "automation"])
    .order("createdAt", { ascending: false })
    .order("id", { ascending: false });
  const term = searchTerm(options.q ?? "");
  if (term) query = query.or(`subject.ilike.%${term}%,toEmails.cs.{${term.replace(/\s/g, "")}}`);
  if (cursor) {
    query = query.or(
      `createdAt.lt."${cursor.createdAt}",and(createdAt.eq."${cursor.createdAt}",id.lt."${cursor.id}")`,
    );
  }
  const { data, error } = await query.limit(limit + 1);
  if (error) throw new Error("Email storage is unavailable.");
  const records = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  const hasMore = records.length > limit;
  const rows = (hasMore ? records.slice(0, limit) : records).map(toRow);
  const last = rows[rows.length - 1];
  return {
    rows,
    nextCursor: hasMore && last ? encodeActivityCursor({ createdAt: last.createdAt, id: last.id }) : null,
  };
}

/** One sent message with its sanitised body, scoped to the actor's company. */
export async function loadPlatformSentMessage(actor: MailboxActor, id: string): Promise<MailboxMessage | null> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return null;
  const { data, error } = await getSupabaseServiceRole()
    .from(TABLE)
    .select(THREAD_COLUMNS)
    .eq("tenantId", actor.tenantId)
    .eq("id", id)
    .eq("direction", "outbound")
    .eq("usedPlatformFallback", true)
    .in("lane", ["manual", "automation"])
    .maybeSingle();
  if (error) throw new Error("Email storage is unavailable.");
  if (!data) return null;
  const message = toMailboxMessage(toRow(data as unknown as Record<string, unknown>), { withBody: true });
  // The sent mail references its inline logo as cid:, which a browser cannot resolve. Swap in the same
  // image as a data URL after sanitising, so no data: scheme is ever accepted from stored HTML.
  const cid = `cid:${LAKE_CITY_BILL_LOGO_CID}`;
  if (message.html.includes(cid)) {
    const logo = await lakeCityBillLogoDataUrl().catch(() => null);
    if (logo) message.html = message.html.replaceAll(cid, logo);
  }
  return message;
}

const CONVERSATION_SCAN_LIMIT = 500;

/** Every message sent to one customer (newest first, no bodies), from the company's latest ledger rows. */
export async function loadPlatformSentConversation(actor: MailboxActor, key: string): Promise<MailboxMessage[]> {
  const wanted = key.trim().toLowerCase();
  if (!wanted || wanted.length > 320) return [];
  const { data, error } = await getSupabaseServiceRole()
    .from(TABLE)
    .select(LIST_COLUMNS)
    .eq("tenantId", actor.tenantId)
    .eq("direction", "outbound")
    .eq("usedPlatformFallback", true)
    .in("lane", ["manual", "automation"])
    .order("createdAt", { ascending: false })
    .order("id", { ascending: false })
    .limit(CONVERSATION_SCAN_LIMIT);
  if (error) throw new Error("Email storage is unavailable.");
  const records = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  return records
    .map(toRow)
    .filter((row) => conversationKey(row) === wanted)
    .map((row) => toMailboxMessage(row, { withBody: false }));
}

export async function platformSentSnapshot(
  actor: MailboxActor,
  options: { cursor?: string | null; q?: string; selectedThread?: string } = {},
): Promise<MailboxSnapshot> {
  const page = await listPlatformSent(actor, options);
  let messages = page.rows.map((row) => toMailboxMessage(row, { withBody: false }));
  if (options.selectedThread) {
    const conversation = await loadPlatformSentConversation(actor, options.selectedThread);
    const latest = conversation[0] ? await loadPlatformSentMessage(actor, conversation[0].id) : null;
    const byId = new Map(messages.map((m) => [m.id, m]));
    for (const m of conversation) byId.set(m.id, m);
    if (latest) byId.set(latest.id, latest);
    messages = [...byId.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  }
  return {
    accounts: [platformAccount(actor)],
    folders: [SENT_FOLDER],
    messages,
    drafts: [],
    outbox: [],
    sendOnly: true,
    nextCursor: page.nextCursor,
  };
}

/** Actor for every platform-sent read: the same `email.inbox.view` gate and tenant scoping as the mailbox. */
export async function platformSentActor(): Promise<MailboxActor> {
  const actor = await mailboxActor("email.inbox.view");
  if (!(await usesPlatformEmail(actor.tenantId))) throw new Error("This company sends from its own email account.");
  return actor;
}
