/**
 * Shared inbound processor. IMAP, Gmail and Resend Receiving all converge here.
 *
 * Order: parse, challenge (consumed), sender filters, keywords, dedupe on
 * (tenantId, provider, externalMessageId), reply match, insert ledger row, attach.
 */

import { createHash, randomUUID } from "node:crypto";
import { simpleParser, type AddressObject, type ParsedMail } from "mailparser";
import type {
  EmailDomainRef,
  EmailMessageRow,
  MessageStore,
} from "@/lib/email-center/contracts";
import { detectChallenge, type ChallengeKind } from "./challenge";
import { matchesKeywords } from "./keywords";
import {
  extractReplyToken,
  matchOutboundReply,
  normalizeRfcMessageId,
  parseMessageIdList,
} from "./match-reply";

export type InboundProvider = "imap" | "gmail" | "resend";

/** Ledger store with the two lookups inbound processing needs beyond MessageStore. */
export interface InboundMessageStore extends MessageStore {
  /** Dedupe lookup on the unique (tenantId, provider, externalMessageId) key. */
  findByExternalMessageId(
    tenantId: string,
    provider: string,
    externalMessageId: string,
  ): Promise<EmailMessageRow | null>;
  /** Reply matching. Must return outbound rows only (direction = 'outbound'). */
  findOutboundByRfcMessageId(
    tenantId: string,
    rfcMessageId: string,
  ): Promise<EmailMessageRow | null>;
}

/** Business-object side of attachment. Implemented by the document and receivable workstream. */
export interface DomainLinker {
  linkToDomain(args: {
    tenantId: string;
    domainType: string;
    domainId: string;
    messageId: string;
  }): Promise<void>;
  /** Resolves a subject token (e.g. "SI-0024") to a business object, or null. */
  resolveTokenToDomain(tenantId: string, token: string): Promise<EmailDomainRef | null>;
}

/** Consumes a challenge (updates connection verification state). Optional. */
export interface ChallengeSink {
  consume(args: { tenantId: string; kind: ChallengeKind; token?: string }): Promise<void>;
}

/** Message fields after parsing. Header keys are lowercase. */
export type ParsedInboundFields = {
  messageId?: string;
  /** Sender as an address or "Name <address>". */
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
  inReplyTo?: string;
  references?: string;
};

export const INBOUND_SKIP_REASONS = [
  "invalid_sender",
  "own_mailbox",
  "automated_sender",
  "automated_message",
  "no_tenant_route",
  "missing_source",
] as const;
export type InboundSkipReason = (typeof INBOUND_SKIP_REASONS)[number];

export type InboundOutcome =
  | { outcome: "imported"; messageId: string }
  | { outcome: "merged"; messageId: string; domain: EmailDomainRef }
  | { outcome: "duplicate" }
  | { outcome: "skipped_keyword" }
  | { outcome: "skipped"; reason: InboundSkipReason }
  | { outcome: "challenge"; kind: ChallengeKind; token?: string }
  | { outcome: "error"; retryable: boolean; message: string };

export type InboundProcessDeps = {
  messages: InboundMessageStore;
  domains: DomainLinker;
  challenges?: ChallengeSink;
  /** Raw MIME parser. Defaults to mailparser simpleParser. */
  parse?: (raw: Buffer) => Promise<ParsedMail>;
  /** Ledger row id generator. Defaults to randomUUID. */
  newId?: () => string;
  /** Clock in epoch ms. Defaults to Date.now. */
  now?: () => number;
};

export type InboundSource =
  | { raw: Buffer | Uint8Array | string }
  | { fields: ParsedInboundFields };

export type ProcessInboundInput = {
  tenantId: string;
  connectionKey: string;
  provider: InboundProvider;
  source: InboundSource;
  /** Sync keywords. Empty means import everything. */
  keywords: readonly string[];
  /** Used when the message has no Message-ID (for example "imap-uid-42" or the Resend email id). */
  fallbackExternalId?: string;
  /** The mailbox's own address. Mail from it is skipped. */
  mailboxAddress?: string;
  deps: InboundProcessDeps;
};

/** Body text kept on processing (matches the Amekit Sales and Collect sync limit). */
export const INBOUND_MAX_BODY_CHARS = 8000;

const MAILPARSER_OPTIONS = {
  skipImageLinks: true,
  maxHtmlLengthToParse: 100_000,
  skipTextToHtml: true,
} as const;

const AUTOMATED_LOCALPART = /^(mailer-daemon|postmaster|no-?reply|donotreply|bounce|blackhole)(\+|$)/i;
const PRECEDENCE_SKIP = /^(bulk|junk|auto_reply)/i;

