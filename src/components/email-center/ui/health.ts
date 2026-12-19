/**
 * Pure mapping from email health states to badge tones and English labels.
 * Labels are plain strings for now; callers that need localisation wrap them with t().
 */

export const EMAIL_HEALTH_STATES = [
  "ready",
  "needs_verification",
  "verifying",
  "pending_approval",
  "degraded",
  "blocked",
  "expired",
  "not_configured",
] as const;

export type EmailHealthState = (typeof EMAIL_HEALTH_STATES)[number];

export type EmailStatusTone =
  | "ready"
  | "active"
  | "pending"
  | "verifying"
  | "warning"
  | "neutral"
  | "danger"
  | "not_enabled";

const TONE_BY_HEALTH: Record<EmailHealthState, EmailStatusTone> = {
  ready: "ready",
  needs_verification: "warning",
  verifying: "verifying",
  pending_approval: "pending",
  degraded: "warning",
  blocked: "danger",
  expired: "danger",
  not_configured: "not_enabled",
};

const LABEL_BY_HEALTH: Record<EmailHealthState, string> = {
  ready: "Ready",
  needs_verification: "Action needed",
  verifying: "Verifying",
  pending_approval: "Pending approval",
  degraded: "Degraded",
  blocked: "Blocked",
  expired: "Expired",
  not_configured: "Not enabled",
};

function isEmailHealthState(value: string): value is EmailHealthState {
  return (EMAIL_HEALTH_STATES as readonly string[]).includes(value);
}

function normalizeHealth(health: string): string {
  return health.trim().toLowerCase();
}

/** Tone for a health state. Unknown states fall back to neutral. */
export function healthToneFor(health: string): EmailStatusTone {
  const key = normalizeHealth(health);
  return isEmailHealthState(key) ? TONE_BY_HEALTH[key] : "neutral";
}

/** English label for a health state. Unknown states read as "Unknown". */
export function healthLabel(health: string): string {
  const key = normalizeHealth(health);
  return isEmailHealthState(key) ? LABEL_BY_HEALTH[key] : "Unknown";
}
