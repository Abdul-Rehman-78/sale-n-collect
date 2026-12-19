/**
 * Transport error classification. Pure: maps any thrown value to a user-safe
 * failure code, a retry decision and a redacted message for the ledger.
 *
 * Users never see the message; the gateway returns EMAIL_FAILURE_MESSAGES[code].
 */

import { FAILURE_CODES, type EmailFailureCode, type Transport } from "../contracts";

/** HTTP-level failure raised by the Resend transport (status 0 = no response, 408 = timeout). */
export class EmailTransportHttpError extends Error {
  readonly httpStatus: number;
  readonly providerType: string | null;
  readonly retryAfterMs: number | null;

  constructor(input: {
    httpStatus: number;
    message: string;
    providerType?: string | null;
    retryAfterMs?: number | null;
  }) {
    super(input.message);
    this.name = "EmailTransportHttpError";
    this.httpStatus = input.httpStatus;
    this.providerType = input.providerType ?? null;
    this.retryAfterMs = input.retryAfterMs ?? null;
  }
}

export type ClassifiedTransportError = {
  code: EmailFailureCode;
  retryable: boolean;
  retryAfterMs?: number;
  /** Redacted provider text. For logs and the ledger only. */
  message: string;
};

export type ClassifyTransportErrorOptions = {
  /** Exact secret values to strip from messages (API keys, passwords, tokens). */
  secrets?: string[];
};

const SECRET_PATTERNS: RegExp[] = [
  /\bre_[A-Za-z0-9_-]{10,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bya29\.[A-Za-z0-9._-]+/g,
];

/** Strip exact secrets and well-known token shapes from provider text. */
export function redactSecrets(message: string, secrets: readonly string[] = []): string {
  let redacted = message;
  for (const secret of secrets) {
    const trimmed = secret.trim();
    if (trimmed) redacted = redacted.split(trimmed).join("[REDACTED]");
  }
  for (const pattern of SECRET_PATTERNS) {
    redacted = redacted.replace(pattern, "[REDACTED]");
  }
  return redacted;
}

/** Codes where a later attempt may succeed without any change by the user. */
const RETRYABLE_CODES: ReadonlySet<EmailFailureCode> = new Set<EmailFailureCode>([
  "EMAIL_PROVIDER_RATE_LIMITED",
  "EMAIL_TRANSPORT_FAILED",
]);

export function isRetryableFailureCode(code: EmailFailureCode): boolean {
  return RETRYABLE_CODES.has(code);
}

const QUOTA_PROVIDER_TYPES = new Set(["daily_quota_exceeded", "monthly_quota_exceeded"]);

/**
 * When a Resend quota error clears: the next 00:00 UTC (Resend's daily quota resets then; a monthly
 * quota is simply checked again each day). Null for any error that is not a quota error.
 */
export function quotaResetAt(error: unknown, nowIso: string): string | null {
  if (!error || typeof error !== "object") return null;
  const record = error as Record<string, unknown>;
  const providerType = readString(record, ["providerType"]);
  if (record.httpStatus !== 429 || providerType === null || !QUOTA_PROVIDER_TYPES.has(providerType)) return null;
  const now = new Date(nowIso);
  if (Number.isNaN(now.getTime())) return null;
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}

/**
 * Codes where Resend refused this account itself (its key, or its sending domain) rather than one message.
 * The mail was not sent, so another account may take it without any duplicate risk.
 */
export const ACCOUNT_FAULT_CODES: ReadonlySet<EmailFailureCode> = new Set<EmailFailureCode>([
  "AUTH_REJECTED",
  "FROM_DOMAIN_UNVERIFIED",
  "FROM_DOMAIN_PERMISSION_DENIED",
]);

/** How long a refused account is skipped before it is asked again, so a fix is picked up soon. */
export const ACCOUNT_FAULT_SKIP_MINUTES = 30;

function readNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

function readString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === "string" && error.trim()) return error.trim();
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === "string" && message.trim()) return message.trim();
  }
  return "Email provider request failed";
}

/**
 * True when the request may have reached the provider before the failure
 * (timeouts). The gateway then reports EMAIL_SEND_OUTCOME_UNKNOWN and keeps the quota reservation.
 */
export function isAmbiguousTransportError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as Record<string, unknown>;
  if (record.httpStatus === 408) return true;
  if (record.name === "AbortError") return true;
  const code = readString(record, ["code"]);
  return code === "ETIMEDOUT" || code === "ESOCKETTIMEDOUT";
}

/**
 * Gmail REST API failures (the Gmail send path). Returns null for anything that is not
 * Gmail-specific, so the generic HTTP mapping applies. A 401 means the grant was refused
 * (reconnect); a 403 for missing scope means the grant lacks mail access.
 */
