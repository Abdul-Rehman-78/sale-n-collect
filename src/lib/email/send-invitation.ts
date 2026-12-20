import "server-only";

import type { EmailFailureCode } from "@/lib/email-center/contracts";
import { resolveAppUrl } from "@/lib/app-url";
import {
  EMAIL_COLORS,
  escapeHtml,
  renderMutedNote,
  renderParagraph,
  renderSimpleActionButton,
  renderSpacer,
} from "@/lib/email/emailHtml";
import { wrapTransactionalEmailHtml, plainFooterLines, type EmailContent } from "@/lib/email/layout";
import { sendSystemMail, type SendMailResult } from "@/lib/email/company-mail";
import { resolvePlatformEmailCopy, type PlatformEmailCopyOverride } from "@/lib/templates/service";
import { sendInviteWhatsApp, type WhatsAppNotice } from "@/lib/whatsapp/client";

export type SendInvitationEmailInput = {
  to: string;
  companyName: string;
  acceptPath: string;
  expiresAt: string;
  phone?: string | null;
  role?: "admin" | "staff";
  /** Company that owns the invite. Omit for the platform template test. */
  tenantId?: string;
};

export type SendInvitationEmailResult = SendMailResult & { whatsapp: WhatsAppNotice };

/** No route is configured for this mail at all (replaces the old "not configured" text match). */
function isNotConfigured(code: EmailFailureCode | undefined): boolean {
  return code === "EMAIL_CONFIGURATION_REQUIRED" || code === "EMAIL_ROUTE_NOT_READY";
}

/** Last non-empty path segment, e.g. `/accept-invitation/abc` -> `abc`. */
function tokenFromAcceptPath(acceptPath: string): string {
  return acceptPath.split("/").filter(Boolean).pop() ?? "";
}

/** Pure builder shared by the real sender and the superadmin template preview. */
export function buildInvitationEmailContent(input: {
  companyName: string;
  acceptUrl: string;
  expiresAt: string;
  override?: PlatformEmailCopyOverride;
}): EmailContent {
  const expiresLabel = input.expiresAt.slice(0, 16).replace("T", " ");
  const subject =
    input.override?.subject?.trim() || `Amekit Sales and Collect: Set up your account for ${input.companyName}`;
  const headline =
    input.override?.headline?.trim() || `Account setup for ${input.companyName}`;
  const text =
    `${input.companyName} added you to Amekit Sales and Collect.\n\n` +
    `Use this link once to choose your name and password (expires ${expiresLabel}):\n${input.acceptUrl}\n\n` +
    `If you were not expecting this email, you can ignore it.` +
    plainFooterLines();

  const html = wrapTransactionalEmailHtml({
    title: subject,
    preheader: `Complete your Amekit Sales and Collect account for ${input.companyName}. Link expires ${expiresLabel}.`,
    headline,
    bodyHtml: `
      ${renderParagraph(
        `<strong class="erp-ink" style="color:${EMAIL_COLORS.ink};">${escapeHtml(input.companyName)}</strong> added you to Amekit Sales and Collect. Use the button below to set your password and sign in.`,
      )}
      ${renderSpacer(20)}
      ${renderSimpleActionButton({ href: input.acceptUrl, label: "Set up account" })}
      ${renderSpacer(16)}
      ${renderMutedNote(`This link is for you only and expires ${expiresLabel}.`)}`,
  });

  return { subject, text, html };
}

/**
 * Optional email + WhatsApp delivery for user invitations. Never throws — callers keep the
 * pending invite even when email or WhatsApp fails. A WhatsApp failure never changes the
 * email result.
 */
export async function sendInvitationEmail(
  input: SendInvitationEmailInput,
): Promise<SendInvitationEmailResult> {
  const acceptUrl = `${resolveAppUrl()}${input.acceptPath.startsWith("/") ? "" : "/"}${input.acceptPath}`;
  const override = await resolvePlatformEmailCopy("email_invitation", {
    company_name: input.companyName,
    accept_url: acceptUrl,
    expires_at: input.expiresAt,
    role: input.role ?? "staff",
  });
  const { subject, text, html } = buildInvitationEmailContent({
    companyName: input.companyName,
    acceptUrl,
    expiresAt: input.expiresAt,
    override,
  });

  const emailResult = await sendSystemMail({
    tenantId: input.tenantId,
    purpose: "invitation",
    to: input.to,
    subject,
    text,
    html,
  });
  const email: SendMailResult = emailResult.sent
    ? { sent: true }
    : {
        sent: false,
        warning: isNotConfigured(emailResult.code)
          ? "Email was not sent (email is not configured). Copy the invitation link instead."
          : `${emailResult.warning} Copy the invitation link instead.`,
      };

  let whatsapp: WhatsAppNotice;
  try {
    whatsapp = await sendInviteWhatsApp({
      phone: input.phone,
      companyName: input.companyName,
      role: input.role,
      token: tokenFromAcceptPath(input.acceptPath),
      tenantId: input.tenantId,
    });
  } catch {
    whatsapp = { status: "failed", warning: "WhatsApp message could not be sent." };
  }

  return { ...email, whatsapp };
}
