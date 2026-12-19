/**
 * Email quota guardrail policy. PURE: no I/O, no Supabase, no Date.now().
 *
 * The SQL functions in supabase/migrations/20261107131100_email_quota_functions.sql
 * mirror the decision rules here. Change both together.
 *
 * Model
 * - Two lanes count against the daily quota: manual and automation. system mail
 *   is never governed (it is not a quota lane).
 * - Each lane limit is tri-state: inherit (platform default, minus the provider
 *   reserve), unlimited, or custom (an explicit whole number of at least 1).
 * - poolMode split: each lane is checked against its own limit.
 *   poolMode merged: both lanes are checked against one stored pool limit (pooledLimit*).
 *   Any lane can use all of it. Lane limits are kept, but ignored while merged.
 * - Usage is committed = consumed + reserved. A reservation adds `units` to the
 *   check before it is allowed.
 * - Modes: off never blocks (usage is still counted so the allowance card is
 *   accurate); observe never blocks but records would_block; enforce blocks.
 *   Enforce is downgraded to observe until the policy is confirmed.
 * - Day buckets are org-local calendar days in the policy timezone, resolved at
 *   each instant. Timezone changes wait for the next day boundary.
 */

import { QUOTA_WARNING_80_PERCENT, QUOTA_WARNING_90_PERCENT, DEFAULT_AUTOMATION_EMAIL_LIMIT, DEFAULT_MANUAL_EMAIL_LIMIT, DEFAULT_PROVIDER_RESERVE_PERCENT, DEFAULT_QUOTA_TIMEZONE } from "./constants";
import type { QuotaLane } from "../contracts";

export const QUOTA_MODES = ["off", "observe", "enforce"] as const;
export type QuotaMode = (typeof QUOTA_MODES)[number];

export const LIMIT_MODES = ["inherit", "unlimited", "custom"] as const;
export type LimitMode = (typeof LIMIT_MODES)[number];

export const POOL_MODES = ["split", "merged"] as const;
export type PoolMode = (typeof POOL_MODES)[number];

/** Capacity states shown to users. unknown = usage could not be read. */
export const CAPACITY_STATES = ["ok", "warning80", "warning90", "blocked", "unknown"] as const;
export type CapacityState = (typeof CAPACITY_STATES)[number];

export type ReservationDecision = "allow" | "would_block" | "block";

export type EmailQuotaPolicy = {
  tenantId: string;
  mode: QuotaMode;
  /** Confirmed IANA timezone that bucket windows use right now. */
  timezone: string;
  /** Scheduled timezone change. Applies at pendingTimezoneEffectiveAt. */
  pendingTimezone: string | null;
  pendingTimezoneEffectiveAt: Date | null;
  manualLimitMode: LimitMode;
  manualLimitValue: number | null;
  automationLimitMode: LimitMode;
  automationLimitValue: number | null;
  /** Merged pool limit. Used only when poolMode is merged. inherit = both lane defaults less reserve, summed. */
  pooledLimitMode: LimitMode;
  pooledLimitValue: number | null;
  poolMode: PoolMode;
  providerReservePercent: number;
  /** Set when an operator confirms the policy. Enforce requires it. */
  confirmedAt: Date | null;
  updatedBy: string;
  updatedAt: Date;
};

export type PlatformQuotaDefaults = {
  manualLimit?: number;
  automationLimit?: number;
};

export type EffectiveLimits = {
  /** null = unlimited. */
  manual: number | null;
  /** null = unlimited. */
  automation: number | null;
  /** Merged pool limit. null = unlimited. Only applies when pool is merged. */
  pooled: number | null;
  pool: PoolMode;
  reservePercent: number;
};

export type QuotaWindow = {
  /** Org-local calendar day, yyyy-MM-dd. */
  dayKey: string;
  /** Org-local midnight that starts the day (inclusive). */
  startsAt: Date;
  /** Next org-local midnight (exclusive). */
  endsAt: Date;
};

