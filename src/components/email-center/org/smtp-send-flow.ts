/**
 * Pure decisions for the SMTP send setup (custom SMTP and the Outlook tab). Kept out of
 * the components so the failure copy can be tested without rendering.
 */

/** Copy key for an SMTP verification failure code, or null when the generic route copy applies. */
export function smtpFailureCopyKey(code: string | undefined): string | null {
  switch (code) {
    case "SMTP_AUTH_FAILED":
      return "emailOrg.smtp.error.authFailed";
    case "EMAIL_TRANSPORT_FAILED":
      return "emailOrg.smtp.error.connect";
    default:
      return null;
  }
}
import { isSmtpInstanceKey } from "@/lib/email-center/diagnostics/stages";

/** True for the routes that use the SMTP form: custom SMTP, and a legacy Outlook row. */
export function usesSmtpForm(routeKey: string): boolean {
  return routeKey === "smtp_send" || routeKey === "outlook_send" || isSmtpInstanceKey(routeKey);
}
