/**
 * Resend transport over fetch (no SDK).
 *
 * - Timeout: 4s for plain mail, 60s when attachments are present.
 * - Rate limit (429, not quota): up to 3 retries on the same key, honouring
 *   retry-after with jitter. Quota 429s are not retried.
 * - Key rotation: only on 401, 403 and 5xx, and only when another key exists.
 *   Never on 429.
 * - Network errors and timeouts are thrown without rotation.
 */

import { createHash } from "node:crypto";
import type { EmailAttachment } from "../contracts";
import { EmailTransportHttpError, redactSecrets } from "../engine/errors";

export const RESEND_API_BASE = "https://api.resend.com";
export const RESEND_DEFAULT_TIMEOUT_MS = 4_000;
export const RESEND_ATTACHMENT_TIMEOUT_MS = 60_000;
export const RESEND_RATE_LIMIT_RETRIES = 3;
const RESEND_BASE_BACKOFF_MS = 500;

export type ResendSendInput = {
  apiKeys: string[];
  from: string;
  replyTo: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html: string;
  text?: string;
  attachments: EmailAttachment[];
  headers: Record<string, string>;
  idempotencyKey: string;
};

/** Rate-limit and quota headers from one Resend response. Null when absent. */
export type ResendTelemetry = {
  status: number;
  keyIndex: number;
  keyFingerprint: string;
  dailyQuota: number | null;
  monthlyQuota: number | null;
  rateLimitLimit: number | null;
  rateLimitRemaining: number | null;
  rateLimitResetSeconds: number | null;
  retryAfterSeconds: number | null;
};

export type SendViaResendOptions = {
  fetchImpl?: typeof fetch;
  onTelemetry?: (telemetry: ResendTelemetry) => void;
  sleepImpl?: (ms: number) => Promise<void>;
  /** Returns a value in [0, 1). Injected for deterministic tests. */
  randomImpl?: () => number;
};

export type SendViaResendResult = {
  providerMessageId: string;
  rfcMessageId?: string;
};

export function fingerprintResendKey(apiKey: string): string {
  return createHash("sha256").update(apiKey.trim()).digest("hex").slice(0, 16);
}

function parseIntHeader(headers: Headers, name: string): number | null {
  const raw = headers.get(name)?.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  return Number.parseInt(raw, 10);
}

function readRetryAfterSeconds(headers: Headers): number | null {
  return parseIntHeader(headers, "retry-after") ?? parseIntHeader(headers, "ratelimit-reset");
}

function parseBody(text: string): Record<string, unknown> {
  if (!text.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Normalize a Message-ID into bracketed RFC form. */
export function normalizeRfcMessageId(raw: string | null | undefined): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  return trimmed.startsWith("<") && trimmed.endsWith(">") ? trimmed : `<${trimmed}>`;
}

function isQuotaType(providerType: string | null): boolean {
  return providerType === "daily_quota_exceeded" || providerType === "monthly_quota_exceeded";
}

function backoffMs(attempt: number, retryAfterSeconds: number | null, random: () => number): number {
  const jitter = Math.floor(random() * 250);
  if (retryAfterSeconds != null && retryAfterSeconds > 0) {
    return retryAfterSeconds * 1000 + jitter;
  }
  return RESEND_BASE_BACKOFF_MS * 2 ** Math.max(0, attempt - 1) + jitter;
}

type RequestOptions = {
  method: "GET" | "POST";
  path: string;
  apiKeys: string[];
  body?: unknown;
  idempotencyKey?: string;
  timeoutMs: number;
  maxRateLimitRetries: number;
};

type RequestResult = {
  data: Record<string, unknown>;
  keyIndex: number;
};

async function requestWithRotation(
  options: RequestOptions,
  deps: Required<Pick<SendViaResendOptions, "fetchImpl" | "sleepImpl" | "randomImpl">> &
    Pick<SendViaResendOptions, "onTelemetry">,
): Promise<RequestResult> {
  const keys = options.apiKeys;
  const bodyJson = options.body === undefined ? undefined : JSON.stringify(options.body);
  let lastError: EmailTransportHttpError | null = null;

  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const apiKey = keys[keyIndex]!;
    const fingerprint = fingerprintResendKey(apiKey);
    let rateLimitAttempt = 0;

    while (true) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs);
      let status: number;
      let headers: Headers;
      let text: string;

      try {
        const response = await deps.fetchImpl(`${RESEND_API_BASE}${options.path}`, {
          method: options.method,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            ...(bodyJson ? { "Content-Type": "application/json" } : {}),
            ...(options.idempotencyKey ? { "Idempotency-Key": options.idempotencyKey } : {}),
          },
          body: bodyJson,
          signal: controller.signal,
        });
        status = response.status;
        headers = response.headers;
        text = await response.text();
      } catch (error) {
        clearTimeout(timer);
        if (error instanceof Error && error.name === "AbortError") {
          throw new EmailTransportHttpError({
            httpStatus: 408,
            message: `Resend request timed out after ${options.timeoutMs}ms`,
          });
        }
        throw new EmailTransportHttpError({
          httpStatus: 0,
          message: redactSecrets(error instanceof Error ? error.message : String(error), keys),
        });
      }
      clearTimeout(timer);

      const parsed = parseBody(text);
      const retryAfterSeconds = readRetryAfterSeconds(headers);
      deps.onTelemetry?.({
        status,
        keyIndex,
        keyFingerprint: fingerprint,
        dailyQuota: parseIntHeader(headers, "x-resend-daily-quota"),
        monthlyQuota: parseIntHeader(headers, "x-resend-monthly-quota"),
        rateLimitLimit: parseIntHeader(headers, "ratelimit-limit"),
        rateLimitRemaining: parseIntHeader(headers, "ratelimit-remaining"),
        rateLimitResetSeconds: parseIntHeader(headers, "ratelimit-reset"),
        retryAfterSeconds,
      });

      if (status >= 200 && status < 300) {
        return { data: parsed, keyIndex };
      }

      const providerType = typeof parsed.name === "string" ? parsed.name : null;
      const rawMessage =
        typeof parsed.message === "string" ? parsed.message : `Resend API error (${status})`;
      const error = new EmailTransportHttpError({
        httpStatus: status,
        message: redactSecrets(rawMessage, keys),
        providerType,
        retryAfterMs: retryAfterSeconds != null ? retryAfterSeconds * 1000 : null,
      });

      if (status === 429) {
        if (!isQuotaType(providerType) && rateLimitAttempt < options.maxRateLimitRetries) {
          rateLimitAttempt += 1;
          await deps.sleepImpl(backoffMs(rateLimitAttempt, retryAfterSeconds, deps.randomImpl));
          continue;
        }
        // Quota, or retries exhausted. Never rotate on 429.
        throw error;
      }

      const rotatable = status === 401 || status === 403 || status >= 500;
      if (rotatable && keyIndex < keys.length - 1) {
        lastError = error;
        break;
      }
      throw error;
    }
  }

  throw (
    lastError ??
    new EmailTransportHttpError({ httpStatus: 401, message: "Resend API key missing" })
  );
}

