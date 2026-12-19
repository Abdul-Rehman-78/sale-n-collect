import { readEnvResendApiKeys, type EnvBag } from "./engine/resolve-route";

/**
 * JadeedX-managed sending is available when the platform Resend row is enabled with keys, or the
 * RESEND_API_KEY env fallback exists. This matches the gateway's managed fallback in resolveRoute.
 */
export function managedRouteAvailable(
  platformViews: ReadonlyArray<{ provider: string; enabled: boolean; hasApiKeys?: boolean }>,
  env: EnvBag,
): boolean {
  const platformResend = platformViews.find((view) => view.provider === "resend");
  return (platformResend?.enabled === true && platformResend.hasApiKeys === true) || readEnvResendApiKeys(env).length > 0;
}

/**
 * A company sends through JadeedX-managed sending when the route is available and the company has
 * no active send route of its own.
 */
export function managedSendInUse(
  connections: ReadonlyArray<{ active: boolean; capabilities: readonly string[] }>,
  managedAvailable: boolean,
): boolean {
  return managedAvailable && !connections.some((row) => row.active && row.capabilities.includes("send"));
}
