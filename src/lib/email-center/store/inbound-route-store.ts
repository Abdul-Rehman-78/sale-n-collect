import "server-only";

import { randomUUID } from "node:crypto";

import type { InboundRouteStore } from "@/lib/email-center/contracts";

import {
  asText,
  EmailStoreError,
  isOneOf,
  isUniqueViolation,
  nowIso,
  pick,
  requireText,
  requireTenant,
  resolveDb,
  throwOnDbError,
  toIsoOr,
  toIsoOrNull,
  type EmailDb,
} from "./shared";

const TABLE = "EmailInboundRoute";
const LIVE_ADDRESS_INDEX = "email_inbound_route_live_address_key";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const INBOUND_ROUTE_CHANNELS = ["resend_shared", "resend_org", "imap"] as const;
export type InboundRouteChannel = (typeof INBOUND_ROUTE_CHANNELS)[number];

export const INBOUND_REQUEST_STATUSES = ["pending", "approved", "rejected", "revoked"] as const;
export type InboundRequestStatus = (typeof INBOUND_REQUEST_STATUSES)[number];

export type InboundRouteRow = {
  id: string;
  address: string;
  tenantId: string;
  channel: InboundRouteChannel;
  active: boolean;
  requestStatus: InboundRequestStatus;
  requestedByEmail: string;
  requestedAt: string;
  reviewedByEmail: string;
  reviewedAt: string | null;
  reviewReason: string;
  createdAt: string;
  updatedAt: string;
};

export type RequestRouteResult =
  | { ok: true; route: InboundRouteRow }
  | { ok: false; reason: "invalid_address" | "invalid_channel" | "address_in_use" };

export type RouteTransitionResult =
  | { ok: true; route: InboundRouteRow }
  | { ok: false; reason: "not_found" | "invalid_transition" | "reason_required" };

type TransitionRule = {
  from: InboundRequestStatus;
  to: InboundRequestStatus;
  active: boolean;
  requireReason: boolean;
};

const APPROVE: TransitionRule = { from: "pending", to: "approved", active: true, requireReason: false };
const REJECT: TransitionRule = { from: "pending", to: "rejected", active: false, requireReason: true };
const REVOKE: TransitionRule = { from: "approved", to: "revoked", active: false, requireReason: true };

const COLUMNS =
  "id, address, tenantId, channel, active, requestStatus, requestedByEmail, requestedAt, reviewedByEmail, reviewedAt, reviewReason, createdAt, updatedAt";

export function normalizeRouteAddress(address: string): string {
  return typeof address === "string" ? address.trim().toLowerCase() : "";
}

/** Escapes LIKE wildcards so an address matches literally under ILIKE. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function fromDb(row: Record<string, unknown>): InboundRouteRow {
  return {
    id: asText(row.id),
    address: asText(row.address),
    tenantId: asText(row.tenantId),
    channel: pick<InboundRouteChannel>(row.channel, INBOUND_ROUTE_CHANNELS, "resend_shared"),
    active: row.active === true,
    requestStatus: pick<InboundRequestStatus>(row.requestStatus, INBOUND_REQUEST_STATUSES, "pending"),
    requestedByEmail: asText(row.requestedByEmail),
    requestedAt: toIsoOr(asText(row.requestedAt)),
    reviewedByEmail: asText(row.reviewedByEmail),
    reviewedAt: toIsoOrNull(asText(row.reviewedAt)),
    reviewReason: asText(row.reviewReason),
    createdAt: toIsoOr(asText(row.createdAt)),
    updatedAt: toIsoOr(asText(row.updatedAt)),
  };
}

function isLiveAddressConflict(error: unknown): boolean {
  if (!isUniqueViolation(error)) return false;
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" && message.includes(LIVE_ADDRESS_INDEX);
}

/**
 * Asks for an inbound address. A live (pending or approved) route already holding
 * the address returns address_in_use instead of throwing.
 */
