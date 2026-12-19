import { getSupabaseServiceRole } from "@/lib/supabase/server";
import type { WebhookHeaders } from "./verify";

/**
 * Resend telemetry from response headers. The headers report used counts (not
 * remaining quota), except the request-rate pair, which is a separate limit.
 */
export const RESEND_OBSERVATION_HEADERS = {
  dailyUsed: "x-resend-daily-quota",
  monthlyUsed: "x-resend-monthly-quota",
  rateLimitLimit: "ratelimit-limit",
  rateLimitRemaining: "ratelimit-remaining",
  rateLimitReset: "ratelimit-reset",
} as const;

export type ParsedResendObservation = {
  dailyUsed?: number;
  monthlyUsed?: number;
  rateLimitLimit?: number;
  rateLimitRemaining?: number;
  rateLimitResetAt?: string;
};

function readHeader(headers: WebhookHeaders, name: string): string | null {
  if (headers instanceof Headers) return headers.get(name);
  const direct = headers[name];
  if (direct != null) return direct;
  const match = Object.keys(headers).find((key) => key.toLowerCase() === name);
  return match ? (headers[match] ?? null) : null;
}

function parseCount(raw: string | null): number | undefined {
  if (raw == null || raw.trim() === "") return undefined;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * ratelimit-reset is either seconds until reset or an epoch timestamp (seconds
 * or milliseconds). Values above 1e9 are read as epoch time.
 */
function parseResetAt(raw: string | null, nowMs: number): string | undefined {
  if (raw == null || raw.trim() === "") return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return undefined;
  let resetMs: number;
  if (value > 1e12) resetMs = value;
  else if (value > 1e9) resetMs = value * 1000;
  else resetMs = nowMs + value * 1000;
  return new Date(resetMs).toISOString();
}

/** Pure parser. Absent or malformed headers are omitted, never guessed. */
export function parseResendObservationHeaders(
  headers: WebhookHeaders,
  nowMs: number = Date.now(),
): ParsedResendObservation {
  const parsed: ParsedResendObservation = {};
  const dailyUsed = parseCount(readHeader(headers, RESEND_OBSERVATION_HEADERS.dailyUsed));
  const monthlyUsed = parseCount(readHeader(headers, RESEND_OBSERVATION_HEADERS.monthlyUsed));
  const rateLimitLimit = parseCount(readHeader(headers, RESEND_OBSERVATION_HEADERS.rateLimitLimit));
  const rateLimitRemaining = parseCount(
    readHeader(headers, RESEND_OBSERVATION_HEADERS.rateLimitRemaining),
  );
  const rateLimitResetAt = parseResetAt(
    readHeader(headers, RESEND_OBSERVATION_HEADERS.rateLimitReset),
    nowMs,
  );
  if (dailyUsed !== undefined) parsed.dailyUsed = dailyUsed;
  if (monthlyUsed !== undefined) parsed.monthlyUsed = monthlyUsed;
  if (rateLimitLimit !== undefined) parsed.rateLimitLimit = rateLimitLimit;
  if (rateLimitRemaining !== undefined) parsed.rateLimitRemaining = rateLimitRemaining;
  if (rateLimitResetAt !== undefined) parsed.rateLimitResetAt = rateLimitResetAt;
  return parsed;
}

/**
 * Upserts the latest Resend telemetry for (tenantId, scopeKey). Only the
 * columns present in the headers are written; the rest keep their values.
 *
 * Best-effort: never throws, so a send path cannot fail on telemetry.
 */
export async function recordResendObservation(
  tenantId: string,
  scopeKey: string,
  headers: WebhookHeaders,
): Promise<void> {
  try {
    const fields = parseResendObservationHeaders(headers);
    if (Object.keys(fields).length === 0) return;

    const { error } = await getSupabaseServiceRole()
      .from("EmailProviderObservation")
      .upsert(
        {
          tenantId,
          scopeKey,
          observedAt: new Date().toISOString(),
          trusted: true,
          ...fields,
        },
        { onConflict: "tenantId,scopeKey" },
      );
    if (error) {
      console.warn("[email-center] Resend observation not recorded", { scopeKey, reason: error.message });
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : "unknown error";
    console.warn("[email-center] Resend observation not recorded", { scopeKey, reason });
  }
}