/** Send one message through Resend. Throws EmailTransportHttpError on failure. */
export async function sendViaResend(
  input: ResendSendInput,
  options: SendViaResendOptions = {},
): Promise<SendViaResendResult> {
  const apiKeys = input.apiKeys.map((key) => key.trim()).filter(Boolean);
  if (apiKeys.length === 0) {
    throw new EmailTransportHttpError({ httpStatus: 401, message: "Resend API key missing" });
  }

  const deps = {
    fetchImpl: options.fetchImpl ?? fetch,
    sleepImpl:
      options.sleepImpl ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))),
    randomImpl: options.randomImpl ?? Math.random,
    onTelemetry: options.onTelemetry,
  };

  const body: Record<string, unknown> = {
    from: input.from,
    to: input.to,
    subject: input.subject,
    html: input.html,
  };
  if (input.replyTo) body.reply_to = input.replyTo;
  if (input.cc.length > 0) body.cc = input.cc;
  if (input.bcc.length > 0) body.bcc = input.bcc;
  if (input.text?.trim()) body.text = input.text.trim();
  if (input.attachments.length > 0) {
    body.attachments = input.attachments.map((attachment) => ({
      filename: attachment.filename,
      content: attachment.contentBase64,
      ...(attachment.contentType ? { content_type: attachment.contentType } : {}),
      ...(attachment.contentId ? { content_id: attachment.contentId } : {}),
    }));
  }
  if (Object.keys(input.headers).length > 0) body.headers = input.headers;

  const sent = await requestWithRotation(
    {
      method: "POST",
      path: "/emails",
      apiKeys,
      body,
      idempotencyKey: input.idempotencyKey.trim() || undefined,
      timeoutMs: input.attachments.length > 0 ? RESEND_ATTACHMENT_TIMEOUT_MS : RESEND_DEFAULT_TIMEOUT_MS,
      maxRateLimitRetries: RESEND_RATE_LIMIT_RETRIES,
    },
    deps,
  );

  const providerMessageId = typeof sent.data.id === "string" ? sent.data.id : "";

  // Best-effort lookup of the wire Message-ID. Failures never fail the send.
  let rfcMessageId: string | undefined;
  if (providerMessageId) {
    try {
      const status = await requestWithRotation(
        {
          method: "GET",
          path: `/emails/${encodeURIComponent(providerMessageId)}`,
          apiKeys: [apiKeys[sent.keyIndex]!],
          timeoutMs: RESEND_DEFAULT_TIMEOUT_MS,
          maxRateLimitRetries: 0,
        },
        deps,
      );
      rfcMessageId = normalizeRfcMessageId(
        typeof status.data.message_id === "string" ? status.data.message_id : undefined,
      );
    } catch {
      rfcMessageId = undefined;
    }
  }

  return { providerMessageId, ...(rfcMessageId ? { rfcMessageId } : {}) };
}
