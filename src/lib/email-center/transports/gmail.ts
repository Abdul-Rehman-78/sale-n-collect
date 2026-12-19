/**
 * Gmail send over the Gmail REST API (users.messages.send) on HTTPS.
 *
 * Replaces the SMTP XOAUTH2 path to smtp.gmail.com:465, which the deployed app could not
 * keep open. The message is built with nodemailer's MIME composer (the same builder the SMTP
 * path uses), base64url-encoded, and posted with the company's Gmail grant. The grant scope
 * https://mail.google.com/ covers this API, so no re-consent is needed.
 */

import { randomUUID } from "node:crypto";
import MailComposer from "nodemailer/lib/mail-composer";
import { EmailTransportHttpError, redactSecrets } from "../engine/errors";
import { toNodemailerAttachments, type SmtpMessage } from "./smtp";

export const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1";
/** Plain mail. Ambiguous timeouts are reported as outcome unknown, so the budget stays generous. */
export const GMAIL_DEFAULT_TIMEOUT_MS = 10_000;
export const GMAIL_ATTACHMENT_TIMEOUT_MS = 60_000;

export type GmailCredentials = {
  accountEmail: string;
  accessToken: string;
};

export type SendViaGmailOptions = {
  /** Injected for tests. Defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Overrides the default per-send budget (tests only). */
  timeoutMs?: number;
};

export type SendViaGmailResult = {
  /** Gmail's message id (the REST id, not the RFC Message-ID). */
  providerMessageId: string;
  /** The RFC 5322 Message-ID set on the outgoing message. */
  rfcMessageId: string;
};

function headerValue(headers: Record<string, string>, name: string): string | null {
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
  const value = key ? headers[key]?.trim() : "";
  return value ? value : null;
}

function withoutHeader(headers: Record<string, string>, name: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== name.toLowerCase()) result[key] = value;
  }
  return result;
}

function domainOf(address: string): string {
  const at = address.lastIndexOf("@");
  const domain = at >= 0 ? address.slice(at + 1).replace(/[^a-z0-9.-]/gi, "") : "";
  return domain || "localhost";
}

/**
 * Raw RFC 822 bytes for one message. The Message-ID is fixed by the caller so the ledger can
 * store it before the send, and so a mailbox-owned id (job.rfcMessageId) is kept.
 */
export async function buildGmailRawMessage(message: SmtpMessage, messageId: string): Promise<Buffer> {
  const composer = new MailComposer({
    from: message.from,
    ...(message.replyTo ? { replyTo: message.replyTo } : {}),
    to: message.to,
    ...(message.cc.length > 0 ? { cc: message.cc } : {}),
    ...(message.bcc.length > 0 ? { bcc: message.bcc } : {}),
    subject: message.subject,
    html: message.html,
    ...(message.text?.trim() ? { text: message.text.trim() } : {}),
    attachments: toNodemailerAttachments(message.attachments),
    headers: withoutHeader(message.headers, "Message-ID"),
    messageId,
  });
  return composer.compile().build();
}

function parseJsonObject(text: string): Record<string, unknown> {
  if (!text.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Maps a non-2xx Gmail response to the shared transport error the classifier reads. */
function gmailHttpError(status: number, text: string, headers: Headers, accessToken: string): EmailTransportHttpError {
  const body = parseJsonObject(text);
  const error = (body.error && typeof body.error === "object" ? body.error : {}) as Record<string, unknown>;
  const rawMessage =
    typeof error.message === "string" && error.message.trim() ? error.message : text.trim() || `Gmail API returned ${status}`;
  const details = Array.isArray(error.errors) ? (error.errors as Array<Record<string, unknown>>) : [];
  const reason =
    typeof details[0]?.reason === "string"
      ? details[0].reason
      : typeof error.status === "string"
        ? error.status
        : null;
  const retryAfterSeconds = Number.parseInt(headers.get("retry-after")?.trim() ?? "", 10);
  return new EmailTransportHttpError({
    httpStatus: status,
    message: redactSecrets(rawMessage, [accessToken]),
    providerType: reason,
    retryAfterMs: Number.isFinite(retryAfterSeconds) ? retryAfterSeconds * 1000 : null,
  });
}

/**
 * Sends one message as the connected Google account. Throws EmailTransportHttpError for HTTP
 * failures and an AbortError for timeouts; the gateway classifies both.
 */
export async function sendViaGmail(
  credentials: GmailCredentials,
  message: SmtpMessage,
  options: SendViaGmailOptions = {},
): Promise<SendViaGmailResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const messageId =
    headerValue(message.headers, "Message-ID") ?? `<${randomUUID()}@${domainOf(credentials.accountEmail)}>`;
  const raw = await buildGmailRawMessage(message, messageId);
  const body = JSON.stringify({ raw: raw.toString("base64url") });

  const timeoutMs =
    options.timeoutMs ?? (message.attachments.length > 0 ? GMAIL_ATTACHMENT_TIMEOUT_MS : GMAIL_DEFAULT_TIMEOUT_MS);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${GMAIL_API_BASE}/users/me/messages/send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        "Content-Type": "application/json",
      },
      body,
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      throw gmailHttpError(response.status, text, response.headers, credentials.accessToken);
    }
    const parsed = parseJsonObject(text);
    return {
      providerMessageId: typeof parsed.id === "string" ? parsed.id : "",
      rfcMessageId: messageId,
    };
  } finally {
    clearTimeout(timer);
  }
}