export async function requestRoute(
  tenantId: string,
  address: string,
  channel: InboundRouteChannel,
  requestedByEmail: string,
  client?: EmailDb,
): Promise<RequestRouteResult> {
  const tenant = requireTenant(tenantId);
  const normalized = normalizeRouteAddress(address);
  if (!EMAIL_PATTERN.test(normalized)) return { ok: false, reason: "invalid_address" };
  if (!isOneOf(channel, INBOUND_ROUTE_CHANNELS)) return { ok: false, reason: "invalid_channel" };

  const now = nowIso();
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .insert({
      id: randomUUID(),
      address: normalized,
      tenantId: tenant,
      channel,
      active: false,
      requestStatus: "pending",
      requestedByEmail: asText(requestedByEmail).trim(),
      requestedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .select(COLUMNS)
    .single();
  if (error && isLiveAddressConflict(error)) return { ok: false, reason: "address_in_use" };
  throwOnDbError(error, "request inbound route");
  return { ok: true, route: fromDb(data as unknown as Record<string, unknown>) };
}

export async function listRoutesForTenant(tenantId: string, client?: EmailDb): Promise<InboundRouteRow[]> {
  const tenant = requireTenant(tenantId);
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .select(COLUMNS)
    .eq("tenantId", tenant)
    .order("requestedAt", { ascending: false });
  throwOnDbError(error, "list inbound routes");
  const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  return rows.map(fromDb);
}

/** Superadmin review queue. Not tenant-scoped by design. */
export async function listRoutesByStatus(
  status: InboundRequestStatus,
  client?: EmailDb,
): Promise<InboundRouteRow[]> {
  if (!isOneOf(status, INBOUND_REQUEST_STATUSES)) {
    throw new EmailStoreError(`Unknown route status: ${String(status)}`, "VALIDATION");
  }
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .select(COLUMNS)
    .eq("requestStatus", status)
    .order("requestedAt", { ascending: false });
  throwOnDbError(error, "list inbound routes by status");
  const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  return rows.map(fromDb);
}

async function loadRoute(client: EmailDb, id: string): Promise<InboundRouteRow | null> {
  const { data, error } = await client.from(TABLE).select(COLUMNS).eq("id", id).maybeSingle();
  throwOnDbError(error, "load inbound route");
  return data ? fromDb(data as unknown as Record<string, unknown>) : null;
}

/**
 * Applies one review transition. The current state is checked in code, and the
 * update is conditional on that state so a concurrent reviewer cannot double-apply.
 */
async function transitionRoute(
  client: EmailDb,
  id: string,
  reviewer: string,
  reason: string,
  rule: TransitionRule,
): Promise<RouteTransitionResult> {
  const routeId = requireText(id, "route id");
  const reviewerEmail = requireText(reviewer, "reviewer");
  const note = typeof reason === "string" ? reason.trim() : "";
  if (rule.requireReason && !note) return { ok: false, reason: "reason_required" };

  const current = await loadRoute(client, routeId);
  if (!current) return { ok: false, reason: "not_found" };
  if (current.requestStatus !== rule.from) return { ok: false, reason: "invalid_transition" };

  const now = nowIso();
  const { data, error } = await client
    .from(TABLE)
    .update({
      requestStatus: rule.to,
      active: rule.active,
      reviewedByEmail: reviewerEmail,
      reviewedAt: now,
      reviewReason: rule.requireReason ? note : "",
      updatedAt: now,
    })
    .eq("id", routeId)
    .eq("requestStatus", rule.from)
    .select(COLUMNS);
  throwOnDbError(error, "review inbound route");
  const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
  if (rows.length === 0) return { ok: false, reason: "invalid_transition" };
  return { ok: true, route: fromDb(rows[0]) };
}

/** pending -> approved (active). */
export async function approveRoute(id: string, reviewer: string, client?: EmailDb): Promise<RouteTransitionResult> {
  return transitionRoute(resolveDb(client), id, reviewer, "", APPROVE);
}

/** pending -> rejected. A reason is required. */
export async function rejectRoute(
  id: string,
  reviewer: string,
  reason: string,
  client?: EmailDb,
): Promise<RouteTransitionResult> {
  return transitionRoute(resolveDb(client), id, reviewer, reason, REJECT);
}

/** approved -> revoked. A reason is required. */
export async function revokeRoute(
  id: string,
  reviewer: string,
  reason: string,
  client?: EmailDb,
): Promise<RouteTransitionResult> {
  return transitionRoute(resolveDb(client), id, reviewer, reason, REVOKE);
}

export type CancelRouteRequestResult = { ok: true } | { ok: false; reason: "not_found" | "not_pending" };

/**
 * Cancels the company's own pending request by removing it, which frees the address.
 * The delete is conditional on tenant and status, so an approved, rejected or revoked
 * route is never removed by this call. The status check stays in code for a clear reason.
 */
export async function cancelPendingRoute(
  tenantId: string,
  id: string,
  client?: EmailDb,
): Promise<CancelRouteRequestResult> {
  const tenant = requireTenant(tenantId);
  const routeId = requireText(id, "route id");
  const db = resolveDb(client);

  const current = await loadRoute(db, routeId);
  if (!current || current.tenantId !== tenant) return { ok: false, reason: "not_found" };
  if (current.requestStatus !== "pending") return { ok: false, reason: "not_pending" };

  const { data, error } = await db
    .from(TABLE)
    .delete()
    .eq("id", routeId)
    .eq("tenantId", tenant)
    .eq("requestStatus", "pending")
    .select("id");
  throwOnDbError(error, "cancel inbound route request");
  const rows = Array.isArray(data) ? data : [];
  if (rows.length === 0) return { ok: false, reason: "not_pending" };
  return { ok: true };
}

/**
 * Deletes the company's pending Resend Receiving requests (disconnect uses this). Approved
 * routes are left alone. Returns how many requests were removed.
 */
export async function cancelPendingResendRequests(tenantId: string, client?: EmailDb): Promise<number> {
  const tenant = requireTenant(tenantId);
  const { data, error } = await resolveDb(client)
    .from(TABLE)
    .delete()
    .eq("tenantId", tenant)
    .eq("requestStatus", "pending")
    .in("channel", ["resend_org", "resend_shared"])
    .select("id");
  throwOnDbError(error, "cancel pending resend receiving requests");
  return Array.isArray(data) ? data.length : 0;
}

export function createInboundRouteStore(client?: EmailDb): InboundRouteStore {
  const db = () => resolveDb(client);

  return {
    /**
     * Cross-tenant lookup by address: inbound mail arrives without a tenant, so this
     * is the one read that cannot be tenant-scoped. Only approved and active routes match.
     */
    async findApprovedRouteForAddress(address) {
      const normalized = normalizeRouteAddress(address);
      if (!normalized) return null;
      const { data, error } = await db()
        .from(TABLE)
        .select("tenantId, channel")
        .ilike("address", escapeLike(normalized))
        .eq("requestStatus", "approved")
        .eq("active", true)
        .limit(1);
      throwOnDbError(error, "find approved inbound route");
      const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
      const row = rows[0];
      if (!row) return null;
      return { tenantId: asText(row.tenantId), channel: asText(row.channel) };
    },

    /** Tenant-scoped read of the company's approved Resend Receiving channel. */
    async approvedResendChannelForTenant(tenantId) {
      const tenant = requireTenant(tenantId);
      const { data, error } = await db()
        .from(TABLE)
        .select("channel")
        .eq("tenantId", tenant)
        .eq("requestStatus", "approved")
        .eq("active", true)
        .in("channel", ["resend_org", "resend_shared"]);
      throwOnDbError(error, "find approved resend channel");
      const rows = Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : [];
      const channels = rows.map((row) => asText(row.channel));
      if (channels.includes("resend_org")) return "resend_org";
      if (channels.includes("resend_shared")) return "resend_shared";
      return null;
    },
  };
}