export type ReservationDecisionResult = {
  decision: ReservationDecision;
  /** True when used + reserved + units would exceed the limit (regardless of mode). */
  wouldExceed: boolean;
  /** Level for the current committed usage (used + reserved), before this reservation. */
  warning: CapacityState;
};

export type EmailQuotaPolicyPatch = {
  mode?: QuotaMode;
  /**
   * Requested timezone. Stored as pending for the next day boundary when it differs
   * from both the confirmed timezone and the current pending timezone. A value equal
   * to the confirmed timezone is a no-op, so a save that repeats the current value
   * does not cancel a scheduled change.
   */
  timezone?: string;
  /** Explicit cancel of a scheduled timezone change. Nothing else clears pending. */
  cancelPendingTimezone?: boolean;
  manualLimitMode?: LimitMode;
  manualLimitValue?: number | null;
  automationLimitMode?: LimitMode;
  automationLimitValue?: number | null;
  pooledLimitMode?: LimitMode;
  pooledLimitValue?: number | null;
  poolMode?: PoolMode;
  providerReservePercent?: number;
  /** Confirms the policy (required before enforce). */
  confirm?: boolean;
};

export class QuotaPolicyError extends Error {
  readonly code: "EMAIL_CONFIGURATION_REQUIRED" | "INVALID_QUOTA_POLICY";

  constructor(code: "EMAIL_CONFIGURATION_REQUIRED" | "INVALID_QUOTA_POLICY", message: string) {
    super(message);
    this.name = "QuotaPolicyError";
    this.code = code;
  }
}

export function defaultQuotaPolicy(tenantId: string, now: Date): EmailQuotaPolicy {
  return {
    tenantId,
    mode: "off",
    timezone: DEFAULT_QUOTA_TIMEZONE,
    pendingTimezone: null,
    pendingTimezoneEffectiveAt: null,
    manualLimitMode: "inherit",
    manualLimitValue: null,
    automationLimitMode: "inherit",
    automationLimitValue: null,
    pooledLimitMode: "inherit",
    pooledLimitValue: null,
    poolMode: "split",
    providerReservePercent: DEFAULT_PROVIDER_RESERVE_PERCENT,
    confirmedAt: null,
    updatedBy: "",
    updatedAt: now,
  };
}

export function isQuotaMode(value: unknown): value is QuotaMode {
  return typeof value === "string" && (QUOTA_MODES as readonly string[]).includes(value);
}

export function isLimitMode(value: unknown): value is LimitMode {
  return typeof value === "string" && (LIMIT_MODES as readonly string[]).includes(value);
}

export function isPoolMode(value: unknown): value is PoolMode {
  return typeof value === "string" && (POOL_MODES as readonly string[]).includes(value);
}

/** True when the runtime knows the IANA zone. */
export function isValidTimezone(timezone: string): boolean {
  if (typeof timezone !== "string" || timezone.trim() === "") return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: timezone }).resolvedOptions();
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Org-local day keys and windows (Intl, no date library).             */
/* ------------------------------------------------------------------ */

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timezone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatterCache.set(timezone, formatter);
  }
  return formatter;
}

