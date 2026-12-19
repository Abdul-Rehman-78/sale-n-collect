/**
 * Network probes for SMTP and IMAP. Each probe has a default implementation
 * (nodemailer, imapflow) that the deps object can replace in tests.
 */

import nodemailer from "nodemailer";
import type { EmailFailureCode } from "@/lib/email-center/contracts";
import { redactSecrets } from "@/lib/email-center/engine/errors";
import {
  createImapFlowClient,
  mapImapSyncError,
  type ImapClientConfig,
} from "@/lib/email-center/mailbox/imap-sync";
import type { SmtpCredentials } from "@/lib/email-center/transports/smtp";

export const PROBE_TIMEOUT_MS = 12_000;

/** SMTP verify: opens a connection, runs the TLS and AUTH handshake, then closes. Sends nothing. */
export async function defaultSmtpVerify(credentials: SmtpCredentials): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: credentials.host,
    port: credentials.port,
    secure: credentials.secure === true || credentials.port === 465,
    auth: { user: credentials.username, pass: credentials.password },
    connectionTimeout: PROBE_TIMEOUT_MS,
    greetingTimeout: PROBE_TIMEOUT_MS,
    socketTimeout: PROBE_TIMEOUT_MS,
  });
  try {
    await transporter.verify();
  } finally {
    transporter.close();
  }
}

/** IMAP connect and logout only. No mailbox is selected and nothing is synced. */
export async function defaultImapCheck(config: ImapClientConfig): Promise<void> {
  const client = createImapFlowClient(config);
  try {
    await client.connect();
  } finally {
    await client.logout().catch(() => undefined);
  }
}

/** SMTP auth rejections map to SMTP_AUTH_FAILED (blocks the route). Everything else is transport. */
export function classifySmtpError(err: unknown): EmailFailureCode {
  const record = (err ?? {}) as { code?: unknown; responseCode?: unknown };
  if (record.code === "EAUTH") return "SMTP_AUTH_FAILED";
  if (record.responseCode === 535 || record.responseCode === 534) return "SMTP_AUTH_FAILED";
  return "EMAIL_TRANSPORT_FAILED";
}

/** IMAP auth failures follow the sync engine's mapping (AUTH_EXPIRED for OAuth). */
export function classifyImapError(err: unknown, oauth: boolean): EmailFailureCode {
  return mapImapSyncError(err, oauth);
}

/** Provider text for the stage detail. Secrets are stripped and the text is capped. */
export function safeProbeDetail(err: unknown, secrets: readonly string[] = []): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "Connection check failed";
  return redactSecrets(raw, secrets).slice(0, 240);
}
