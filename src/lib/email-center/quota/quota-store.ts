import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseServiceRole } from "@/lib/supabase/server";

import type { QuotaLane, QuotaStore } from "../contracts";
import {
  applyPolicyPatch,
  defaultQuotaPolicy,
  effectiveMode,
  isLimitMode,
  isPoolMode,
  isQuotaMode,
  limitForLane,
  materializePendingTimezone,
  resolveEffectiveLimits,
  resolveEffectiveTimezone,
  warningLevel,
  windowFor,
  type CapacityState,
  type EffectiveLimits,
  type EmailQuotaPolicy,
  type EmailQuotaPolicyPatch,
  type PlatformQuotaDefaults,
  type PoolMode,
  type QuotaMode,
} from "./policy";

const POLICY_TABLE = "EmailQuotaPolicy";
const BUCKET_TABLE = "EmailDailyBucket";

/** The subset of the Supabase client this store uses. Tests pass a fake. */
export type QuotaDb = Pick<SupabaseClient, "from" | "rpc">;

export type QuotaLaneUsage = {
  lane: QuotaLane;
  /** null = unlimited. */
  limit: number | null;
  unlimited: boolean;
  /** Consumed (sent) units for the day. */
  used: number;
  /** Units held by active reservations. */
  reserved: number;
  /** limit - used - reserved, floored at zero. null when unlimited. */
  remaining: number | null;
  /** Level from used + reserved. */
  warning: CapacityState;
};

export type QuotaUsageSummary = {
  /** Mode applied to sends (enforce without confirmation reads as observe). */
  mode: QuotaMode;
  /** Mode saved on the policy. */
  configuredMode: QuotaMode;
  /** True when enforce is saved but the policy is not confirmed. */
  configurationRequired: boolean;
  timezone: string;
  dayKey: string;
  windowStartsAt: Date;
  windowEndsAt: Date;
  /** Same instant as windowEndsAt. The allowance card shows this as the reset time. */
  resetsAt: Date;
  pool: PoolMode;
  reservePercent: number;
  lanes: Record<QuotaLane, QuotaLaneUsage>;
  /** Present when pool is merged. */
  pooled: QuotaLaneUsage | null;
};

export type SupabaseQuotaStoreOptions = {
  /** Defaults to the service-role client. */
  client?: QuotaDb;
  /** Platform settings overrides for the inherited limits. */
  platformDefaults?: PlatformQuotaDefaults;
  /** Clock override for tests. */
  now?: () => Date;
};

type PolicyRow = {
  tenantId: string;
  mode: string;
  timezone: string;
  pendingTimezone: string | null;
  pendingTimezoneEffectiveAt: string | null;
  manualLimitMode: string;
  manualLimitValue: number | null;
  automationLimitMode: string;
  automationLimitValue: number | null;
  pooledLimitMode: string | null;
  pooledLimitValue: number | null;
  poolMode: string;
  providerReservePercent: number;
  confirmedAt: string | null;
  updatedBy: string;
  updatedAt: string;
};

function toDate(value: string | null): Date | null {
  return value ? new Date(value) : null;
}

function mapPolicyRow(row: PolicyRow): EmailQuotaPolicy {
  if (!isQuotaMode(row.mode)) throw new Error(`email quota policy has invalid mode: ${row.mode}`);
  if (!isLimitMode(row.manualLimitMode) || !isLimitMode(row.automationLimitMode)) {
    throw new Error("email quota policy has an invalid limit mode");
  }
  if (!isPoolMode(row.poolMode)) throw new Error(`email quota policy has invalid pool mode: ${row.poolMode}`);
  // Rows written before the pooled limit existed read as inherit.
  const pooledLimitMode = row.pooledLimitMode ?? "inherit";
  if (!isLimitMode(pooledLimitMode)) throw new Error("email quota policy has an invalid pooled limit mode");
  return {
    tenantId: row.tenantId,
    mode: row.mode,
    timezone: row.timezone,
    pendingTimezone: row.pendingTimezone,
    pendingTimezoneEffectiveAt: toDate(row.pendingTimezoneEffectiveAt),
    manualLimitMode: row.manualLimitMode,
    manualLimitValue: row.manualLimitValue,
    automationLimitMode: row.automationLimitMode,
    automationLimitValue: row.automationLimitValue,
    pooledLimitMode,
    pooledLimitValue: row.pooledLimitValue ?? null,
    poolMode: row.poolMode,
    providerReservePercent: row.providerReservePercent,
    confirmedAt: toDate(row.confirmedAt),
    updatedBy: row.updatedBy,
    updatedAt: new Date(row.updatedAt),
  };
}

