/**
 * Row-level helpers shared by the Sending and Receiving sections: which actions a route
 * row offers, the disconnect confirm copy, and the diagnostics props a row passes on.
 * Pure functions only, so the section wiring can be tested without rendering.
 */

import type { RouteDiagnosticsProps } from "./diagnostic-panel";
import { isSmtpInstanceKey } from "@/lib/email-center/diagnostics/stages";
import { routeActionFlags, type OrgRouteView } from "./view-model";

/** Translation keys for one disconnect confirm. The title and description carry no parameters. */
export type DisconnectCopyKeys = {
  titleKey: string;
  descriptionKey: string;
  confirmKey: string;
};

/**
 * Disconnect copy for the routes that use the generic confirm. Gmail send and Gmail mailbox use
 * GmailSendDisconnectConfirm (it names the account), and IMAP mailboxes use the remove copy.
 * Adapted from salesflow's disconnect confirm: name the route, then say what stops.
 */
const DISCONNECT_COPY: Readonly<Record<string, Omit<DisconnectCopyKeys, "confirmKey">>> = {
  resend_send: {
    titleKey: "emailOrg.disconnect.resend_send.title",
    descriptionKey: "emailOrg.disconnect.resend_send.description",
  },
  smtp_send: {
    titleKey: "emailOrg.disconnect.smtp_send.title",
    descriptionKey: "emailOrg.disconnect.smtp_send.description",
  },
  outlook_send: {
    titleKey: "emailOrg.disconnect.outlook_send.title",
    descriptionKey: "emailOrg.disconnect.outlook_send.description",
  },
  resend_receiving: {
    titleKey: "emailOrg.disconnect.resend_receiving.title",
    descriptionKey: "emailOrg.disconnect.resend_receiving.description",
  },
};

/** Keys whose disconnect uses the Gmail confirm, which names the Google account. */
export const GMAIL_DISCONNECT_KEYS: ReadonlySet<string> = new Set(["gmail_send", "gmail_mailbox"]);

/**
 * Confirm copy for a disconnect, or null when the route has its own confirm. An incomplete
 * Resend Receiving setup (no approved request yet) reads as clearing the setup, not disconnecting.
 */
export function disconnectCopyKeys(
  connectionKey: string,
  options: { incompleteResendSetup?: boolean } = {},
): DisconnectCopyKeys | null {
  if (connectionKey === "resend_receiving" && options.incompleteResendSetup) {
    return {
      titleKey: "emailOrg.disconnect.cancelSetup.title",
      descriptionKey: "emailOrg.disconnect.cancelSetup.description",
      confirmKey: "emailOrg.receiving.resend.cancelSetup",
    };
  }
  // Every SMTP send mailbox has the same copy as the SMTP route, so its Remove and Disconnect confirms open.
  const copy = DISCONNECT_COPY[connectionKey] ?? (isSmtpInstanceKey(connectionKey) ? DISCONNECT_COPY.smtp_send : undefined);
  return copy ? { ...copy, confirmKey: "emailOrg.common.disconnect" } : null;
}

/**
 * Whether a row shows Disconnect. Only keys the server can disconnect, only for a route
 * that has something to clear, and never when the user is read-only.
 */
export function canShowDisconnect(connectionKey: string, route: OrgRouteView | null, readOnly: boolean): boolean {
  if (readOnly || route === null) return false;
  if (route.health === "not_configured") return false;
  return routeActionFlags(connectionKey).canDisconnect;
}

/** Whether a row shows Remove. IMAP mailboxes only (server: removing the mailbox record). */
export function canShowRemove(connectionKey: string, readOnly: boolean): boolean {
  return !readOnly && routeActionFlags(connectionKey).canRemove;
}

/**
 * Diagnostics props for a route row. Rows with no route pass nothing (undefined). Repair is
 * passed only when the user can act; the panel shows it only for blocked or needs-verification routes.
 */
export function routeDiagnostics(
  route: OrgRouteView | null,
  options: { readOnly: boolean; onRepair: () => void },
): RouteDiagnosticsProps | undefined {
  if (route === null) return undefined;
  return {
    stages: route.diagnosticStages,
    failureCode: route.failureCode,
    health: route.health,
    onRepair: options.readOnly ? undefined : options.onRepair,
  };
}
