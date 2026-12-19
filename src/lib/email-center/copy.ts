/**
 * User-facing copy for email failure codes. Plain English, no provider text.
 * Wording adapted from the salesflow FAILURE_CODE_MESSAGES map.
 */

import type { EmailFailureCode } from "./contracts";

export const EMAIL_FAILURE_MESSAGES: Record<EmailFailureCode, string> = {
  AUTH_EXPIRED: "Sign-in expired. Reconnect to continue.",
  AUTH_REJECTED: "Sign-in was rejected. Check the email connection and try again.",
  SCOPE_MISSING: "Required mailbox access is missing. Reconnect and grant access.",
  FROM_DOMAIN_UNVERIFIED: "This From address is not authorized for the active send method.",
  FROM_DOMAIN_PERMISSION_DENIED:
    "The email provider does not allow sending from this address. Use a verified domain.",
  DELIVERY_CONFIRMATION_PENDING: "Enter the six-digit code from the test email to confirm delivery.",
  DELIVERY_CONFIRMATION_REJECTED: "Invalid or expired code. Try again or resend.",
  SMTP_AUTH_FAILED: "SMTP sign-in failed. Check host, username, and password.",
  IMAP_AUTH_FAILED: "IMAP sign-in failed. Check host, username, and password.",
  ROUTE_PENDING: "Inbound address is waiting for approval.",
  ROUTE_CONFLICT: "That inbound address is already reserved.",
  WEBHOOK_SECRET_INVALID: "Webhook signing secret is invalid. Replace it and verify again.",
  WEBHOOK_NOT_OBSERVED: "No webhook event was received. Check the inbound route and secret.",
  RECEIVING_CREDENTIAL_MISSING: "Receiving credentials are required before verification.",
  PLATFORM_UNAVAILABLE:
    "Platform outbound email is not ready. Ask the platform administrator to check Email settings.",
  CONNECTION_NOT_READY: "This email connection is not ready yet. Finish setup and verify it.",
  EMAIL_ROUTE_NOT_READY:
    "Email sending is not set up for this company yet. Connect and verify a sending method in Settings.",
  EMAIL_ROUTE_OVERRIDE_REJECTED:
    "This send route cannot be used for this email. Choose a ready sending method of this company.",
  EMAIL_SUPPRESSED:
    "One of the recipients has opted out or previously bounced, so the email was not sent.",
  EMAIL_QUOTA_BLOCKED: "The daily email limit for this company has been reached. Try again later.",
  EMAIL_CONFIGURATION_REQUIRED:
    "Email is not configured. Ask an administrator to set up email sending.",
  EMAIL_SEND_OUTCOME_UNKNOWN:
    "We could not confirm whether this email was delivered. Check the email log before sending again.",
  EMAIL_PROVIDER_RATE_LIMITED:
    "The email provider is busy or the sending limit was reached. Try again shortly.",
  EMAIL_INVALID_RECIPIENT:
    "The email provider rejected a recipient address. Check the To, CC and BCC addresses.",
  EMAIL_TRANSPORT_FAILED: "The email could not be sent right now. Try again in a few minutes.",
};

/** Message for any code, with a generic fallback for unknown values. */
export function emailFailureMessage(code: string): string {
  if (code in EMAIL_FAILURE_MESSAGES) {
    return EMAIL_FAILURE_MESSAGES[code as EmailFailureCode];
  }
  return "Something went wrong. Try again.";
}