function toPolicyRow(policy: EmailQuotaPolicy): PolicyRow {
  return {
    tenantId: policy.tenantId,
    mode: policy.mode,
    timezone: policy.timezone,
    pendingTimezone: policy.pendingTimezone,
    pendingTimezoneEffectiveAt: policy.pendingTimezoneEffectiveAt?.toISOString() ?? null,
    manualLimitMode: policy.manualLimitMode,
    manualLimitValue: policy.manualLimitValue,
    automationLimitMode: policy.automationLimitMode,
    automationLimitValue: policy.automationLimitValue,
    pooledLimitMode: policy.pooledLimitMode,
    pooledLimitValue: policy.pooledLimitValue,
    poolMode: policy.poolMode,
    providerReservePercent: policy.providerReservePercent,
    confirmedAt: policy.confirmedAt?.toISOString() ?? null,
    updatedBy: policy.updatedBy,
    updatedAt: policy.updatedAt.toISOString(),
  };
}

function rpcError(name: string, message: string): Error {
  return new Error(`${name} failed: ${message}`);
}

function parseReserveResult(data: unknown): Awaited<ReturnType<QuotaStore["reserve"]>> {
  if (typeof data !== "object" || data === null) throw rpcError("email_quota_reserve", "empty result");
  const record = data as Record<string, unknown>;
  const decision = record.decision;
  if (decision === "block") {
    return {
      decision: "block",
      reservationId: null,
      reason: typeof record.reason === "string" ? record.reason : "EMAIL_QUOTA_BLOCKED",
    };
  }
  if (decision !== "allow" && decision !== "would_block") {
    throw rpcError("email_quota_reserve", "unknown decision");
  }
  if (typeof record.reservationId !== "string" || record.reservationId === "") {
    throw rpcError("email_quota_reserve", "missing reservation id");
  }
  return { decision, reservationId: record.reservationId };
}

function laneUsage(lane: QuotaLane, limit: number | null, used: number, reserved: number): QuotaLaneUsage {
  return {
    lane,
    limit,
    unlimited: limit === null,
    used,
    reserved,
    remaining: limit === null ? null : Math.max(0, limit - used - reserved),
    warning: warningLevel(used + reserved, limit),
  };
}

/**
 * Quota store backed by the email_quota_* Postgres functions. The functions run
 * as service_role; EXECUTE is granted to service_role only.
 */
export class SupabaseQuotaStore implements QuotaStore {
  private readonly options: SupabaseQuotaStoreOptions;

  constructor(options: SupabaseQuotaStoreOptions = {}) {
    this.options = options;
  }

  private db(): QuotaDb {
    return this.options.client ?? getSupabaseServiceRole();
  }

  private clock(): Date {
    return this.options.now ? this.options.now() : new Date();
  }

  /** Stored policy with a due timezone change folded in. Defaults when no row exists. */
  async getPolicy(tenantId: string): Promise<EmailQuotaPolicy> {
    const now = this.clock();
    const { data, error } = await this.db().from(POLICY_TABLE).select("*").eq("tenantId", tenantId).maybeSingle();
    if (error) throw new Error(`email quota policy read failed: ${error.message}`);
    if (!data) return defaultQuotaPolicy(tenantId, now);
    return materializePendingTimezone(mapPolicyRow(data as PolicyRow), now);
  }

  /**
   * Saves a policy patch. Pending timezone state is preserved unless the patch is a
   * real timezone change or an explicit cancel (see applyPolicyPatch).
   * Throws QuotaPolicyError for invalid input and for enforce without confirmation.
   */
  async upsertPolicy(tenantId: string, patch: EmailQuotaPolicyPatch, actor: string): Promise<EmailQuotaPolicy> {
    const now = this.clock();
    const current = await this.getPolicy(tenantId);
    const next = applyPolicyPatch(current, patch, now);
    next.updatedBy = actor;
    const { error } = await this.db()
      .from(POLICY_TABLE)
      .upsert(toPolicyRow(next), { onConflict: "tenantId" });
    if (error) throw new Error(`email quota policy write failed: ${error.message}`);
    return next;
  }

