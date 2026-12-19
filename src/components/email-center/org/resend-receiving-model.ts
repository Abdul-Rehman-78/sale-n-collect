/**
 * Pure rules for the Resend Receiving setup (request, pending approval, webhook step,
 * done). No I/O and no React, so the component and the tests share one derivation.
 * Functions return i18n keys; the component calls t().
 */

import type { ConnectionHealth, DiagnosticStage } from "@/lib/email-center/contracts";
import type { InboundRouteChannel } from "@/lib/email-center/store/inbound-route-store";

import {
  failureMessageFor,
  resendInboundWebhookUrl,
  webhookUrl,
  type OrgDiagnosticStage,
  type ResendReceivingStage,
} from "./view-model";

/** Channels a Resend Receiving request can use. */
export type ReceivingChannel = "resend_org" | "resend_shared";

/** Shared endpoint (platform receiving secret) and org endpoint (that company's secret). */
export const SHARED_RESEND_INBOUND_PATH = "/api/webhooks/resend-inbound";

/**
 * The webhook URL to paste into Resend Receiving for a route's channel:
 * - resend_shared: POST {origin}/api/webhooks/resend-inbound (verified with the platform receiving secret)
 * - resend_org:    POST {origin}/api/webhooks/resend-inbound/{tenantId} (verified with that company's secret)
 */
export function resendReceivingWebhookUrl(channel: InboundRouteChannel | ReceivingChannel, origin: string, tenantId: string): string {
  if (channel === "resend_shared") return webhookUrl(origin, SHARED_RESEND_INBOUND_PATH);
  return resendInboundWebhookUrl(origin, tenantId);
}

/**
 * The company's Receiving API key and webhook signing secret are asked for on the org channel
 * only. A shared route verifies with the platform receiving key and secret, so the company is
 * not asked for them.
 */
export function receivingCredentialFieldsShown(channel: InboundRouteChannel | ReceivingChannel | null): boolean {
  return channel !== "resend_shared";
}

/** Copy key for the approved step: the org copy names the org URL, the shared copy the shared URL. */
export function approvedCopyKey(channel: InboundRouteChannel | ReceivingChannel): string {
  return channel === "resend_shared" ? "emailOrg.receiving.resend.sharedCopy" : "emailOrg.receiving.resend.approvedCopy";
}

/** Label keys for the URL row, by channel. */
export function webhookUrlLabelKey(channel: InboundRouteChannel | ReceivingChannel): string {
  return channel === "resend_shared" ? "emailOrg.receiving.resend.sharedWebhookUrl" : "emailOrg.receiving.resend.orgWebhookUrl";
}

/** Channel option labels under "Advanced". Organization is the default. */
export const RECEIVING_CHANNEL_LABEL_KEYS: Record<ReceivingChannel, string> = {
  resend_org: "emailOrg.receiving.resend.channelOrganization",
  resend_shared: "emailOrg.receiving.resend.channelShared",
};

/** Only a pending request can be cancelled, and only by someone who can write the setup. */
export function canCancelReceivingRequest(stage: ResendReceivingStage, readOnly: boolean): boolean {
  return stage === "pending" && !readOnly;
}

/**
 * Done = the route is approved and active and the receiving connection is ready
 * (the signed inbound webhook was observed). A verified-only connection is not done.
 */
export function receivingSetupDone(input: { approved: boolean; routeActive: boolean; health: ConnectionHealth | null }): boolean {
  return input.approved && input.routeActive && input.health === "ready";
}

export function webhookObservationStage(stages: readonly OrgDiagnosticStage[]): OrgDiagnosticStage | null {
  return stages.find((stage) => stage.id === "webhook_observation") ?? null;
}

/**
 * The run expired while the webhook was still awaited. The server marks the waiting
 * stage failed and drops the connection back to needs_verification.
 */
export function webhookTimedOut(health: ConnectionHealth | null, stage: Pick<DiagnosticStage, "status"> | null): boolean {
  return health === "needs_verification" && stage?.status === "failed";
}

/** Failure copy keys for the codes the webhook step can report. Other codes use the shared copy. */
export function receivingFailureKey(code: string): string | null {
  if (code === "WEBHOOK_SECRET_INVALID") return "emailOrg.receiving.resend.errSecretInvalid";
  if (code === "WEBHOOK_NOT_OBSERVED") return "emailOrg.receiving.resend.errNotObserved";
  return null;
}

/** Plain-English failure text for a route's failure code, or null when there is none. */
export function receivingFailureText(code: string): { key: string } | { text: string } | null {
  if (!code) return null;
  const key = receivingFailureKey(code);
  if (key) return { key };
  const text = failureMessageFor(code);
  return text ? { text } : null;
}

