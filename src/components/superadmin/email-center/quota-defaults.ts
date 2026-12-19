/**
 * Platform quota defaults (app setting key email_quota_defaults). PURE.
 *
 * A limit is a whole number of at least 1, or null for unlimited.
 * The provider reserve is a whole percentage from 0 to 90.
 */

import {
  DEFAULT_AUTOMATION_EMAIL_LIMIT,
  DEFAULT_MANUAL_EMAIL_LIMIT,
  DEFAULT_PROVIDER_RESERVE_PERCENT,
} from "@/lib/email-center/quota/constants";

export const EMAIL_QUOTA_DEFAULTS_KEY = "email_quota_defaults";
export const EMAIL_QUOTA_RESERVE_MIN = 0;
export const EMAIL_QUOTA_RESERVE_MAX = 90;

export type EmailQuotaDefaults = {
  /** Daily manual sends per company. null = unlimited. */
  manualLimit: number | null;
  /** Daily automation sends per company. null = unlimited. */
  automationLimit: number | null;
  /** Share of inherited limits held back for system and inbound mail. */
  providerReservePercent: number;
};

export const DEFAULT_EMAIL_QUOTA_DEFAULTS: EmailQuotaDefaults = {
  manualLimit: DEFAULT_MANUAL_EMAIL_LIMIT,
  automationLimit: DEFAULT_AUTOMATION_EMAIL_LIMIT,
  providerReservePercent: DEFAULT_PROVIDER_RESERVE_PERCENT,
};

export type EmailQuotaDefaultsError = "manual_limit_invalid" | "automation_limit_invalid" | "reserve_out_of_range";

export type EmailQuotaDefaultsValidation =
  | { ok: true; value: EmailQuotaDefaults }
  | { ok: false; errors: EmailQuotaDefaultsError[] };

/** A limit is null (unlimited) or a whole number of at least 1. */
export function isValidDefaultLimit(value: unknown): value is number | null {
  if (value === null) return true;
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

export function isValidReservePercent(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= EMAIL_QUOTA_RESERVE_MIN &&
    value <= EMAIL_QUOTA_RESERVE_MAX
  );
}

/** Validates untrusted input. Missing fields are invalid, so a save always carries all three values. */
export function validateEmailQuotaDefaults(input: unknown): EmailQuotaDefaultsValidation {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return {
      ok: false,
      errors: ["manual_limit_invalid", "automation_limit_invalid", "reserve_out_of_range"],
    };
  }
  const raw = input as Record<string, unknown>;
  const errors: EmailQuotaDefaultsError[] = [];

  if (!isValidDefaultLimit(raw.manualLimit)) errors.push("manual_limit_invalid");
  if (!isValidDefaultLimit(raw.automationLimit)) errors.push("automation_limit_invalid");
  if (!isValidReservePercent(raw.providerReservePercent)) errors.push("reserve_out_of_range");

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      manualLimit: raw.manualLimit as number | null,
      automationLimit: raw.automationLimit as number | null,
      providerReservePercent: raw.providerReservePercent as number,
    },
  };
}

/**
 * Reads the stored setting. A missing or unreadable value gives the defaults.
 * A stored null limit stays unlimited; it is not replaced by the default.
 */
export function parseEmailQuotaDefaults(raw: string | null | undefined): EmailQuotaDefaults {
  if (!raw) return { ...DEFAULT_EMAIL_QUOTA_DEFAULTS };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_EMAIL_QUOTA_DEFAULTS };
  }
  const result = validateEmailQuotaDefaults(parsed);
  return result.ok ? result.value : { ...DEFAULT_EMAIL_QUOTA_DEFAULTS };
}

export function serializeEmailQuotaDefaults(value: EmailQuotaDefaults): string {
  return JSON.stringify({
    manualLimit: value.manualLimit,
    automationLimit: value.automationLimit,
    providerReservePercent: value.providerReservePercent,
  });
}
