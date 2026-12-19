/**
 * Which inbox receives a route's six-digit delivery code. PURE: no I/O, so the server
 * and the client components share one rule.
 */

import { PLATFORM_CONNECTION_KEYS } from "./contracts";

export function isPlatformRouteKey(connectionKey: string): boolean {
  return (PLATFORM_CONNECTION_KEYS as readonly string[]).includes(connectionKey);
}

/**
 * The inbox for the delivery code. A platform route mails the code to its own From address
 * (no inbox is typed); it falls back to the saved inbox only when no From address is stored.
 * Every other route uses the inbox saved on the route.
 */
export function codeInboxFor(state: {
  connectionKey: string;
  deliveryInboxEmail: string;
  outboundIdentityEmail: string;
}): string {
  const saved = state.deliveryInboxEmail.trim();
  if (!isPlatformRouteKey(state.connectionKey)) return saved;
  return state.outboundIdentityEmail.trim() || saved;
}
