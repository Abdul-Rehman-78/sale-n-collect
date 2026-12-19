/**
 * Connection health presentation and next-step rules. PURE.
 *
 * The labels are i18n keys. Components pass them to t(). Health values come from
 * contracts.ts and the transitions from engine/readiness.ts.
 */

import type { ConnectionCapability, ConnectionHealth } from "@/lib/email-center/contracts";
import type { MessageKey } from "@/lib/i18n/message-keys";

export type HealthTone = "success" | "warning" | "danger" | "muted";

export function healthTone(health: ConnectionHealth): HealthTone {
  switch (health) {
    case "ready":
      return "success";
    case "degraded":
    case "verifying":
    case "pending_approval":
    case "needs_verification":
      return "warning";
    case "blocked":
    case "expired":
      return "danger";
    case "not_configured":
      return "muted";
  }
}

export function healthLabelKey(health: ConnectionHealth): MessageKey {
  switch (health) {
    case "not_configured":
      return "emailSuper.health.not_configured";
    case "needs_verification":
      return "emailSuper.health.needs_verification";
    case "verifying":
      return "emailSuper.health.verifying";
    case "ready":
      return "emailSuper.health.ready";
    case "pending_approval":
      return "emailSuper.health.pending_approval";
    case "degraded":
      return "emailSuper.health.degraded";
    case "blocked":
      return "emailSuper.health.blocked";
    case "expired":
      return "emailSuper.health.expired";
  }
}

/** The one action a route row offers next. none = nothing to do until the system moves on. */
export type PrimaryRouteAction = "save_draft" | "verify" | "activate" | "pause" | "none";

export function primaryRouteAction(row: {
  health: ConnectionHealth;
  active: boolean;
  capabilities: readonly ConnectionCapability[];
}): PrimaryRouteAction {
  const isSend = row.capabilities.includes("send");
  if (row.health === "ready") {
    if (row.active) return isSend ? "pause" : "none";
    return "activate";
  }
  switch (row.health) {
    case "needs_verification":
    case "degraded":
      return "verify";
    case "not_configured":
    case "blocked":
    case "expired":
      return "save_draft";
    case "verifying":
    case "pending_approval":
      return "none";
  }
}

/** Company or platform organization needs attention: an active send route is not ready, or enforce is unconfirmed. */
export function orgNeedsAttention(input: {
  activeSendHealth: ConnectionHealth | null;
  enforceUnconfirmed: boolean;
}): boolean {
  if (input.enforceUnconfirmed) return true;
  return input.activeSendHealth !== null && input.activeSendHealth !== "ready";
}

/** Attention tile: pending inbound requests plus organizations needing attention. */
export function attentionTotal(pendingRequests: number, orgsNeedingAttention: number): number {
  return Math.max(0, pendingRequests) + Math.max(0, orgsNeedingAttention);
}