  /** Usage for the org-local day that contains `now`, for the allowance card. */
  async getUsageSummary(tenantId: string, now: Date = this.clock()): Promise<QuotaUsageSummary> {
    const policy = await this.getPolicy(tenantId);
    const timezone = resolveEffectiveTimezone(policy, now);
    const window = windowFor(timezone, now);
    const limits = resolveEffectiveLimits(policy, this.options.platformDefaults);

    const { data, error } = await this.db()
      .from(BUCKET_TABLE)
      .select("category, consumed, reserved")
      .eq("tenantId", tenantId)
      .eq("dayKey", window.dayKey);
    if (error) throw new Error(`email quota usage read failed: ${error.message}`);

    const counts: Record<QuotaLane, { consumed: number; reserved: number }> = {
      manual: { consumed: 0, reserved: 0 },
      automation: { consumed: 0, reserved: 0 },
    };
    for (const row of (data ?? []) as Array<{ category: string; consumed: number; reserved: number }>) {
      if (row.category === "manual" || row.category === "automation") {
        counts[row.category] = { consumed: row.consumed, reserved: row.reserved };
      }
    }

    // Lanes always carry their own limit. In merged mode the UI shows only `pooled`.
    const lanes: Record<QuotaLane, QuotaLaneUsage> = {
      manual: laneUsage("manual", limits.manual, counts.manual.consumed, counts.manual.reserved),
      automation: laneUsage("automation", limits.automation, counts.automation.consumed, counts.automation.reserved),
    };

    const pooled =
      limits.pool === "merged"
        ? laneUsage(
            "manual",
            limitForLane(limits, "manual"),
            counts.manual.consumed + counts.automation.consumed,
            counts.manual.reserved + counts.automation.reserved,
          )
        : null;

    return {
      mode: effectiveMode(policy),
      configuredMode: policy.mode,
      configurationRequired: policy.mode === "enforce" && policy.confirmedAt === null,
      timezone,
      dayKey: window.dayKey,
      windowStartsAt: window.startsAt,
      windowEndsAt: window.endsAt,
      resetsAt: window.endsAt,
      pool: limits.pool,
      reservePercent: limits.reservePercent,
      lanes,
      pooled,
    };
  }

  /** Effective limits for a tenant, using the store's platform defaults. */
  async getEffectiveLimits(tenantId: string): Promise<EffectiveLimits> {
    const policy = await this.getPolicy(tenantId);
    return resolveEffectiveLimits(policy, this.options.platformDefaults);
  }

  async reserve(args: {
    tenantId: string;
    lane: QuotaLane;
    idempotencyKey: string;
    units: number;
  }): Promise<
    | { decision: "allow"; reservationId: string }
    | { decision: "would_block"; reservationId: string }
    | { decision: "block"; reservationId: string | null; reason: string }
  > {
    const now = this.clock();
    const policy = await this.getPolicy(args.tenantId);
    const mode = effectiveMode(policy);
    const timezone = resolveEffectiveTimezone(policy, now);
    const window = windowFor(timezone, now);
    const limits = resolveEffectiveLimits(policy, this.options.platformDefaults);
    const limit = limitForLane(limits, args.lane);

    const { data, error } = await this.db().rpc("email_quota_reserve", {
      p_tenant: args.tenantId,
      p_lane: args.lane,
      p_idempotency_key: args.idempotencyKey,
      p_units: args.units,
      p_limit: limit,
      p_mode: mode,
      p_bucket_day: window.dayKey,
      p_window_starts: window.startsAt.toISOString(),
      p_window_ends: window.endsAt.toISOString(),
      p_timezone: timezone,
      p_now: now.toISOString(),
    });
    if (error) throw rpcError("email_quota_reserve", error.message);
    return parseReserveResult(data);
  }

  async accept(tenantId: string, reservationId: string, providerMessageId: string): Promise<void> {
    const { error } = await this.db().rpc("email_quota_accept", {
      p_tenant: tenantId,
      p_reservation_id: reservationId,
      p_provider_message_id: providerMessageId,
      p_now: this.clock().toISOString(),
    });
    if (error) throw rpcError("email_quota_accept", error.message);
  }

  async consume(tenantId: string, reservationId: string): Promise<void> {
    const { error } = await this.db().rpc("email_quota_consume", {
      p_tenant: tenantId,
      p_reservation_id: reservationId,
      p_now: this.clock().toISOString(),
    });
    if (error) throw rpcError("email_quota_consume", error.message);
  }

  async release(tenantId: string, reservationId: string, failureCode: string): Promise<void> {
    const { error } = await this.db().rpc("email_quota_release", {
      p_tenant: tenantId,
      p_reservation_id: reservationId,
      p_failure_code: failureCode,
      p_now: this.clock().toISOString(),
    });
    if (error) throw rpcError("email_quota_release", error.message);
  }
}

/** Default store (service-role client, platform defaults 50/50). */
export function createQuotaStore(options: SupabaseQuotaStoreOptions = {}): SupabaseQuotaStore {
  return new SupabaseQuotaStore(options);
}

export function getPolicy(tenantId: string, options?: SupabaseQuotaStoreOptions): Promise<EmailQuotaPolicy> {
  return createQuotaStore(options).getPolicy(tenantId);
}

export function upsertPolicy(
  tenantId: string,
  patch: EmailQuotaPolicyPatch,
  actor: string,
  options?: SupabaseQuotaStoreOptions,
): Promise<EmailQuotaPolicy> {
  return createQuotaStore(options).upsertPolicy(tenantId, patch, actor);
}

export function getUsageSummary(
  tenantId: string,
  now?: Date,
  options?: SupabaseQuotaStoreOptions,
): Promise<QuotaUsageSummary> {
  return createQuotaStore(options).getUsageSummary(tenantId, now);
}