/** Bare lowercase address from "Name <a@b>" or "a@b". Empty string when there is no @. */
export function extractBareEmail(raw: string | null | undefined): string {
  if (!raw?.trim()) return "";
  const angle = raw.match(/<([^>\s]+)>/);
  const email = (angle ? angle[1] : raw).trim().toLowerCase();
  return email.includes("@") ? email : "";
}

/** Automated sender by local part (mailer-daemon, noreply, ...). */
export function isAutomatedSender(email: string): boolean {
  const local = email.split("@")[0] ?? "";
  return AUTOMATED_LOCALPART.test(local);
}

/** Auto-submitted, bulk precedence and auto-reply headers. */
export function isAutomatedHeaders(headers: Record<string, string>): boolean {
  const autoSubmitted = headers["auto-submitted"]?.trim();
  if (autoSubmitted && !/^no$/i.test(autoSubmitted)) return true;
  const precedence = headers.precedence?.trim();
  if (precedence && PRECEDENCE_SKIP.test(precedence)) return true;
  if (headers["x-autoreply"]?.trim()) return true;
  if (headers["x-auto-reply"]?.trim()) return true;
  if (headers["x-autorespond"]?.trim()) return true;
  return false;
}

/** Message-ID without angle brackets, or "" when absent. */
export function normalizeExternalMessageId(raw: string | null | undefined): string {
  return normalizeRfcMessageId(raw);
}

/** Plain text from HTML (tags dropped, common entities decoded). */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

/** Body text: plain text part, else HTML converted to text. Capped at INBOUND_MAX_BODY_CHARS. */
export function bodyTextFromFields(fields: ParsedInboundFields): string {
  const text = fields.text.trim();
  const body = text || (fields.html.trim() ? htmlToPlainText(fields.html) : "");
  return body.slice(0, INBOUND_MAX_BODY_CHARS);
}

function headerValueToString(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(headerValueToString).filter(Boolean).join(" ");
  if (value && typeof value === "object") {
    const v = value as { text?: unknown; value?: unknown };
    if (typeof v.text === "string") return v.text;
    if (typeof v.value === "string") return v.value;
  }
  return "";
}

function addressList(value: AddressObject | AddressObject[] | undefined): string[] {
  if (!value) return [];
  const groups = Array.isArray(value) ? value : [value];
  return groups
    .flatMap((group) => group.value ?? [])
    .map((entry) => extractBareEmail(entry.address))
    .filter(Boolean);
}

/** Map a mailparser result to the processor's field shape. */
export function parsedMailToFields(parsed: ParsedMail): ParsedInboundFields {
  const headers: Record<string, string> = {};
  for (const [key, value] of parsed.headers ?? []) {
    const text = headerValueToString(value).trim();
    if (text) headers[key.toLowerCase()] = text;
  }
  const fromEntry = parsed.from?.value?.[0];
  const references = Array.isArray(parsed.references)
    ? parsed.references.join(" ")
    : parsed.references;
  return {
    messageId: parsed.messageId,
    from: fromEntry?.address ?? parsed.from?.text ?? "",
    to: addressList(parsed.to),
    cc: addressList(parsed.cc),
    subject: typeof parsed.subject === "string" ? parsed.subject : "",
    text: typeof parsed.text === "string" ? parsed.text : "",
    html: typeof parsed.html === "string" ? parsed.html : "",
    headers,
    inReplyTo: typeof parsed.inReplyTo === "string" ? parsed.inReplyTo : headers["in-reply-to"],
    references: references || headers.references,
  };
}

function syntheticExternalId(fields: ParsedInboundFields, fromEmail: string, body: string): string {
  const digest = createHash("sha256")
    .update([fromEmail, fields.subject, body.slice(0, 200)].join("\n"))
    .digest("hex")
    .slice(0, 40);
  return `synthetic-${digest}`;
}

function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  if (e?.code === "23505") return true;
  return typeof e?.message === "string" && /duplicate key/i.test(e.message);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Process one inbound message. Never throws for expected outcomes.
 * Store or parser failures return { outcome: 'error' } with `retryable`.
 */
