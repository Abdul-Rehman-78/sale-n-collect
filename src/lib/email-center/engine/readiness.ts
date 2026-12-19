/**
 * Connection health transitions. Pure logic, no I/O.
 *
 * Ported from salesflow org-email-readiness.ts. Salesflow drives transitions
 * with events; this module exposes the resulting state graph directly so the
 * store and UI can validate a proposed health change with canTransition().
 */

import {
  type ConnectionCapability,
  type ConnectionHealth,
  type ConnectionStateRow,
} from "../contracts";

/**
 * Explicit edges. `not_configured` is reachable from every other state
 * (disconnect), so it is handled in canTransition() instead of listed here.
 *
 * not_configured      -> needs_verification (credentials saved)
 * needs_verification  -> verifying (verification started)
 * verifying           -> ready (verification succeeded)
 *                     -> needs_verification (verification failed / diagnostic expired)
 *                     -> blocked (auth rejected, scope missing, domain unverified)
 *                     -> pending_approval (route waiting for admin approval)
 * ready               -> degraded (transient failure)
 *                     -> blocked (auth expired/rejected, scope missing, route revoked)
 *                     -> needs_verification (credentials replaced)
 * degraded            -> ready (recovered)
 *                     -> blocked (auth or scope failure)
 *                     -> verifying (re-verification started)
 *                     -> needs_verification (credentials replaced)
 * pending_approval    -> ready (approved) | blocked (rejected or revoked)
 * blocked, expired    -> needs_verification (reconnected)
 */
const EXPLICIT_TRANSITIONS: Record<ConnectionHealth, readonly ConnectionHealth[]> = {
  not_configured: ["needs_verification"],
  needs_verification: ["verifying"],
  verifying: ["ready", "needs_verification", "blocked", "pending_approval"],
  ready: ["degraded", "blocked", "needs_verification"],
  degraded: ["ready", "blocked", "verifying", "needs_verification"],
  pending_approval: ["ready", "blocked"],
  blocked: ["needs_verification"],
  expired: ["needs_verification"],
};

export class InvalidConnectionTransitionError extends Error {
  constructor(
    readonly from: ConnectionHealth,
    readonly to: ConnectionHealth,
  ) {
    super(`Invalid connection health transition: ${from} -> ${to}`);
    this.name = "InvalidConnectionTransitionError";
  }
}

/** True when the health may move from `from` to `to`. Same-state moves are not transitions. */
export function canTransition(from: ConnectionHealth, to: ConnectionHealth): boolean {
  if (from === to) return false;
  if (to === "not_configured") return true;
  return EXPLICIT_TRANSITIONS[from].includes(to);
}

/** Throws InvalidConnectionTransitionError when the move is not allowed. */
export function assertTransition(from: ConnectionHealth, to: ConnectionHealth): ConnectionHealth {
  if (!canTransition(from, to)) {
    throw new InvalidConnectionTransitionError(from, to);
  }
  return to;
}

type SendCandidate = Pick<ConnectionStateRow, "connectionKey" | "capabilities" | "active">;

function isSendRow(row: { capabilities: readonly ConnectionCapability[] }): boolean {
  return row.capabilities.includes("send");
}

/**
 * The single active send route for a tenant, or null.
 * Returns null when no send row is active, and also when more than one is
 * active (an invariant violation; the caller should surface it, not guess).
 */
export function deriveActiveSendRoute(states: readonly SendCandidate[]): string | null {
  const active = states.filter((row) => isSendRow(row) && row.active);
  if (active.length !== 1) return null;
  return active[0]!.connectionKey;
}

/**
 * True when the company has turned on a send route of its own (ready or not). Without one,
 * manual and automation mail goes out through JadeedX-managed sending (resolve-route
 * managedFallbackRoute uses the same rule).
 */
export function hasActiveCompanySendRoute(
  states: ReadonlyArray<Pick<ConnectionStateRow, "tenantId" | "capabilities" | "active">>,
  tenantId: string,
): boolean {
  return states.some((row) => row.tenantId === tenantId && row.active && isSendRow(row));
}

/** A send route can carry mail only when it is the active one and healthy. */
export function isReadyForSend(
  row: Pick<ConnectionStateRow, "capabilities" | "active" | "health">,
): boolean {
  return isSendRow(row) && row.active && row.health === "ready";
}

/**
 * When no send route is active yet, pick the one ready send row, but only if
 * exactly one exists. Port of salesflow pickImplicitActiveSendConnectionKey.
 * The caller decides whether to persist the activation.
 */
export function pickImplicitActiveSendRoute(
  states: ReadonlyArray<Pick<ConnectionStateRow, "connectionKey" | "capabilities" | "active" | "health">>,
): string | null {
  const sendRows = states.filter(isSendRow);
  if (sendRows.some((row) => row.active)) return null;
  const ready = sendRows.filter((row) => row.health === "ready");
  return ready.length === 1 ? ready[0]!.connectionKey : null;
}
