/**
 * Delivery confirmation flow rules: when the code block is waiting, which mode
 * the block shows, the wrong-inbox rules and the six-digit auto-submit decision.
 *
 * Pure functions (no React, no I/O) so the components and the tests share one rule set.
 * Server state is the authority; the cooldown and these modes only shape the UI.
 */

import { isPlatformRouteKey } from "@/lib/email-center/delivery-inbox";
import type { DeliveryInboxRule, OrgRouteView } from "./view-model";
import { DELIVERY_CODE_PATTERN, deliveryInboxRule, supportsDeliveryConfirmation } from "./view-model";

type FlowRoute = Pick<OrgRouteView, "connectionKey" | "health" | "diagnosticStages">;

/**
 * True when the delivery stage is waiting for the user: the run is active
 * (health verifying) and the delivery stage is running. A pending stage that has
 * not been reached yet does not count, and neither does an expired run.
 */
export function deliveryStageWaiting(route: FlowRoute | null): boolean {
  if (!route) return false;
  if (!supportsDeliveryConfirmation(route.connectionKey)) return false;
  if (route.health !== "verifying") return false;
  return route.diagnosticStages.some((stage) => stage.id === "delivery_confirmation" && stage.status === "running");
}

/** The delivery stage message the loader sends, or null. Stage messages are optional until the loader forwards them. */
export function deliveryStageMessage(route: Pick<OrgRouteView, "diagnosticStages"> | null): string | null {
  const stage = route?.diagnosticStages.find((item) => item.id === "delivery_confirmation");
  const message = stage?.message?.trim();
  return message ? message : null;
}

/**
 * What the delivery block shows.
 * - draft: not waiting. The inbox is a draft that Save draft or Verify saves.
 * - enterInbox: waiting, and no inbox is saved yet. The user enters one, then sends the code.
 * - check: waiting with a saved inbox. Guidance, the code input and Resend.
 * - change: waiting, and the user chose "Wrong inbox?". Field, Keep current inbox, Send code.
 */
export type DeliveryBlockMode = "draft" | "enterInbox" | "check" | "change";

export function deliveryBlockMode(input: { waiting: boolean; savedInbox: string; inboxEditing: boolean }): DeliveryBlockMode {
  if (!input.waiting) return "draft";
  if (!input.savedInbox.trim()) return "enterInbox";
  return input.inboxEditing ? "change" : "check";
}

/**
 * The delivery block renders for a configured route that supports delivery confirmation.
 * Gmail send is not one: its OAuth grant is ready on connect, so it has no code step.
 */
export function deliveryBlockVisible(route: FlowRoute | null): boolean {
  if (!route || !supportsDeliveryConfirmation(route.connectionKey)) return false;
  if (route.health === "not_configured") return false;
  return true;
}

/**
 * The "Wrong inbox? Change mailbox" link is shown for custom SMTP (smtp_send, which
 * also carries the Outlook and Hostinger tabs). The legacy outlook_send row keeps
 * the link hidden, as it was before Outlook became an SMTP tab.
 */
export function wrongInboxChangeAllowed(connectionKey: string): boolean {
  // Platform routes mail the code to their own From address, so there is no inbox to change.
  return connectionKey !== "outlook_send" && !isPlatformRouteKey(connectionKey);
}

export type NewInboxProblemKey = Extract<DeliveryInboxRule, { ok: false }>["reasonKey"];

/**
 * Rule for an inbox the user is about to send a code to.
 * A new address must be a custom-domain address (public mail services are refused).
 * The current inbox stays valid even when it is public, because for Gmail send the
 * current inbox is a Gmail address. Returns the i18n key of the problem, or null.
 */
export function newInboxProblem(draft: string, savedInbox: string): NewInboxProblemKey | null {
  const next = draft.trim().toLowerCase();
  if (!next) return "emailOrg.delivery.required";
  if (next === savedInbox.trim().toLowerCase()) return null;
  const rule = deliveryInboxRule(next);
  return rule.ok ? null : rule.reasonKey;
}

/**
 * The inbox to save with the send. Only a changed inbox is saved; undefined means
 * the server keeps the stored inbox (Keep current inbox and plain resends never save).
 */
export function inboxToPersist(draft: string, savedInbox: string): string | undefined {
  const next = draft.trim().toLowerCase();
  if (!next || next === savedInbox.trim().toLowerCase()) return undefined;
  return next;
}

/**
 * Resend code (Resend send only) submits when the sixth digit is entered. It does
 * not submit while the block is not in check mode, while a request is busy, or for
 * a code that was already submitted (a wrong code is not resubmitted until the digits change).
 */
export function codeAutoSubmitDecision(input: {
  autoSubmit: boolean;
  mode: DeliveryBlockMode;
  busy: boolean;
  code: string;
  lastSubmitted: string;
}): boolean {
  if (!DELIVERY_CODE_PATTERN.test(input.code)) return false;
  if (!input.autoSubmit || input.mode !== "check" || input.busy) return false;
  return input.code !== input.lastSubmitted;
}
