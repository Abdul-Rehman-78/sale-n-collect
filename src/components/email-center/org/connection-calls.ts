import {
  activateRouteAction,
  deliveryConfirmAction,
  disconnectRouteAction,
  pauseRouteAction,
  resendDeliveryCodeAction,
  saveConnectionDraftAction,
  sendTestEmailAction,
  verifyConnectionAction,
  type SaveConnectionDraftInput,
} from "@/actions/email-center/connections";
import {
  listReadySendRoutes,
  sendTestEmailVia,
  type SendTestListResult,
  type SendTestResult,
} from "@/actions/email-center/send-test";
import type { ConnectionFieldAction } from "@/lib/email-center/connections/service";

/**
 * Thin client calls into the connection workstream (K). Each call normalizes the
 * result to { ok, message } so the org UI handles every route the same way.
 */

/** `code` carries the failure code of a failed verification run, when the server gives one. */
/** `status` is set by verification: "waiting" means a check is still in progress, which is not a success. */
export type ConnectionCallResult = { ok: boolean; message?: string; code?: string; status?: string };

/** Secret controls: stored keeps the saved value, replace sets a new one, removed clears it. */
export type SecretChoice = "stored" | "replace" | "removed";

/** Maps a secret control onto K's keep / replace / remove field action. Blank is never "keep". */
export function secretAction<T>(choice: SecretChoice, value: T): ConnectionFieldAction<T> {
  if (choice === "replace") return { action: "replace", value };
  if (choice === "removed") return { action: "remove" };
  return { action: "keep" };
}

export type RouteDraft = Omit<SaveConnectionDraftInput, "connectionKey">;

function normalize(value: unknown): ConnectionCallResult {
  const record = (value ?? {}) as { ok?: unknown; message?: unknown; failureCode?: unknown; status?: unknown };
  return {
    ok: record.ok === true,
    message: typeof record.message === "string" ? record.message : undefined,
    code: typeof record.failureCode === "string" ? record.failureCode : undefined,
    status: typeof record.status === "string" ? record.status : undefined,
  };
}

export async function saveRouteDraft(connectionKey: string, draft: RouteDraft): Promise<ConnectionCallResult> {
  return normalize(await saveConnectionDraftAction({ connectionKey, ...draft }));
}

export async function verifyRoute(connectionKey: string): Promise<ConnectionCallResult> {
  return normalize(await verifyConnectionAction({ connectionKey }));
}

/** replaceActive is true only after the user confirms replacing the active route. */
export async function activateRoute(connectionKey: string, replaceActive = false): Promise<ConnectionCallResult> {
  return normalize(await activateRouteAction({ connectionKey, replaceActive }));
}

export async function confirmDeliveryCode(connectionKey: string, code: string): Promise<ConnectionCallResult> {
  return normalize(await deliveryConfirmAction({ connectionKey, code }));
}

export async function resendDeliveryCode(connectionKey: string, deliveryInboxEmail: string): Promise<ConnectionCallResult> {
  return normalize(await resendDeliveryCodeAction({ connectionKey, deliveryInboxEmail }));
}

export async function disconnectRoute(connectionKey: string): Promise<ConnectionCallResult> {
  return normalize(await disconnectRouteAction({ connectionKey }));
}

export async function sendTestEmail(to: string): Promise<ConnectionCallResult> {
  return normalize(await sendTestEmailAction({ to }));
}

/** Ready send routes for the Test Emails picker. tenantId is set only by superadmin surfaces. */
export async function listSendTestRoutes(tenantId?: string): Promise<SendTestListResult> {
  return listReadySendRoutes({ tenantId });
}

/** Sends one test through the route the user picked. */
export async function sendTestVia(input: { tenantId?: string; connectionKey: string; to: string }): Promise<SendTestResult> {
  return sendTestEmailVia(input);
}

/** Pauses a route (turns it off). The reason is required and shown in the activity log. */
export async function pauseRoute(connectionKey: string, reason: string): Promise<ConnectionCallResult> {
  return normalize(await pauseRouteAction({ connectionKey, reason }));
}
