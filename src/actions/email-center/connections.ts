"use server";

/**
 * Server actions for email connections. Every action authorizes first, then
 * calls the connections service or the diagnostics run. Results are plain
 * objects with ok and message (for the org and superadmin screens), never
 * plaintext or ciphertext.
 *
 * Tenant rules: a company user acts only on their own company. A superadmin
 * may name a company or the platform tenant explicitly.
 */

import { isSuperadmin } from "@/lib/auth/roles";
import { requireSession } from "@/lib/auth/session";
import {
  activateRoute,
  createMailboxDraft,
  disconnectRoute,
  pauseRoute,
  saveConnectionDraft,
  sendTestEmail,
  type ConnectionDraftInput,
  type MailboxDraftInput,
  type SaveDraftResult,
  type ActivateRouteResult,
  type PauseRouteResult,
  type DisconnectRouteResult,
  type SendTestResult,
  type CreateMailboxResult,
  type ConnectionActor,
} from "@/lib/email-center/connections/service";
import { writeRefusal, type WriteRefusalCode } from "@/lib/email-center/connections/guards";
import { PLATFORM_TENANT_ID } from "@/lib/email-center/contracts";
import { confirmDeliveryCode, issueDeliveryCode } from "@/lib/email-center/diagnostics/delivery-code";
import type { ConfirmDeliveryCodeResult, IssueDeliveryCodeResult } from "@/lib/email-center/diagnostics/delivery-code";
import { startVerification, type StartVerificationResult } from "@/lib/email-center/diagnostics/run";
import { isSendConnectionKey } from "@/lib/email-center/diagnostics/stages";
import { createEmailCenterStores } from "@/lib/email-center/store";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { codeInboxFor } from "@/lib/email-center/delivery-inbox";
import { currentTenantId } from "@/lib/tenant-scope";

const SETTINGS_KEY = "settings.email.settings" as PermissionKey;
const SEND_KEY = "settings.email.send" as PermissionKey;

export type ConnectionActionDenied = {
  ok: false;
  status: "denied";
  code: WriteRefusalCode | "UNAUTHENTICATED";
  message: string;
};

export type ConnectionActionResult<T> = (T & { ok: boolean; message: string }) | ConnectionActionDenied;

type Scope = { tenantId: string; actor: ConnectionActor } | ConnectionActionDenied;

type ScopeOptions = { permission: PermissionKey; checkManagement: boolean };

/** Resolves the company and actor for one call, or a denial with a plain message. */
async function authorize(requestedTenant: unknown, options: ScopeOptions): Promise<Scope> {
  const user = await requireSession();
  const actor: ConnectionActor = { userId: user.id, email: user.email };
  const requested = typeof requestedTenant === "string" ? requestedTenant.trim() : "";

  if (isSuperadmin(user.role)) {
    const tenantId = requested || (await currentTenantId()) || "";
    const settings =
      tenantId && tenantId !== PLATFORM_TENANT_ID ? await createEmailCenterStores().settings.getCompanySettings(tenantId) : null;
    const refusal = writeRefusal({
      tenantId: tenantId || null,
      isSuperadminBypass: true,
      hasPermission: true,
      managementMode: settings?.managementMode ?? "admin_managed",
      checkManagement: options.checkManagement,
    });
    if (refusal) return { ok: false, status: "denied", code: refusal.code, message: refusal.message };
    return { tenantId, actor };
  }

  let permissions: Awaited<ReturnType<typeof requireSessionPermissions>>["permissions"];
  try {
    ({ permissions } = await requireSessionPermissions());
  } catch {
    return { ok: false, status: "denied", code: "UNAUTHENTICATED", message: "Sign in to continue." };
  }

  const own = await currentTenantId();
  if (requested && own && requested !== own) {
    return {
      ok: false,
      status: "denied",
      code: "NOT_PERMITTED",
      message: "You can only change email settings for your own company.",
    };
  }
  const settings = own ? await createEmailCenterStores().settings.getCompanySettings(own) : null;
  const refusal = writeRefusal({
    tenantId: own,
    isSuperadminBypass: false,
    hasPermission: hasPermission(options.permission, permissions),
    managementMode: settings?.managementMode ?? "admin_managed",
    checkManagement: options.checkManagement,
  });
  if (refusal) return { ok: false, status: "denied", code: refusal.code, message: refusal.message };
  return { tenantId: own ?? "", actor };
}

function isDenied(scope: Scope): scope is ConnectionActionDenied {
  return "status" in scope;
}

function keyOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function withOutcome<T extends object>(result: T, ok: boolean, successMessage: string): ConnectionActionResult<T> {
  const failure = (result as { message?: unknown }).message;
  return {
    ...result,
    ok,
    message: ok ? successMessage : typeof failure === "string" && failure ? failure : "The email action failed.",
  };
}

function startMessage(result: StartVerificationResult): string {
  switch (result.status) {
    case "verified":
      return "Verified. The connection is ready.";
    case "waiting":
      return result.message;
    default:
      return result.message;
  }
}

export type SaveConnectionDraftInput = ConnectionDraftInput & { tenantId?: string; connectionKey: string };

/** Saves credentials for one connection. Secrets go in encrypted and are never returned. */
export async function saveConnectionDraftAction(
  input: SaveConnectionDraftInput,
): Promise<ConnectionActionResult<SaveDraftResult>> {
  const scope = await authorize(input.tenantId, { permission: SETTINGS_KEY, checkManagement: true });
  if (isDenied(scope)) return scope;
  const draft: ConnectionDraftInput = { ...input };
  delete (draft as Partial<SaveConnectionDraftInput>).tenantId;
  delete (draft as Partial<SaveConnectionDraftInput>).connectionKey;
  const result = await saveConnectionDraft(scope.tenantId, keyOf(input.connectionKey), draft, scope.actor);
  return withOutcome(result, result.status === "saved", "Saved. Verify the connection to finish setup.");
}

/** Runs the verification stages for one connection. */
export async function verifyConnectionAction(input: {
  tenantId?: string;
  connectionKey: string;
}): Promise<ConnectionActionResult<StartVerificationResult>> {
  const scope = await authorize(input.tenantId, { permission: SETTINGS_KEY, checkManagement: true });
  if (isDenied(scope)) return scope;
  const result = await startVerification(scope.tenantId, keyOf(input.connectionKey), scope.actor);
  const ok = result.status === "verified" || result.status === "waiting";
  return { ...result, ok, message: startMessage(result) };
}

/** Checks the typed delivery code. A correct code passes the delivery stage. */
export async function deliveryConfirmAction(input: {
  tenantId?: string;
  connectionKey: string;
  code: string;
}): Promise<ConnectionActionResult<ConfirmDeliveryCodeResult>> {
  const scope = await authorize(input.tenantId, { permission: SETTINGS_KEY, checkManagement: true });
  if (isDenied(scope)) return scope;
  const connectionKey = keyOf(input.connectionKey);
  const result = await confirmDeliveryCode(scope.tenantId, connectionKey, typeof input.code === "string" ? input.code : "");
  if (result.status !== "confirmed" || result.ready) {
    return withOutcome(result, result.status === "confirmed", result.status === "confirmed" && result.ready ? "Delivery confirmed. The connection is ready." : "Delivery confirmed.");
  }
  // Stages after the code (Resend: From domain, checked against the confirmed inbox) run right away.
  const next = await startVerification(scope.tenantId, connectionKey, scope.actor);
  if (next.status === "verified") {
    return withOutcome({ status: "confirmed" as const, ready: true, connection: next.connection }, true, "Delivery confirmed. The connection is ready.");
  }
  if (next.status === "waiting") {
    return withOutcome({ status: "confirmed" as const, ready: false, connection: next.connection }, true, next.message);
  }
  if (next.status === "failed") {
    return withOutcome({ status: "refused" as const, code: next.failureCode, message: next.message }, false, next.message);
  }
  return withOutcome({ status: "refused" as const, code: next.code, message: next.message }, false, next.message);
}

/** Mails a delivery code. Uses the given inbox, or the one already saved for the connection. */
export async function resendDeliveryCodeAction(input: {
  tenantId?: string;
  connectionKey: string;
  deliveryInboxEmail?: string;
}): Promise<ConnectionActionResult<IssueDeliveryCodeResult>> {
  const scope = await authorize(input.tenantId, { permission: SETTINGS_KEY, checkManagement: true });
  if (isDenied(scope)) return scope;
  const connectionKey = keyOf(input.connectionKey);
  const typed = typeof input.deliveryInboxEmail === "string" ? input.deliveryInboxEmail.trim() : "";
  const state = typed ? null : await createEmailCenterStores().connections.getConnectionState(scope.tenantId, connectionKey);
  const inbox = typed || (state ? codeInboxFor(state) : "");
  if (!inbox) {
    return withOutcome(
      { status: "refused" as const, code: "DELIVERY_INBOX_INVALID" as const, message: "Enter a valid email address to receive the verification code." },
      false,
      "",
    );
  }
  const result = await issueDeliveryCode(scope.tenantId, connectionKey, inbox);
  return withOutcome(
    result,
    result.status === "sent",
    result.status === "sent" ? `Code sent to ${result.deliveryInboxEmail}.` : "",
  );
}

