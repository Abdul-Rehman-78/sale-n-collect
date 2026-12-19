/**
 * Rules for the superadmin inline setup panel. PURE: no React, no I/O.
 *
 * Activate is allowed only for a verified route that is not already active, and the panel
 * says why when it is not. Save and verify runs verification only after a successful save.
 */

import type { ConnectionHealth } from "@/lib/email-center/contracts";

export type SetupActivation = {
  canActivate: boolean;
  /** Show the reason under the footer (the route is not active and cannot be activated yet). */
  showReason: boolean;
};

export function setupActivation(input: { health: ConnectionHealth; active: boolean }): SetupActivation {
  const canActivate = input.health === "ready" && !input.active;
  return { canActivate, showReason: !input.active && !canActivate };
}

/**
 * Save and verify as one action. The verify step never runs when the save is refused, so a
 * bad draft is not sent to the provider. Returns both results; `verified` is null when skipped.
 */
export async function saveAndVerify<S extends { ok: boolean }, V extends { ok: boolean }>(
  save: () => Promise<S>,
  verify: () => Promise<V>,
): Promise<{ saved: S; verified: V | null }> {
  const saved = await save();
  if (!saved.ok) return { saved, verified: null };
  const verified = await verify();
  return { saved, verified };
}
