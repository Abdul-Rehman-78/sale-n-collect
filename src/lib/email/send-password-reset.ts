import "server-only";

import { resolveAppUrl } from "@/lib/app-url";
import { JADEEDX_EMAIL_BRAND } from "@/lib/email/brand";
import {
  EMAIL_COLORS,
  renderMutedNote,
  renderOtpDigits,
  renderParagraph,
  renderPrimaryPillButton,
  renderSpacer,
} from "@/lib/email/emailHtml";
import { wrapEmailHtml, plainFooterLines, type EmailContent } from "@/lib/email/layout";
import { sendSystemMail, type SendMailResult } from "@/lib/email/company-mail";
import { db } from "@/lib/db";
import { resolvePlatformEmailCopy, type PlatformEmailCopyOverride } from "@/lib/templates/service";
import { runUnscoped } from "@/lib/tenant-scope";
import {
  sendPasswordChangedWhatsApp,
  sendPasswordResetOtpWhatsApp,
  type WhatsAppNotice,
} from "@/lib/whatsapp/client";

/** Server-only log line. Never includes the token, phone, or email. */
function logWhatsAppNotice(kind: "password_reset" | "password_changed", notice: WhatsAppNotice) {
  const detail =
    notice.status === "skipped"
      ? { reason: notice.reason }
      : notice.status === "failed"
        ? { warning: notice.warning }
        : { wamid: notice.wamid };
  console.log(JSON.stringify({ event: "whatsapp_notice", kind, status: notice.status, ...detail }));
}

/** Runs a WhatsApp send on the side. Never throws and never affects the email result. */
function sendWhatsAppSideChannel(
  kind: "password_reset" | "password_changed",
  send: () => Promise<WhatsAppNotice>,
): Promise<void> {
  return send()
    .then((notice) => logWhatsAppNotice(kind, notice))
    .catch(() => logWhatsAppNotice(kind, { status: "failed", warning: "WhatsApp message could not be sent." }));
}

/** Pure builder shared by the real sender and the superadmin template preview. */
export function buildPasswordResetOtpEmailContent(input: {
  code: string;
  expiresInMinutes: number;
  override?: PlatformEmailCopyOverride;
}): EmailContent {
  const subject = input.override?.subject?.trim() || "Your Amekit Sales and Collect password reset code";
  const headline = input.override?.headline?.trim() || "Your reset code";
  const text =
    `We received a request to reset your Amekit Sales and Collect password.\n\n` +
    `Your reset code is: ${input.code}\n\n` +
    `This code expires in ${input.expiresInMinutes} minutes. If you did not request a reset, you can ignore this email.` +
    plainFooterLines();

  const html = wrapEmailHtml({
    variant: "simple",
    eyebrow: "Password reset",
    headline,
    preheader: `Password reset code ${input.code}`,
    bodyHtml: `
      ${renderParagraph("Use this code to reset your Amekit Sales and Collect password:")}
      ${renderSpacer(16)}
      ${renderOtpDigits(input.code)}
      ${renderSpacer(16)}
      ${renderMutedNote(`Expires in ${input.expiresInMinutes} minutes. If you did not request a reset, you can ignore this email.`)}`,
  });

  return { subject, text, html };
}

/** Pure builder shared by the real sender and the superadmin template preview. */
export function buildPasswordChangedEmailContent(input: {
  changedByAdmin?: boolean;
  signInUrl: string;
  override?: PlatformEmailCopyOverride;
}): EmailContent {
  const intro = input.changedByAdmin
    ? "Your company administrator reset your Amekit Sales and Collect password."
    : "Your Amekit Sales and Collect password was changed successfully.";
  const subject = input.override?.subject?.trim() || "Your Amekit Sales and Collect password was updated";
  const headline = input.override?.headline?.trim() || "Password updated";

  const text =
    `${intro}\n\nSign in at ${input.signInUrl}\n\n` +
    `If you did not expect this change, contact your administrator or ${JADEEDX_EMAIL_BRAND.supportEmail} immediately.` +
    plainFooterLines();

  const html = wrapEmailHtml({
    variant: "standard",
    eyebrow: "Account security",
    headline,
    bodyHtml: `
      ${renderParagraph(intro)}
      ${renderSpacer(20)}
      ${renderPrimaryPillButton({ href: input.signInUrl, label: "Sign in" })}
      ${renderSpacer(16)}
      ${renderMutedNote(`If you did not expect this change, contact your company administrator or <a href="mailto:${JADEEDX_EMAIL_BRAND.supportEmail}" style="color:${EMAIL_COLORS.ink};">${JADEEDX_EMAIL_BRAND.supportEmail}</a>.`)}`,
  });

  return { subject, text, html };
}

export async function sendPasswordResetOtpEmail(input: {
  to: string;
  code: string;
  expiresInMinutes: number;
  phone?: string | null;
}): Promise<SendMailResult> {
  const override = await resolvePlatformEmailCopy("email_password_reset_otp", {
    code: input.code,
    expires_in_minutes: input.expiresInMinutes,
  });
  const { subject, text, html } = buildPasswordResetOtpEmailContent({ ...input, override });

  const [emailResult] = await Promise.all([
    sendSystemMail({ purpose: "password_reset_otp", to: input.to, subject, text, html }),
    sendWhatsAppSideChannel("password_reset", () => sendPasswordResetOtpWhatsApp(input.phone, input.code)),
  ]);

  return emailResult;
}

async function companyNameForTenant(tenantId?: string): Promise<string> {
  if (!tenantId) return "";
  try {
    const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId } }));
    return company?.name ?? "";
  } catch {
    return "";
  }
}

export async function sendPasswordChangedNotificationEmail(input: {
  to: string;
  changedByAdmin?: boolean;
  phone?: string | null;
  name?: string;
  tenantId?: string;
}): Promise<SendMailResult> {
  const signInUrl = `${resolveAppUrl()}/login`;
  const override = await resolvePlatformEmailCopy("email_password_changed", {
    sign_in_url: signInUrl,
  });
  const { subject, text, html } = buildPasswordChangedEmailContent({
    changedByAdmin: input.changedByAdmin,
    signInUrl,
    override,
  });

  const [emailResult] = await Promise.all([
    sendSystemMail({
      tenantId: input.tenantId,
      purpose: "password_changed",
      to: input.to,
      subject,
      text,
      html,
    }),
    sendWhatsAppSideChannel("password_changed", async () =>
      sendPasswordChangedWhatsApp({
        phone: input.phone,
        name: input.name ?? "",
        companyName: await companyNameForTenant(input.tenantId),
      }),
    ),
  ]);

  return emailResult;
}
