import "server-only";

import { resolveAppUrl } from "@/lib/app-url";
import {
  EMAIL_COLORS,
  escapeHtml,
  renderMutedNote,
  renderParagraph,
  renderPrimaryPillButton,
  renderSpacer,
} from "@/lib/email/emailHtml";
import { wrapEmailHtml, plainFooterLines, type EmailContent } from "@/lib/email/layout";
import { sendSystemMail, type SendMailResult } from "@/lib/email/company-mail";
import { resolvePlatformEmailCopy, type PlatformEmailCopyOverride } from "@/lib/templates/service";
import { sendWelcomeWhatsApp } from "@/lib/whatsapp/client";

/** Pure builder shared by the real sender and the superadmin template preview. */
export function buildOnboardingWelcomeEmailContent(input: {
  name: string;
  companyName: string;
  pendingApproval?: boolean;
  signInUrl: string;
  override?: PlatformEmailCopyOverride;
}): EmailContent {
  const greeting = input.name.trim() || "there";

  const subject =
    input.override?.subject?.trim() ||
    (input.pendingApproval
      ? `Welcome to Amekit Sales and Collect — ${input.companyName}`
      : `You're all set on Amekit Sales and Collect`);
  const headline = input.override?.headline?.trim() || "Congratulations";

  const approvalNote = input.pendingApproval
    ? `${renderSpacer(20)}
      <div class="erp-field" style="background-color:${EMAIL_COLORS.field};border-radius:16px;padding:14px 16px;">
        ${renderMutedNote("Your company workspace is ready. A Amekit Sales and Collect administrator will activate your account shortly. We will email you when you can sign in.")}
      </div>`
    : `${renderSpacer(20)}
      ${renderPrimaryPillButton({ href: input.signInUrl, label: "Sign in to Amekit Sales and Collect" })}`;

  const textBody = input.pendingApproval
    ? `Hi ${greeting},\n\nCongratulations — ${input.companyName} is registered on Amekit Sales and Collect. Your account is pending platform approval; we'll notify you when you can sign in.\n`
    : `Hi ${greeting},\n\nCongratulations on onboarding ${input.companyName} to Amekit Sales and Collect. You can sign in anytime at ${input.signInUrl}\n`;

  const html = wrapEmailHtml({
    variant: "standard",
    eyebrow: "Welcome",
    headline,
    preheader: `Welcome, ${greeting}`,
    bodyHtml: `
      ${renderParagraph(`Hi ${escapeHtml(greeting)},`)}
      ${renderSpacer(12)}
      ${renderParagraph(`<strong class="erp-ink" style="color:${EMAIL_COLORS.ink};">${escapeHtml(input.companyName)}</strong> is set up for FBR-compliant digital invoicing: sale invoices, customer records, and fiscalization when you are ready.`)}
      ${approvalNote}`,
  });

  return { subject, text: textBody + plainFooterLines(), html };
}

export async function sendOnboardingWelcomeEmail(input: {
  to: string;
  name: string;
  companyName: string;
  pendingApproval?: boolean;
  phone?: string | null;
  /** Company that was just created. Omit for the platform template test. */
  tenantId?: string;
}): Promise<SendMailResult> {
  const signInUrl = `${resolveAppUrl()}/login`;
  const templateId = input.pendingApproval ? "email_welcome_pending" : "email_welcome";
  const override = await resolvePlatformEmailCopy(templateId, {
    name: input.name.trim() || "there",
    company_name: input.companyName,
    sign_in_url: signInUrl,
  });
  const { subject, text, html } = buildOnboardingWelcomeEmailContent({
    name: input.name,
    companyName: input.companyName,
    pendingApproval: input.pendingApproval,
    signInUrl,
    override,
  });

  const emailResult = await sendSystemMail({
    tenantId: input.tenantId,
    purpose: "onboarding_welcome",
    to: input.to,
    subject,
    text,
    html,
  });

  // WhatsApp is a best-effort copy. Its outcome is logged only and never changes the email result.
  try {
    const notice = await sendWelcomeWhatsApp({
      phone: input.phone,
      name: input.name,
      companyName: input.companyName,
      pendingApproval: input.pendingApproval,
      tenantId: input.tenantId,
    });
    console.log(
      JSON.stringify({ event: "onboarding_welcome_whatsapp", status: notice.status }),
    );
  } catch {
    console.warn(JSON.stringify({ event: "onboarding_welcome_whatsapp", status: "failed" }));
  }

  return emailResult;
}