/**
 * The approval step starts the observation. On entry the check runs once to read the
 * state, but only when there are stored credentials and a run can be resumed or started.
 * A timed-out run is not restarted silently: the user sees the timeout and chooses.
 */
export function shouldVerifyOnEntry(input: {
  approved: boolean;
  readOnly: boolean;
  hasStoredCredentials: boolean;
  health: ConnectionHealth | null;
  timedOut: boolean;
  done: boolean;
}): boolean {
  if (!input.approved || input.readOnly || !input.hasStoredCredentials || input.done || input.timedOut) return false;
  return input.health === "needs_verification" || input.health === "verifying";
}

/** Shown while the webhook is awaited: the stage's own waiting instruction, else the generic line. */
export function waitingWebhookCopy(input: {
  health: ConnectionHealth | null;
  stage: Pick<OrgDiagnosticStage, "status" | "message"> | null;
}): { message: string | null; key: string | null } | null {
  const waiting = input.stage?.status === "running" || input.health === "verifying";
  if (!waiting) return null;
  const message = input.stage?.message?.trim() ? input.stage.message.trim() : null;
  return message ? { message, key: null } : { message: null, key: "emailOrg.receiving.resend.waitingWebhook" };
}

export type ReceivingValidation =
  | { ok: true }
  | { ok: false; messageKey: "emailOrg.receiving.resend.keyRequired" | "emailOrg.receiving.resend.secretRequired" };

/**
 * A replace choice needs a value. A kept secret never needs one. The API key is
 * checked first so the message names the first missing field.
 */
export function validateReceivingSecrets(input: {
  keyReplace: boolean;
  key: string;
  secretReplace: boolean;
  secret: string;
}): ReceivingValidation {
  if (input.keyReplace && !input.key.trim()) return { ok: false, messageKey: "emailOrg.receiving.resend.keyRequired" };
  if (input.secretReplace && !input.secret.trim()) return { ok: false, messageKey: "emailOrg.receiving.resend.secretRequired" };
  return { ok: true };
}

/** The setup steps, in the order they are walked: keys, key check, address request, approval, webhook. */
export type ReceivingSetupStep = "credentials" | "verify" | "request" | "pending" | "webhook" | "checking" | "done";

/** Failure codes that mean the saved keys must be entered again. */
const CREDENTIAL_REPAIR_CODES: readonly string[] = [
  "AUTH_REJECTED",
  "AUTH_EXPIRED",
  "WEBHOOK_SECRET_INVALID",
  "RECEIVING_CREDENTIAL_MISSING",
];

/** The keys are asked for when none are saved, when the connection is blocked or expired, or when a check rejected them. */
export function receivingNeedsCredentials(input: {
  hasStoredKey: boolean;
  health: ConnectionHealth | null;
  failureCode: string;
}): boolean {
  if (!input.hasStoredKey || input.health === null || input.health === "not_configured") return true;
  if (input.health === "blocked" || input.health === "expired") return true;
  return CREDENTIAL_REPAIR_CODES.includes(input.failureCode);
}

/** True once the key check passed on the keys saved now. A save clears the stored stages, so a changed key has to pass again. */
export function receivingCredentialCheckPassed(stages: readonly Pick<OrgDiagnosticStage, "id" | "status">[]): boolean {
  return stages.some((stage) => stage.id === "receiving_credential" && stage.status === "passed");
}

/**
 * Which step the dialog shows. Same order as salesflow's receive setup: a finished route is
 * done; a pending request waits; an approved route runs the webhook step; otherwise the keys
 * come first, then the key check, then the address request.
 */
export function receivingSetupStep(input: {
  stage: "none" | "pending" | "approved" | "rejected" | "revoked";
  /** receivingSetupDone(): approved, active and the webhook observed. */
  done: boolean;
  health: ConnectionHealth | null;
  hasStoredKey: boolean;
  failureCode: string;
  credentialCheckPassed: boolean;
}): ReceivingSetupStep {
  if (input.done) return "done";
  if (input.stage === "pending") return "pending";
  if (input.stage === "approved") return "webhook";
  if (input.health === "verifying") return "checking";
  if (receivingNeedsCredentials(input)) return "credentials";
  if (input.health === "needs_verification" && !input.credentialCheckPassed) return "verify";
  return "request";
}

/** The three steps shown as the progress indicator. Verify belongs to the keys step. */
export function receivingProgressIndex(step: ReceivingSetupStep): 0 | 1 | 2 | 3 {
  switch (step) {
    case "credentials":
    case "verify":
    case "checking":
      return 0;
    case "request":
    case "pending":
      return 1;
    case "webhook":
      return 2;
    case "done":
      return 3;
  }
}
