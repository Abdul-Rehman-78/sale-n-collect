/**
 * Plain-English copy for verification and connection outcomes.
 *
 * Failure codes that already exist in the shared copy map delegate to
 * EMAIL_FAILURE_MESSAGES (copy.ts is read-only here). Only codes that exist
 * solely for verification flow are defined in this file.
 */

import type { EmailFailureCode } from "@/lib/email-center/contracts";
import { EMAIL_FAILURE_MESSAGES } from "@/lib/email-center/copy";

/** Outcome codes that never persist as a failure code on a connection row. */
export const VERIFICATION_ONLY_CODES = [
  "VERIFY_STATE_CONFLICT",
  "VERIFY_EXPIRED",
  "VERIFY_NOT_CONFIGURED",
  "VERIFY_INVALID_STATE",
  "VERIFY_UNKNOWN_CONNECTION",
  "VERIFY_NO_ACTIVE_RUN",
  "DELIVERY_INBOX_INVALID",
  "DELIVERY_INBOX_PUBLIC_DOMAIN",
  "DELIVERY_COOLDOWN",
  "DELIVERY_NO_ACTIVE_RUN",
  "DELIVERY_CODE_ATTEMPTS_EXCEEDED",
  "DELIVERY_CODE_MISSING",
  "ROUTE_NOT_SENDABLE",
  "ROUTE_NOT_READY",
  "ROUTE_NOT_VERIFIED",
  "ROUTE_MISMATCH",
  "VALIDATION_FAILED",
  "NOT_PERMITTED",
] as const;

export type VerificationOnlyCode = (typeof VERIFICATION_ONLY_CODES)[number];

/** Anything a verification or connection service may report to the UI. */
export type VerificationMessageCode = EmailFailureCode | VerificationOnlyCode;

const VERIFICATION_ONLY_MESSAGES: Record<VerificationOnlyCode, string> = {
  VERIFY_STATE_CONFLICT: "A verification is already running for this connection. Wait for it to finish or start again after it expires.",
  VERIFY_EXPIRED: "Verification timed out before every check passed. Start verification again.",
  VERIFY_NOT_CONFIGURED: "Save the connection details before verifying.",
  VERIFY_INVALID_STATE: "This connection cannot be verified right now. Save its details again and retry.",
  VERIFY_UNKNOWN_CONNECTION: "This email connection does not exist.",
  VERIFY_NO_ACTIVE_RUN: "Start verification before requesting a delivery code.",
  DELIVERY_INBOX_INVALID: "Enter a valid email address to receive the verification code.",
  DELIVERY_INBOX_PUBLIC_DOMAIN:
    "Use an address on your own company domain. Public email providers cannot confirm delivery for a company sender.",
  DELIVERY_COOLDOWN: "Wait 30 seconds before requesting another code.",
  DELIVERY_CODE_ATTEMPTS_EXCEEDED: "Too many wrong codes. Send a new code to keep verifying.",
  DELIVERY_CODE_MISSING: "Send a verification code first, then enter it here.",
  DELIVERY_NO_ACTIVE_RUN: "Start verification before requesting a delivery code.",
  ROUTE_NOT_SENDABLE: "Only sending connections can be made the active send route.",
  ROUTE_NOT_READY: "This connection is not ready yet. Finish setup and verify it first.",
  ROUTE_NOT_VERIFIED: "This connection has not passed verification yet.",
  ROUTE_MISMATCH: "This connection is not the active send route. Activate it first to send a test.",
  VALIDATION_FAILED: "Check the highlighted details and try again.",
  NOT_PERMITTED: "You do not have permission to change this email connection.",
};

/** Plain-English message for any verification outcome code. Never raw provider text. */
export function verificationMessage(code: VerificationMessageCode): string {
  if (code in VERIFICATION_ONLY_MESSAGES) {
    return VERIFICATION_ONLY_MESSAGES[code as VerificationOnlyCode];
  }
  return EMAIL_FAILURE_MESSAGES[code as EmailFailureCode] ?? "Something went wrong. Try again.";
}
