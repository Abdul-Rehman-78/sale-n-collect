/**
 * Pure seat-allowance rules for company team members.
 *
 * Mirrors salesflow's teammate allowance: a plan sets the cap, a superadmin can override it,
 * and seats are reserved by pending invitations until they expire or are accepted.
 * Database reads live in team-seats-server.ts; this file has no I/O.
 */

/** Stored override state for a company: undefined = no row (use plan), null = unlimited, n = cap. */
export type TeamLimitOverride = number | null | undefined;

/** Resolve the effective team-member cap. `null` means unlimited. */
export function resolveTeamLimit(input: {
  override: TeamLimitOverride;
  planMaxTeamMembers: number | null | undefined;
}): number | null {
  if (input.override === null) return null;
  if (typeof input.override === "number") return input.override;
  return input.planMaxTeamMembers ?? null;
}

/** Seats in use: active admins and staff plus pending, unexpired invitations. */
export function countTeamSeats(input: { activeMembers: number; pendingInvites: number }): number {
  return Math.max(0, input.activeMembers) + Math.max(0, input.pendingInvites);
}

export const TEAM_ALLOWANCE_FULL_MESSAGE =
  "Your team allowance is full. Pending invites reserve seats until they expire or the member signs up. Upgrade the plan or contact Amekit Sales and Collect to raise the limit.";

export type SeatCheck =
  | { ok: true; used: number; limit: number | null }
  | { ok: false; code: "team_allowance_reached"; used: number; limit: number; message: string };

/** Whether `requested` more seats fit under the cap. Unlimited (`limit` null) always passes. */
export function checkSeatAvailable(input: {
  used: number;
  limit: number | null;
  requested?: number;
}): SeatCheck {
  const requested = Math.max(1, input.requested ?? 1);
  if (input.limit === null) return { ok: true, used: input.used, limit: null };
  if (input.used + requested <= input.limit) {
    return { ok: true, used: input.used, limit: input.limit };
  }
  return {
    ok: false,
    code: "team_allowance_reached",
    used: input.used,
    limit: input.limit,
    message: TEAM_ALLOWANCE_FULL_MESSAGE,
  };
}
