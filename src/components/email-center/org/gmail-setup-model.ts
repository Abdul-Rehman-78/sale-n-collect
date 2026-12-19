/**
 * Pure rules for the Gmail send and Gmail mailbox setup panels. No React, no I/O.
 */

import type { ConnectionHealth } from "@/lib/email-center/contracts";

/** Failure codes that mean the Google grant no longer sends or reads mail. */
const GMAIL_AUTH_FAILURE_CODES: ReadonlySet<string> = new Set(["AUTH_REJECTED", "AUTH_EXPIRED", "SCOPE_MISSING"]);

/** Reconnect is offered when the send authorization failed (blocked health or a grant failure code). */
export function gmailNeedsReconnect(input: { health: ConnectionHealth | null; failureCode: string }): boolean {
  if (input.health === "blocked") return true;
  return GMAIL_AUTH_FAILURE_CODES.has(input.failureCode);
}

/** Reconnect and Remove apply once the mailbox route has been saved by a connection. */
export function gmailMailboxConfigured(health: ConnectionHealth | null): boolean {
  return health !== null && health !== "not_configured";
}