/** Makes a verified send route the active one. Pass replaceActive only after the user confirms replacement. */
export async function activateRouteAction(input: {
  tenantId?: string;
  connectionKey: string;
  replaceActive?: boolean;
}): Promise<ConnectionActionResult<ActivateRouteResult>> {
  const scope = await authorize(input.tenantId, { permission: SETTINGS_KEY, checkManagement: true });
  if (isDenied(scope)) return scope;
  const result = await activateRoute(
    scope.tenantId,
    keyOf(input.connectionKey),
    scope.actor,
    { replaceActive: input.replaceActive === true },
  );
  return withOutcome(result, result.status === "activated", "Route activated.");
}

/** Pauses a route. The operator's reason is required. */
export async function pauseRouteAction(input: {
  tenantId?: string;
  connectionKey: string;
  reason: string;
}): Promise<ConnectionActionResult<PauseRouteResult>> {
  const scope = await authorize(input.tenantId, { permission: SETTINGS_KEY, checkManagement: true });
  if (isDenied(scope)) return scope;
  const result = await pauseRoute(scope.tenantId, keyOf(input.connectionKey), typeof input.reason === "string" ? input.reason : "", scope.actor);
  return withOutcome(result, result.status === "paused", "Route paused.");
}

/** Clears one connection's credentials and sets it to not configured. */
export async function disconnectRouteAction(input: {
  tenantId?: string;
  connectionKey: string;
}): Promise<ConnectionActionResult<DisconnectRouteResult>> {
  const scope = await authorize(input.tenantId, { permission: SETTINGS_KEY, checkManagement: true });
  if (isDenied(scope)) return scope;
  const result = await disconnectRoute(scope.tenantId, keyOf(input.connectionKey), scope.actor);
  return withOutcome(result, result.status === "disconnected", "Connection disconnected.");
}

/**
 * Sends a test email through the active send route. The connection key is
 * optional: when omitted, the active route is tested.
 */
export async function sendTestEmailAction(input: {
  tenantId?: string;
  connectionKey?: string;
  to: string;
}): Promise<ConnectionActionResult<SendTestResult>> {
  const scope = await authorize(input.tenantId, { permission: SEND_KEY, checkManagement: false });
  if (isDenied(scope)) return scope;
  const to = typeof input.to === "string" ? input.to : "";
  let connectionKey = keyOf(input.connectionKey);
  if (!connectionKey) {
    const states = await createEmailCenterStores().connections.listConnectionStates(scope.tenantId);
    const active = states.find((row) => row.active && isSendConnectionKey(row.connectionKey));
    connectionKey = active?.connectionKey ?? "";
  }
  if (!connectionKey) {
    return withOutcome(
      {
        status: "route_mismatch" as const,
        activeKey: null,
        message: "No send route is active yet. Verify a connection and make it the active route first.",
      },
      false,
      "",
    );
  }
  const result = await sendTestEmail(scope.tenantId, connectionKey, to, scope.actor);
  return withOutcome(result, result.status === "sent", "Test email sent.");
}

export type CreateMailboxInput = {
  tenantId?: string;
  host: string;
  port: number | string;
  secure?: boolean;
  username: string;
  password: string;
};

/** Adds one IMAP mailbox (up to 10 per company). Returns its connection key. */
export async function createMailboxDraftAction(
  input: CreateMailboxInput,
): Promise<ConnectionActionResult<CreateMailboxResult>> {
  const scope = await authorize(input.tenantId, { permission: SETTINGS_KEY, checkManagement: true });
  if (isDenied(scope)) return scope;
  const mailbox: MailboxDraftInput = {
    host: String(input.host ?? ""),
    port: input.port,
    ...(input.secure !== undefined ? { secure: input.secure } : {}),
    username: String(input.username ?? ""),
    password: { action: "replace", value: String(input.password ?? "") },
  };
  const result = await createMailboxDraft(scope.tenantId, mailbox, scope.actor);
  return withOutcome(result, result.status === "created", "Mailbox added. Verify it to finish setup.");
}
