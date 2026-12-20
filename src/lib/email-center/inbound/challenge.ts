/**
 * Challenge detection for inbound mail. Pure.
 *
 * Challenge messages are sent by the platform to verify a connection. They are
 * consumed by the processor: never imported as mail, never create records.
 *
 * Ported from Amekit Sales and Collect lib/org-email-diagnostic-challenge-shared.ts.
 */

export const MAILBOX_SYNC_CHALLENGE_SUBJECT = "[Amekit Sales and Collect] Mailbox sync check";
export const DIAGNOSTIC_CHALLENGE_SUBJECT_PREFIX = "[Amekit Sales and Collect Email Diagnostic]";
export const DIAGNOSTIC_CHALLENGE_HEADER = "x-jadeedx-email-diagnostic";
export const DELIVERY_CODE_SUBJECT_PREFIX = "[Amekit Sales and Collect] Your verification code:";

export const CHALLENGE_KINDS = [
  "mailbox_sync_check",
  "resend_receiving",
  "delivery_code",
] as const;
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number];

export type ChallengeDetection = {
  kind: ChallengeKind | null;
  /** Diagnostic token (resend_receiving) or 6-digit code (delivery_code). */
  token?: string;
};

export type ChallengeInput = {
  subject?: string | null;
  headers?: Record<string, string | undefined> | null;
};

function headerValue(
  headers: Record<string, string | undefined> | null | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower && typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

/**
 * Classify a message as a challenge.
 * Order: diagnostic header, delivery code subject, mailbox check subject,
 * diagnostic subject. Returns kind null for ordinary mail.
 */
export function detectChallenge(input: ChallengeInput): ChallengeDetection {
  const headerToken = headerValue(input.headers, DIAGNOSTIC_CHALLENGE_HEADER);
  if (headerToken) {
    return { kind: "resend_receiving", token: headerToken };
  }

  const subject = (input.subject ?? "").trim();

  if (subject.startsWith(DELIVERY_CODE_SUBJECT_PREFIX)) {
    const code = subject.slice(DELIVERY_CODE_SUBJECT_PREFIX.length).trim();
    return code ? { kind: "delivery_code", token: code } : { kind: "delivery_code" };
  }

  if (subject === MAILBOX_SYNC_CHALLENGE_SUBJECT || subject.startsWith(MAILBOX_SYNC_CHALLENGE_SUBJECT)) {
    return { kind: "mailbox_sync_check" };
  }

  if (subject.startsWith(DIAGNOSTIC_CHALLENGE_SUBJECT_PREFIX)) {
    const token = subject.slice(DIAGNOSTIC_CHALLENGE_SUBJECT_PREFIX.length).trim();
    return token ? { kind: "resend_receiving", token } : { kind: "resend_receiving" };
  }

  return { kind: null };
}