function classifyGmailApiError(
  record: Record<string, unknown>,
  message: string,
): Omit<ClassifiedTransportError, "message"> | null {
  const httpStatus = readNumber(record, ["httpStatus"]);
  const reason = readString(record, ["providerType"]) ?? "";

  if (httpStatus === 401) return { code: "AUTH_EXPIRED", retryable: false };

  if (httpStatus === 403) {
    if (/insufficient|scope/i.test(message) || reason === "insufficientPermissions") {
      return { code: "SCOPE_MISSING", retryable: false };
    }
    if (reason === "dailyLimitExceeded") {
      return { code: "EMAIL_PROVIDER_RATE_LIMITED", retryable: false };
    }
    if (reason === "rateLimitExceeded" || reason === "userRateLimitExceeded") {
      return { code: "EMAIL_PROVIDER_RATE_LIMITED", retryable: true };
    }
    return null;
  }

  if (httpStatus === 400 && /invalid.*(to|recipient|address|header)/i.test(message)) {
    return { code: "EMAIL_INVALID_RECIPIENT", retryable: false };
  }

  return null;
}

/** Maps any transport failure to one EmailFailureCode. Never throws. */
export function classifyTransportError(
  error: unknown,
  transport: Transport,
  options: ClassifyTransportErrorOptions = {},
): ClassifiedTransportError {
  const secrets = options.secrets ?? [];
  const message = redactSecrets(messageOf(error), secrets);
  const record: Record<string, unknown> =
    error && typeof error === "object" ? (error as Record<string, unknown>) : {};

  if (transport === "gmail") {
    const gmail = classifyGmailApiError(record, message);
    if (gmail) return { ...gmail, message };
  }

  if (transport === "smtp") {
    const smtp = classifySmtpError(record);
    if (smtp) return { ...smtp, message };
  }

  const httpStatus = readNumber(record, ["httpStatus"]);
  const retryAfterMs = readNumber(record, ["retryAfterMs"]);
  const providerType = readString(record, ["providerType"]);

  if (httpStatus === 429) {
    const quota = providerType !== null && QUOTA_PROVIDER_TYPES.has(providerType);
    return {
      code: "EMAIL_PROVIDER_RATE_LIMITED",
      // A quota is exhausted for the day or month; retrying inside the same window will not help.
      retryable: !quota,
      ...(retryAfterMs != null && !quota ? { retryAfterMs } : {}),
      message,
    };
  }

  if (httpStatus === 401 || httpStatus === 403) {
    // Resend answers 403 when the From domain is not verified on the account. The key itself is fine.
    if (/domain[^.]*not verified|not verified[^.]*domain/i.test(message)) {
      return { code: "FROM_DOMAIN_UNVERIFIED", retryable: false, message };
    }
    return { code: "AUTH_REJECTED", retryable: false, message };
  }

  if (httpStatus === 422) {
    return { code: "EMAIL_INVALID_RECIPIENT", retryable: false, message };
  }

  if (httpStatus === 408 || httpStatus === 0 || (httpStatus !== null && httpStatus >= 500)) {
    return { code: "EMAIL_TRANSPORT_FAILED", retryable: true, message };
  }

  if (httpStatus !== null && httpStatus >= 400) {
    return { code: "EMAIL_TRANSPORT_FAILED", retryable: false, message };
  }

  // No HTTP status and not an SMTP error: network-level failure.
  return { code: "EMAIL_TRANSPORT_FAILED", retryable: true, message };
}

/** SMTP and nodemailer errors. Returns null when the error is not SMTP-shaped. */
function classifySmtpError(
  record: Record<string, unknown>,
): Omit<ClassifiedTransportError, "message"> | null {
  const code = readString(record, ["code"]);
  const responseCode = readNumber(record, ["responseCode"]);

  if (code === "EAUTH" || responseCode === 535 || responseCode === 534 || responseCode === 530) {
    return { code: "SMTP_AUTH_FAILED", retryable: false };
  }
  if (code === "EENVELOPE" || responseCode === 550 || responseCode === 551 || responseCode === 553) {
    return { code: "EMAIL_INVALID_RECIPIENT", retryable: false };
  }
  if (responseCode !== null) {
    if (responseCode >= 400 && responseCode < 500) {
      return { code: "EMAIL_TRANSPORT_FAILED", retryable: true };
    }
    if (responseCode >= 500) {
      return { code: "EMAIL_TRANSPORT_FAILED", retryable: false };
    }
  }
  if (code && ["ECONNECTION", "ESOCKET", "EDNS", "ETIMEDOUT", "ESOCKETTIMEDOUT"].includes(code)) {
    return { code: "EMAIL_TRANSPORT_FAILED", retryable: true };
  }
  return null;
}

/** Narrow a stored string to a known failure code, or null. */
export function asFailureCode(value: string): EmailFailureCode | null {
  return (FAILURE_CODES as readonly string[]).includes(value) ? (value as EmailFailureCode) : null;
}
