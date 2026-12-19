/**
 * View model for the Test Emails picker. Pure: no server imports, so the
 * dialog and its tests share the same rules.
 */

import type { SendTestReason, SendTestRoute } from "@/actions/email-center/send-test";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The recipient error to show, or null when the address is usable. */
export function recipientError(value: string): "required" | "invalid" | null {
  const address = value.trim();
  if (!address) return "required";
  if (!EMAIL_PATTERN.test(address) || address.length > 254) return "invalid";
  return null;
}

/** Only ready routes are listed. Callers pass the server list; this keeps the rule in one place. */
export function readyRoutes(routes: readonly SendTestRoute[]): SendTestRoute[] {
  return routes.filter((route) => route.health === "ready");
}

/**
 * A route can be tested when it is ready and has a From address. The active route is not
 * required: the server sends a test through the route the user picks.
 */
export function isSelectableRoute(route: SendTestRoute): boolean {
  return route.health === "ready" && route.from.trim() !== "";
}

/** The default selection: the active route when it can be tested, else the first testable route. */
export function defaultRouteKey(routes: readonly SendTestRoute[]): string {
  const selectable = readyRoutes(routes).filter(isSelectableRoute);
  return (selectable.find((route) => route.active) ?? selectable[0])?.connectionKey ?? "";
}

/**
 * i18n key for a route's provider label. Company routes use the org copy and
 * platform routes the superadmin copy, so one picker works on both surfaces.
 */
export function routeLabelKey(connectionKey: string): string | null {
  switch (connectionKey) {
    case "resend_send":
      return "emailOrg.sending.resend.title";
    case "smtp_send":
      return "emailOrg.sending.smtp.title";
    case "outlook_send":
      return "emailOrg.sending.outlook.title";
    case "gmail_send":
      return "emailOrg.sending.gmail.title";
    case "managed_send":
      return "emailOrg.sending.managed.title";
    case "platform_resend_send":
      return "emailSuper.route.resend_send";
    case "platform_smtp_send":
      return "emailSuper.route.smtp_send";
    default:
      return null;
  }
}

/** i18n key for a refused send. A send_failed reason carries its own message instead. */
export function reasonKey(reason: SendTestReason): string {
  switch (reason) {
    case "invalid_email":
      return "emailOrg.common.invalidEmail";
    case "route_not_send":
      return "emailOrg.testSend.reason.routeNotSend";
    case "route_not_ready":
      return "emailOrg.testSend.reason.routeNotReady";
    case "denied":
      return "emailOrg.common.noAccess";
    case "no_company":
    case "send_failed":
      return "emailOrg.common.error";
  }
}

/** Whether Send may run: a selectable route, a valid recipient, and no send in progress. */
export function canSubmitTest(input: {
  routes: readonly SendTestRoute[];
  connectionKey: string;
  to: string;
  busy: boolean;
}): boolean {
  if (input.busy) return false;
  if (recipientError(input.to) !== null) return false;
  const chosen = readyRoutes(input.routes).find((route) => route.connectionKey === input.connectionKey);
  return chosen !== undefined && isSelectableRoute(chosen);
}
