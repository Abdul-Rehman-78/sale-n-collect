/**
 * Platform send and receiving routes: keys, capabilities, and the row written when a
 * platform draft is saved. PURE.
 *
 * Platform rows use tenantId "platform". Lifecycle actions (verify, activate, pause,
 * test) go through workstream K's connection service, which accepts the platform
 * tenant. Platform credentials are saved from this screen, because K's draft save
 * refuses platform routes.
 */

import {
  PLATFORM_CONNECTION_KEYS,
  type ConnectionCapability,
  type ConnectionStateRow,
  type PlatformConnectionKey,
} from "@/lib/email-center/contracts";

export type PlatformProviderName = "resend" | "smtp" | "resend_receiving";

export const PLATFORM_CONNECTION_PROVIDER: Record<PlatformConnectionKey, PlatformProviderName> = {
  platform_resend_send: "resend",
  platform_smtp_send: "smtp",
  platform_resend_receiving: "resend_receiving",
};

export const PLATFORM_SEND_KEYS: readonly PlatformConnectionKey[] = ["platform_resend_send", "platform_smtp_send"];

export const RECEIVING_WEBHOOK_PATH = "/api/webhooks/resend-inbound";

export function isPlatformConnectionKey(value: unknown): value is PlatformConnectionKey {
  return typeof value === "string" && (PLATFORM_CONNECTION_KEYS as readonly string[]).includes(value);
}

export function isPlatformSendKey(key: string): boolean {
  return (PLATFORM_SEND_KEYS as readonly string[]).includes(key);
}

export function capabilitiesFor(key: PlatformConnectionKey): ConnectionCapability[] {
  return isPlatformSendKey(key) ? ["send"] : ["webhook_receive"];
}

/** Full inbound webhook URL for a site origin. The trailing slash of the origin is dropped. */
export function receivingWebhookUrl(origin: string): string {
  return `${origin.trim().replace(/\/+$/, "")}${RECEIVING_WEBHOOK_PATH}`;
}

/**
 * A connection state row for a platform route with no history yet, or the reset
 * that a credential draft applies (mirrors K's draft save: verification, stages and
 * delivery codes are cleared, and the route is not active until it is verified again).
 */
export function draftStateRow(
  base: ConnectionStateRow | null,
  key: PlatformConnectionKey,
  input: { actorEmail: string; now: string; fingerprint: string; fromEmail: string | null },
): ConnectionStateRow {
  const current: ConnectionStateRow = base ?? {
    tenantId: "platform",
    connectionKey: key,
    capabilities: capabilitiesFor(key),
    active: false,
    health: "not_configured",
    failureCode: "",
    failureMessage: "",
    credentialFingerprint: "",
    redactedIdentity: "",
    outboundIdentityEmail: "",
    outboundIdentityName: "",
    replyToEmail: "",
    outboundIdentityVerifiedAt: null,
    deliveryInboxEmail: "",
    currentDiagnosticToken: null,
    diagnosticStartedAt: null,
    diagnosticExpiresAt: null,
    deliveryCodeHash: "",
    deliveryCodeExpiresAt: null,
    diagnosticStages: [],
    lastVerifiedAt: null,
    updatedByEmail: input.actorEmail,
    updatedAt: input.now,
  };
  return {
    ...current,
    health: "needs_verification",
    failureCode: "",
    failureMessage: "",
    credentialFingerprint: input.fingerprint,
    outboundIdentityEmail: input.fromEmail ?? current.outboundIdentityEmail,
    outboundIdentityVerifiedAt: input.fromEmail !== null && input.fromEmail !== current.outboundIdentityEmail ? null : current.outboundIdentityVerifiedAt,
    currentDiagnosticToken: null,
    diagnosticStartedAt: null,
    diagnosticExpiresAt: null,
    deliveryCodeHash: "",
    deliveryCodeExpiresAt: null,
    diagnosticStages: [],
    updatedByEmail: input.actorEmail,
    updatedAt: input.now,
  };
}

/** Stable JSON text: object keys sorted at every depth, so equal payloads compare equal. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * True when a platform save changes only the From display name. Then the route keeps its
 * health, active flag and verification, and only the stored name changes. Any secret or
 * connection field change (including the sending address) resets the route as before.
 */
export function platformSaveKeepsRouteState(input: {
  current: Record<string, unknown>;
  next: Record<string, unknown>;
  fromEmailChanged: boolean;
}): boolean {
  if (input.fromEmailChanged) return false;
  const currentName = typeof input.current.fromName === "string" ? input.current.fromName.trim() : "";
  const nextName = typeof input.next.fromName === "string" ? input.next.fromName.trim() : "";
  if (currentName === nextName) return false;
  const strip = (payload: Record<string, unknown>) => {
    const rest = { ...payload };
    delete rest.fromName;
    return rest;
  };
  return stableJson(strip(input.current)) === stableJson(strip(input.next));
}
