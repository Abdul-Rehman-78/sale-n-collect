/**
 * Quota guardrail defaults. Platform settings may override the limits through
 * the PlatformQuotaDefaults argument; these are the fallbacks.
 */

/** Daily manual sends (a user clicked send) per company, before the provider reserve. */
export const DEFAULT_MANUAL_EMAIL_LIMIT = 50;

/** Daily automation sends (scheduled reminders, campaigns) per company, before the provider reserve. */
export const DEFAULT_AUTOMATION_EMAIL_LIMIT = 50;

/**
 * Share of the platform-default limit withheld for system and inbound mail.
 * Applied to inherited limits only (see policy.ts applyProviderReserve).
 */
export const DEFAULT_PROVIDER_RESERVE_PERCENT = 20;

/** Timezone used for day buckets when a policy row has none. */
export const DEFAULT_QUOTA_TIMEZONE = "Asia/Karachi";

/** Display threshold for the first warning (inclusive). */
export const QUOTA_WARNING_80_PERCENT = 80;

/** Display threshold for the second warning (inclusive). */
export const QUOTA_WARNING_90_PERCENT = 90;

/**
 * Reservation lease before stale recovery. The SQL functions hard-code the same
 * 15 minutes (interval '15 minutes'); keep both in sync.
 */
export const QUOTA_RESERVATION_LEASE_MS = 15 * 60 * 1000;
