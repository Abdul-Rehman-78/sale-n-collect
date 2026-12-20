import "server-only";

import { renderMutedNote, renderOtpDigits, renderParagraph, renderSpacer } from "@/lib/email/emailHtml";
import { plainFooterLines, wrapEmailHtml, type EmailContent } from "@/lib/email/layout";
import { sendSystemMail, type SendMailResult } from "@/lib/email/company-mail";

const EXPIRES_MINUTES = 15;

export function buildLoginOtpEmailContent(code: string): EmailContent {
  const subject = "Your Amekit Sales and Collect sign-in code";
  const text =
    `Your sign-in code is: ${code}\n\n` +
    `This code expires in ${EXPIRES_MINUTES} minutes. If you did not try to sign in, you can ignore this email.` +
    plainFooterLines();

  const html = wrapEmailHtml({
    variant: "simple",
    eyebrow: "Sign in",
    headline: "Your sign-in code",
    preheader: `Sign-in code ${code}`,
    bodyHtml: `
      ${renderParagraph("Use this code to sign in to Amekit Sales and Collect:")}
      ${renderSpacer(16)}
      ${renderOtpDigits(code)}
      ${renderSpacer(16)}
      ${renderMutedNote(`Expires in ${EXPIRES_MINUTES} minutes. If you did not try to sign in, you can ignore this email.`)}`,
  });

  return { subject, text, html };
}

export async function sendLoginOtpEmail(email: string, code: string): Promise<SendMailResult> {
  const { subject, text, html } = buildLoginOtpEmailContent(code);
  const result = await sendSystemMail({ purpose: "login_otp", to: email, subject, text, html });
  if (!result.sent && process.env.NODE_ENV === "development") {
    console.info(`[login-otp] ${email}: ${code}`);
  }
  return result;
}