function zonedPartsAt(timezone: string, instantMs: number): ZonedParts {
  const parts = formatterFor(timezone).formatToParts(new Date(instantMs));
  const read = (type: string): number => Number(parts.find((part) => part.type === type)?.value ?? "NaN");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

/** Offset (ms) of the zone from UTC at an instant: local wall clock as UTC minus the instant. */
function offsetAt(timezone: string, instantMs: number): number {
  const p = zonedPartsAt(timezone, instantMs);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wallAsUtc - Math.floor(instantMs / 1000) * 1000;
}

/** UTC instant of local midnight for a calendar date in the zone (month is 1-based). */
function zonedMidnight(timezone: string, year: number, month: number, day: number): number {
  const guess = Date.UTC(year, month - 1, day);
  const firstOffset = offsetAt(timezone, guess);
  let candidate = guess - firstOffset;
  const secondOffset = offsetAt(timezone, candidate);
  if (secondOffset !== firstOffset) {
    candidate = guess - secondOffset;
  }
  return candidate;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** Org-local day key (yyyy-MM-dd) for an instant. */
export function dayKeyFor(timezone: string, now: Date): string {
  const p = zonedPartsAt(timezone, now.getTime());
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

/** Org-local day window for an instant: [startsAt, endsAt) at org-local midnights. */
export function windowFor(timezone: string, now: Date): QuotaWindow {
  const p = zonedPartsAt(timezone, now.getTime());
  const startMs = zonedMidnight(timezone, p.year, p.month, p.day);
  const next = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  const endMs = zonedMidnight(timezone, next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
  return {
    dayKey: `${p.year}-${pad2(p.month)}-${pad2(p.day)}`,
    startsAt: new Date(startMs),
    endsAt: new Date(endMs),
  };
}

/** Timezone in force at `now`: the pending zone once its boundary has passed, otherwise the confirmed zone. */
export function resolveEffectiveTimezone(
  policy: Pick<EmailQuotaPolicy, "timezone" | "pendingTimezone" | "pendingTimezoneEffectiveAt">,
  now: Date,
): string {
  if (
    policy.pendingTimezone &&
    policy.pendingTimezoneEffectiveAt &&
    now.getTime() >= policy.pendingTimezoneEffectiveAt.getTime()
  ) {
    return policy.pendingTimezone;
  }
  return policy.timezone;
}

/**
 * Folds a due pending timezone into the confirmed timezone. Returns the same
 * policy when nothing is due. Used before reads and writes so the stored zone
 * matches what the SQL promotion does.
 */
export function materializePendingTimezone(policy: EmailQuotaPolicy, now: Date): EmailQuotaPolicy {
  const effective = resolveEffectiveTimezone(policy, now);
  if (effective === policy.timezone) return policy;
  return {
    ...policy,
    timezone: effective,
    pendingTimezone: null,
    pendingTimezoneEffectiveAt: null,
  };
}

/* ------------------------------------------------------------------ */
/* Limits.                                                             */
/* ------------------------------------------------------------------ */

/**
 * Provider reserve for inherited limits:
 *   effective = platformLimit - ceil(platformLimit * reservePercent / 100)
 * with a floor of zero. Example: 50 with 20% gives 50 - 10 = 40.
 * The reserve covers system and inbound mail that shares the provider allowance.
 * It applies to inherit only. Custom and unlimited are the operator's explicit choice.
 */
export function applyProviderReserve(platformLimit: number, reservePercent: number): number {
  const percent = clampPercent(reservePercent);
  const withheld = Math.ceil((platformLimit * percent) / 100);
  return Math.max(0, platformLimit - withheld);
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PROVIDER_RESERVE_PERCENT;
  return Math.min(100, Math.max(0, Math.trunc(value)));
}

function resolveLaneLimit(
  mode: LimitMode,
  value: number | null,
  platformDefault: number,
  reservePercent: number,
): number | null {
  if (mode === "unlimited") return null;
  if (mode === "custom" && typeof value === "number" && Number.isInteger(value) && value >= 1) {
    return value;
  }
  // inherit, or a malformed custom value: fall back to the capped platform default.
  return applyProviderReserve(platformDefault, reservePercent);
}

/** Resolves the effective manual and automation limits, and the pool mode. */
export function resolveEffectiveLimits(
  policy: Pick<
    EmailQuotaPolicy,
    | "manualLimitMode"
    | "manualLimitValue"
    | "automationLimitMode"
    | "automationLimitValue"
    | "pooledLimitMode"
    | "pooledLimitValue"
    | "poolMode"
    | "providerReservePercent"
  >,
  platformDefaults: PlatformQuotaDefaults = {},
): EffectiveLimits {
  const reservePercent = clampPercent(policy.providerReservePercent);
  const manualDefault = platformDefaults.manualLimit ?? DEFAULT_MANUAL_EMAIL_LIMIT;
  const automationDefault = platformDefaults.automationLimit ?? DEFAULT_AUTOMATION_EMAIL_LIMIT;
  const manual = resolveLaneLimit(policy.manualLimitMode, policy.manualLimitValue, manualDefault, reservePercent);
  const automation = resolveLaneLimit(
    policy.automationLimitMode,
    policy.automationLimitValue,
    automationDefault,
    reservePercent,
  );
  return {
    manual,
    automation,
    pooled: resolvePooledLimit(policy, manualDefault, automationDefault, reservePercent),
    pool: policy.poolMode === "merged" ? "merged" : "split",
    reservePercent,
  };
}

/**
 * Merged pool limit. inherit = the two lane defaults, each less the reserve, summed.
 * That is the same figure a merged policy got before the pool was stored separately.
 * custom = the stored value (a malformed value falls back to inherit). unlimited = null.
 */
function resolvePooledLimit(
  policy: Pick<EmailQuotaPolicy, "pooledLimitMode" | "pooledLimitValue">,
  manualDefault: number,
  automationDefault: number,
  reservePercent: number,
): number | null {
  if (policy.pooledLimitMode === "unlimited") return null;
  if (
    policy.pooledLimitMode === "custom" &&
    typeof policy.pooledLimitValue === "number" &&
    Number.isInteger(policy.pooledLimitValue) &&
    policy.pooledLimitValue >= 1
  ) {
    return policy.pooledLimitValue;
  }
  return (
    applyProviderReserve(manualDefault, reservePercent) + applyProviderReserve(automationDefault, reservePercent)
  );
}

/** Sum of two limits. Infinity semantics: any null (unlimited) gives null. */
export function sumLimits(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return a + b;
}

/**
 * The limit a reservation on `lane` is checked against. Merged uses the one pooled limit,
 * shared by both lanes. Split uses the lane's own limit. This is the p_limit passed to the SQL function.
 */
export function limitForLane(limits: EffectiveLimits, lane: QuotaLane): number | null {
  if (limits.pool === "merged") return limits.pooled;
  return lane === "manual" ? limits.manual : limits.automation;
}

/**
 * Mode actually applied to reservations. Enforce without a confirmation is
 * observe-only, so an unconfirmed policy never blocks sends.
 */
export function effectiveMode(policy: Pick<EmailQuotaPolicy, "mode" | "confirmedAt">): QuotaMode {
  if (policy.mode === "enforce" && policy.confirmedAt === null) return "observe";
  return policy.mode;
}

/**
 * Capacity level for a committed count against a limit. Integer math, so the
 * 80/90/100 thresholds are exact (no float rounding).
 *   used = null  -> unknown (usage could not be read)
 *   limit = null -> ok (unlimited)
 *   used >= limit -> blocked (includes a zero limit)
 */
export function warningLevel(used: number | null, limit: number | null): CapacityState {
  if (used === null) return "unknown";
  if (limit === null) return "ok";
  if (used >= limit) return "blocked";
  if (used * 100 >= limit * QUOTA_WARNING_90_PERCENT) return "warning90";
  if (used * 100 >= limit * QUOTA_WARNING_80_PERCENT) return "warning80";
  return "ok";
}

/**
 * Decision for one reservation.
 *   committed = used + reserved
 *   wouldExceed = limit !== null && committed + units > limit
 *   off      -> allow (never blocks)
 *   observe  -> wouldExceed ? would_block : allow
 *   enforce  -> wouldExceed ? block : allow
 * The warning level describes current committed usage, so an observe-mode
 * would_block at the limit still reads "blocked".
 */
export function decideReservation(input: {
  mode: QuotaMode;
  used: number;
  reserved: number;
  units: number;
  limit: number | null;
}): ReservationDecisionResult {
  if (!Number.isInteger(input.units) || input.units < 1) {
    throw new RangeError("reservation units must be a whole number of at least 1");
  }
  const committed = input.used + input.reserved;
  const warning = warningLevel(committed, input.limit);
  if (input.limit === null) {
    return { decision: "allow", wouldExceed: false, warning };
  }
  const wouldExceed = committed + input.units > input.limit;
  if (input.mode === "off" || !wouldExceed) {
    return { decision: "allow", wouldExceed, warning };
  }
  if (input.mode === "observe") {
    return { decision: "would_block", wouldExceed, warning };
  }
  return { decision: "block", wouldExceed, warning };
}

/* ------------------------------------------------------------------ */
/* Policy patches.                                                     */
/* ------------------------------------------------------------------ */

function invalid(message: string): never {
  throw new QuotaPolicyError("INVALID_QUOTA_POLICY", message);
}

function normalizeLimit(
  mode: unknown,
  value: number | null | undefined,
): { mode: LimitMode; value: number | null } {
  if (!isLimitMode(mode)) invalid("limit mode must be inherit, unlimited or custom");
  if (mode !== "custom") return { mode, value: null };
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    invalid("custom limit must be a whole number of at least 1");
  }
  return { mode, value };
}

/**
 * Applies a patch to the current policy and returns the next policy. Pure.
 *
 * Pending-timezone rule: only `timezone` (when it is a real change) and
 * `cancelPendingTimezone` touch pendingTimezone. Every other field keeps the
 * current pending values. Changing the timezone never clears limits or mode.
 */
export function applyPolicyPatch(
  current: EmailQuotaPolicy,
  patch: EmailQuotaPolicyPatch,
  now: Date,
): EmailQuotaPolicy {
  const base = materializePendingTimezone(current, now);
  const next: EmailQuotaPolicy = { ...base, updatedAt: now };

  if (patch.mode !== undefined) {
    if (!isQuotaMode(patch.mode)) invalid("mode must be off, observe or enforce");
    next.mode = patch.mode;
  }

  if (patch.cancelPendingTimezone === true) {
    next.pendingTimezone = null;
    next.pendingTimezoneEffectiveAt = null;
  }

  if (patch.timezone !== undefined) {
    const requested = patch.timezone;
    if (!isValidTimezone(requested)) invalid(`unknown timezone: ${String(requested)}`);
    if (requested === next.timezone) {
      // No change to the confirmed zone: leave any pending change untouched.
    } else if (requested === next.pendingTimezone) {
      // Already scheduled with the same effective boundary.
    } else {
      next.pendingTimezone = requested;
      next.pendingTimezoneEffectiveAt = windowFor(next.timezone, now).endsAt;
    }
  }

  if (patch.manualLimitMode !== undefined || patch.manualLimitValue !== undefined) {
    const normalized = normalizeLimit(
      patch.manualLimitMode ?? next.manualLimitMode,
      patch.manualLimitValue !== undefined ? patch.manualLimitValue : next.manualLimitValue,
    );
    next.manualLimitMode = normalized.mode;
    next.manualLimitValue = normalized.value;
  }

  if (patch.automationLimitMode !== undefined || patch.automationLimitValue !== undefined) {
    const normalized = normalizeLimit(
      patch.automationLimitMode ?? next.automationLimitMode,
      patch.automationLimitValue !== undefined ? patch.automationLimitValue : next.automationLimitValue,
    );
    next.automationLimitMode = normalized.mode;
    next.automationLimitValue = normalized.value;
  }

  if (patch.pooledLimitMode !== undefined || patch.pooledLimitValue !== undefined) {
    const normalized = normalizeLimit(
      patch.pooledLimitMode ?? next.pooledLimitMode,
      patch.pooledLimitValue !== undefined ? patch.pooledLimitValue : next.pooledLimitValue,
    );
    next.pooledLimitMode = normalized.mode;
    next.pooledLimitValue = normalized.value;
  }

  if (patch.poolMode !== undefined) {
    if (!isPoolMode(patch.poolMode)) invalid("pool mode must be split or merged");
    next.poolMode = patch.poolMode;
  }

  if (patch.providerReservePercent !== undefined) {
    const percent = patch.providerReservePercent;
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
      invalid("provider reserve must be a whole percentage from 0 to 100");
    }
    next.providerReservePercent = percent;
  }

  if (patch.confirm === true) {
    next.confirmedAt = now;
  }

  if (next.mode === "enforce" && next.confirmedAt === null) {
    throw new QuotaPolicyError(
      "EMAIL_CONFIGURATION_REQUIRED",
      "Confirm the email quota policy before enabling enforce mode",
    );
  }

  return next;
}