export async function processInboundMessage(
  input: ProcessInboundInput,
): Promise<InboundOutcome> {
  const { deps, tenantId, provider, connectionKey } = input;
  const nowMs = (deps.now ?? Date.now)();

  let fields: ParsedInboundFields;
  if ("fields" in input.source) {
    fields = input.source.fields;
  } else {
    const raw = input.source.raw;
    if (!raw || raw.length === 0) {
      return { outcome: "skipped", reason: "missing_source" };
    }
    try {
      const buffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as Uint8Array | string);
      const parsed = await (deps.parse ?? defaultParse)(buffer);
      fields = parsedMailToFields(parsed);
    } catch (err) {
      return { outcome: "error", retryable: false, message: `parse failed: ${errorMessage(err)}` };
    }
  }

  // 1. Challenges are consumed and never imported.
  const challenge = detectChallenge({ subject: fields.subject, headers: fields.headers });
  if (challenge.kind) {
    try {
      await deps.challenges?.consume({
        tenantId,
        kind: challenge.kind,
        token: challenge.token,
      });
    } catch (err) {
      return { outcome: "error", retryable: true, message: errorMessage(err) };
    }
    return { outcome: "challenge", kind: challenge.kind, token: challenge.token };
  }

  // 2. Sender filters.
  const fromEmail = extractBareEmail(fields.from);
  if (!fromEmail) {
    return { outcome: "skipped", reason: "invalid_sender" };
  }
  if (isAutomatedSender(fromEmail)) {
    return { outcome: "skipped", reason: "automated_sender" };
  }
  const ownAddress = extractBareEmail(input.mailboxAddress);
  if (ownAddress && ownAddress === fromEmail) {
    return { outcome: "skipped", reason: "own_mailbox" };
  }
  if (isAutomatedHeaders(fields.headers)) {
    return { outcome: "skipped", reason: "automated_message" };
  }

  // 3. Keyword filter (shared with Resend inbound).
  const body = bodyTextFromFields(fields);
  if (!matchesKeywords(input.keywords, fields.subject, body)) {
    return { outcome: "skipped_keyword" };
  }

  // 4. Dedupe on the provider message id.
  const externalMessageId =
    normalizeExternalMessageId(fields.messageId) ||
    input.fallbackExternalId?.trim() ||
    syntheticExternalId(fields, fromEmail, body);
  try {
    const existing = await deps.messages.findByExternalMessageId(
      tenantId,
      provider,
      externalMessageId,
    );
    if (existing) {
      return { outcome: "duplicate" };
    }
  } catch (err) {
    return { outcome: "error", retryable: true, message: errorMessage(err) };
  }

  // 5. Reply matching: thread first, then subject token.
  const subject = fields.subject.trim() || "(no subject)";
  let domain: EmailDomainRef | null = null;
  try {
    const match = await matchOutboundReply(
      {
        inReplyTo: fields.inReplyTo,
        references: fields.references,
        subject: fields.subject,
      },
      (rfcId) => deps.messages.findOutboundByRfcMessageId(tenantId, rfcId),
    );
    if (match?.kind === "thread" && match.messageRow.domainType && match.messageRow.domainId) {
      domain = {
        domainType: match.messageRow.domainType,
        domainId: match.messageRow.domainId,
      };
    }
    if (!domain) {
      const token = match?.kind === "token" ? match.token : extractReplyToken(fields.subject);
      if (token) {
        domain = await deps.domains.resolveTokenToDomain(tenantId, token);
      }
    }
  } catch (err) {
    return { outcome: "error", retryable: true, message: errorMessage(err) };
  }

  // 6. Insert the ledger row. A unique-key race counts as a duplicate.
  const id = (deps.newId ?? randomUUID)();
  const nowIso = new Date(nowMs).toISOString();
  const row: EmailMessageRow = {
    id,
    tenantId,
    direction: "inbound",
    lane: "",
    purpose: "inbound",
    connectionKey,
    provider,
    status: "received",
    fromEmail,
    toEmails: fields.to.map(extractBareEmail).filter(Boolean),
    ccEmails: fields.cc.map(extractBareEmail).filter(Boolean),
    bccEmails: [],
    subject,
    providerMessageId: "",
    rfcMessageId: "",
    inReplyTo: parseMessageIdList(fields.inReplyTo)[0] ?? "",
    referencesHeader: fields.references ?? "",
    externalMessageId,
    idempotencyKey: "",
    domainType: domain?.domainType ?? "",
    domainId: domain?.domainId ?? "",
    usedPlatformFallback: false,
    errorCode: "",
    errorMessage: "",
    sentByUserId: "",
    sentAt: null,
    statusUpdatedAt: nowIso,
    createdAt: nowIso,
  };
  try {
    await deps.messages.insertMessage(row);
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { outcome: "duplicate" };
    }
    return { outcome: "error", retryable: true, message: errorMessage(err) };
  }

  // 7. Attach to the business object. The row already carries the domain fields,
  // so a failed link is not retried (a retry would dedupe to 'duplicate').
  if (domain) {
    try {
      await deps.domains.linkToDomain({
        tenantId,
        domainType: domain.domainType,
        domainId: domain.domainId,
        messageId: id,
      });
    } catch {
      // Best-effort: the thread view reads the domain fields on the row.
    }
    return { outcome: "merged", messageId: id, domain };
  }
  return { outcome: "imported", messageId: id };
}

async function defaultParse(raw: Buffer): Promise<ParsedMail> {
  return simpleParser(raw, MAILPARSER_OPTIONS);
}
