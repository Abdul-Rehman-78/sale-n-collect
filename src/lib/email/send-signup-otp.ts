import "server-only";

import { renderMutedNote, renderOtpDigits, renderParagraph, renderSpacer } from "@/lib/email/emailHtml";
import { wrapEmailHtml, plainFooterLines, type EmailContent } from "@/lib/email/layout";
import { sendSystemMail } from "@/lib/email/company-mail";
import { resolvePlatformEmailCopy, type PlatformEmailCopyOverride } from "@/lib/templates/service";
import { sendSignupOtpWhatsApp } from "@/lib/whatsapp/client";

/** Pure builder shared by the real sender and the superadmin template preview. */
export function buildSignupOtpEmailContent(
  code: string,
  override?: PlatformEmailCopyOverride,
): EmailContent {
  const subject = override?.subject?.trim() || "Your Amekit Sales and Collect verification code";
  const headline = override?.headline?.trim() || "Your verification code";
  const text =
    `Your verification code is: ${code}\n\n` +
    `This code expires in 10 minutes. If you did not request this, you can ignore this email.` +
    plainFooterLines();

  const html = wrapEmailHtml({
    variant: "simple",
    eyebrow: "Verify email",
    headline,
    preheader: `Verification code ${code}`,
    bodyHtml: `
      ${renderParagraph("Use this code to verify your email and finish creating your Amekit Sales and Collect account:")}
      ${renderSpacer(16)}
      ${renderOtpDigits(code)}
      ${renderSpacer(16)}
      ${renderMutedNote("Expires in 10 minutes. If you did not request this, you can ignore this email.")}`,
  });

  return { subject, text, html };
}

/**
 * Sends the signup verification code by email, and by WhatsApp when a phone is given.
 * Email behavior is unchanged: throws in production on failure and returns devMode in development.
 * WhatsApp is best-effort and never changes the email outcome.
 */
export async function sendSignupOtpEmail(email: string, code: string, phone?: string | null) {
  const override = await resolvePlatformEmailCopy("email_signup_otp", { code });
  const { subject, text, html } = buildSignupOtpEmailContent(code, override);

  const [result, whatsapp] = await Promise.all([
    sendSystemMail({ purpose: "signup_otp", to: email, subject, text, html }),
    sendSignupOtpWhatsApp(phone ?? null, code),
  ]);

  console.info(
    JSON.stringify({
      event: "signup_otp_whatsapp",
      status: whatsapp.status,
      ...(whatsapp.status === "skipped" ? { reason: whatsapp.reason } : {}),
    }),
  );

  if (!result.sent && process.env.NODE_ENV === "development") {
    // Do not print the code when a WhatsApp attempt failed (avoid leaking it to logs).
    if (whatsapp.status !== "failed") {
      console.info(`[signup-otp] ${email}: ${code}`);
    }
    return { delivered: false, devMode: true, warning: result.warning };
  }
  if (!result.sent) {
    throw new Error(result.warning || "Unable to send verification email.");
  }

  return { delivered: true, devMode: false };
}
