import "server-only";

import type {
  EmailAttachment,
  EmailFailureCode,
  SendEmailResult,
} from "@/lib/email-center/contracts";
import { sendCompanyEmail } from "@/lib/email-center/send";

/** Attachment as the ERP builds it (PDF bytes). Converted to base64 for the gateway. */
export type SendMailAttachment = {
  filename: string;
  content: Buffer;
  /** Inline CID id when the HTML references cid:<id>. */
  contentId?: string;
  contentType?: string;
};

/** Legacy-shaped outcome for system callers that only need delivered or not. */
export type SendMailResult =
  | { sent: true }
  | { sent: false; warning: string; code?: EmailFailureCode };

export function toEmailAttachments(list: readonly SendMailAttachment[] | undefined): EmailAttachment[] {
  return (list ?? []).map((attachment) => ({
    filename: attachment.filename,
    contentBase64: attachment.content.toString("base64"),
    ...(attachment.contentType ? { contentType: attachment.contentType } : {}),
    ...(attachment.contentId ? { contentId: attachment.contentId } : {}),
  }));
}

/** Maps a gateway outcome to the legacy result shape. The warning is user-facing copy. */
export function toMailResult(result: SendEmailResult): SendMailResult {
  if (result.ok) return { sent: true };
  return { sent: false, warning: result.message, code: result.code };
}

export type SystemMailInput = {
  /** Company that owns the mail, when one exists. Omit for sign-up, login and password flows. */
  tenantId?: string;
  /** Short purpose label for the ledger, e.g. "otp", "invitation". */
  purpose: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Inline images or files, for system mails that need them (template test sends). */
  attachments?: SendMailAttachment[];
};

/**
 * System lane (never quota-governed). A company route is tried first, then the platform
 * route. Used for OTPs, password notices, onboarding, invitations and superadmin alerts.
 */
export async function sendSystemMail(input: SystemMailInput): Promise<SendMailResult> {
  const result = await sendCompanyEmail({
    tenantId: input.tenantId,
    lane: "system",
    purpose: input.purpose,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
    ...(input.attachments?.length ? { attachments: toEmailAttachments(input.attachments) } : {}),
    headers: { "X-Auto-Response-Suppress": "All" },
  });
  return toMailResult(result);
}
