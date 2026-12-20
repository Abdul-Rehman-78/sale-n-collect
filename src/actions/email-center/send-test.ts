"use server";

/**
 * Test Emails picker. Lists the ready send routes for one company (or the
 * platform) and sends one test through the route the user chose.
 *
 * A company test goes through the send gateway on the manual lane with the chosen
 * route named, so it never falls back to the active route or the platform route.
 * Any ready company send route can be tested, active or not. Platform tests keep
 * the existing system-lane path, because the manual lane has no platform route.
 */

import { isSuperadmin } from "@/lib/auth/roles";
import { requireSession } from "@/lib/auth/session";
import { sendTestEmail as sendPlatformTestEmail } from "@/lib/email-center/connections/service";
import { PLATFORM_TENANT_ID, companySmtpProviderFor, type ConnectionHealth } from "@/lib/email-center/contracts";
import { emailFailureMessage } from "@/lib/email-center/copy";
import { isSendConnectionKey, isSmtpInstanceKey } from "@/lib/email-center/diagnostics/stages";
import { buildFromIdentity, ownRouteFromEmail } from "@/lib/email-center/engine/from-identity";
import { deriveActiveSendRoute, hasActiveCompanySendRoute } from "@/lib/email-center/engine/readiness";
import { managedRouteAvailable } from "@/lib/email-center/managed-route";
import { platformSendingFromEmail } from "@/lib/email-center/platform-send-accounts";
import { createSendDeps, sendCompanyEmail } from "@/lib/email-center/send";
import { createEmailCenterStores, loadPlatformProviderViews } from "@/lib/email-center/store";
import { listSmtpMailboxCredentials } from "@/lib/email-center/store/smtp-mailbox-store";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { currentTenantId } from "@/lib/tenant-scope";

const SEND_KEY = "settings.email.send" as PermissionKey;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEST_SUBJECT = "Amekit Sales and Collect email test";

/** Why a test was refused. The client maps each reason to its own copy. */
export type SendTestReason =
  | "denied"
  | "no_company"
  | "invalid_email"
  | "route_not_send"
  | "route_not_ready"
  | "send_failed";

export type SendTestRoute = {
  connectionKey: string;
  health: ConnectionHealth;
  /** True for the one route that carries company mail. Only it can be tested. */
  active: boolean;
  /** The From address the send uses. Empty when none is configured. */
  from: string;
  /** The SMTP host the route saved (SMTP and Outlook routes only), so the picker can name the mailbox provider. */
  smtpHost?: string;
};

export type SendTestListResult = { ok: true; routes: SendTestRoute[] } | { ok: false; reason: SendTestReason };

export type SendTestResult =
  | { ok: true; connectionKey: string; from: string; to: string }
  | { ok: false; reason: SendTestReason; message?: string };

type Scope = { tenantId: string; userId: string; email: string };

/**
 * Resolves the tenant the caller may test. Superadmin may name any company or
 * the platform. Company users may test only their own company, and need send access.
 */
async function resolveScope(
  requested: unknown,
): Promise<{ ok: true; scope: Scope } | { ok: false; reason: SendTestReason }> {
  const user = await requireSession();
  const requestedTenant = typeof requested === "string" ? requested.trim() : "";
  const identity = { userId: user.id, email: user.email };

  if (isSuperadmin(user.role)) {
    const tenantId = requestedTenant || (await currentTenantId()) || "";
    if (!tenantId) return { ok: false, reason: "no_company" };
    return { ok: true, scope: { tenantId, ...identity } };
  }

  let permissions: Awaited<ReturnType<typeof requireSessionPermissions>>["permissions"];
  try {
    ({ permissions } = await requireSessionPermissions());
  } catch {
    return { ok: false, reason: "denied" };
  }
  if (!hasPermission(SEND_KEY, permissions)) return { ok: false, reason: "denied" };

  const own = await currentTenantId();
  if (!own) return { ok: false, reason: "no_company" };
  if (requestedTenant && requestedTenant !== own) return { ok: false, reason: "denied" };
  return { ok: true, scope: { tenantId: own, ...identity } };
}

/** The From address the gateway uses for a route: the route's own identity, else the company settings. Gmail sends from the connected account. */
function fromAddressFor(
  row: { connectionKey: string; outboundIdentityEmail: string; outboundIdentityName: string; replyToEmail: string },
  settings: Parameters<typeof buildFromIdentity>[0]["companySettings"],
  platformFromEmail: string,
): string {
  if (row.connectionKey === "gmail_send") return row.outboundIdentityEmail.trim();
  return buildFromIdentity({
    companySettings: settings,
    platformFromEmail,
    supportEmail: "",
    routeFromEmail: ownRouteFromEmail(row.connectionKey, row.outboundIdentityEmail),
    routeFromName: row.outboundIdentityName.trim() || null,
    routeReplyTo: row.replyToEmail.trim() || null,
  }).from;
}

function testBody(connectionKey: string): { html: string; text: string } {
  const text = `This is a test email from Amekit Sales and Collect, sent through the ${connectionKey} connection. No action is needed.`;
  return { html: `<p>${text}</p>`, text };
}

/** True when the company has no active send route of its own and the platform can send for it. */
async function managedSendTestable(
  states: Parameters<typeof hasActiveCompanySendRoute>[0],
  tenantId: string,
): Promise<boolean> {
  if (hasActiveCompanySendRoute(states, tenantId)) return false;
  const views = await loadPlatformProviderViews().catch(() => []);
  return managedRouteAvailable(views, process.env);
}

/** Lists the send routes that are ready (health ready). Only the active one can be tested. */
export async function listReadySendRoutes(input?: { tenantId?: string }): Promise<SendTestListResult> {
  const resolved = await resolveScope(input?.tenantId);
  if (!resolved.ok) return resolved;
  const { tenantId } = resolved.scope;

  const stores = createEmailCenterStores();
  // The two reads are independent, so they run together.
  const [states, settings] = await Promise.all([
    stores.connections.listConnectionStates(tenantId),
    tenantId === PLATFORM_TENANT_ID ? Promise.resolve(null) : stores.settings.getCompanySettings(tenantId),
  ]);
  const activeKey = deriveActiveSendRoute(states) ?? "";
  const platformFromEmail = createSendDeps().platformFromEmail;

  const readyRows = states.filter((row) => isSendConnectionKey(row.connectionKey) && row.health === "ready");
  // Each SMTP route's saved host names its mailbox provider. Company tenants only.
  const smtpHosts = new Map<string, string>();
  if (tenantId !== PLATFORM_TENANT_ID) {
    const mailboxCredentials = await listSmtpMailboxCredentials(tenantId);
    await Promise.all(
      readyRows
        .filter((row) => row.connectionKey === "smtp_send" || row.connectionKey === "outlook_send" || isSmtpInstanceKey(row.connectionKey))
        .map(async (row) => {
          // A SMTP mailbox keeps its own credentials; the fixed SMTP routes use the company provider row.
          const credentials = isSmtpInstanceKey(row.connectionKey)
            ? mailboxCredentials[row.connectionKey]
            : (await stores.providers.getCompanyProviderCredentials(tenantId, companySmtpProviderFor(row.connectionKey)))?.credentials;
          const host = (credentials as { host?: unknown } | undefined)?.host;
          if (typeof host === "string" && host.trim()) smtpHosts.set(row.connectionKey, host.trim());
        }),
    );
  }

  const routes: SendTestRoute[] = readyRows
    .map((row) => ({
      connectionKey: row.connectionKey,
      health: row.health,
      active: row.connectionKey === activeKey,
      from: fromAddressFor(row, settings, platformFromEmail),
      smtpHost: smtpHosts.get(row.connectionKey) || undefined,
    }))
    .sort((a, b) => Number(b.active) - Number(a.active));

  // A company with no send route of its own sends through Amekit-managed sending, so that route is testable too.
  if (tenantId !== PLATFORM_TENANT_ID && (await managedSendTestable(states, tenantId))) {
    routes.unshift({
      connectionKey: "managed_send",
      health: "ready",
      active: true,
      from: await platformSendingFromEmail().catch(() => platformFromEmail),
    });
  }

  return { ok: true, routes };
}

/**
 * Sends one test email through the chosen send route. The route must be a send
 * route and ready. It does not have to be the active route.
 */
export async function sendTestEmailVia(input: {
  tenantId?: string;
  connectionKey: string;
  to: string;
}): Promise<SendTestResult> {
  const resolved = await resolveScope(input.tenantId);
  if (!resolved.ok) return resolved;
  const { tenantId, userId, email } = resolved.scope;

  const to = typeof input.to === "string" ? input.to.trim() : "";
  if (!EMAIL_PATTERN.test(to) || to.length > 254) return { ok: false, reason: "invalid_email" };

  const connectionKey = typeof input.connectionKey === "string" ? input.connectionKey.trim() : "";
  if (!connectionKey || !isSendConnectionKey(connectionKey)) return { ok: false, reason: "route_not_send" };

  const stores = createEmailCenterStores();
  const states = await stores.connections.listConnectionStates(tenantId);

  if (connectionKey === "managed_send" && tenantId !== PLATFORM_TENANT_ID) {
    if (!(await managedSendTestable(states, tenantId))) return { ok: false, reason: "route_not_ready" };
    const body = testBody(connectionKey);
    // No route is named: with no company route of its own, the gateway resolves the managed route.
    const result = await sendCompanyEmail({
      tenantId,
      lane: "manual",
      purpose: "send_test",
      to,
      subject: TEST_SUBJECT,
      html: body.html,
      text: body.text,
      sentByUserId: userId,
    });
    if (!result.ok) return { ok: false, reason: "send_failed", message: emailFailureMessage(result.code) };
    if (result.connectionKey !== "managed_send") {
      return { ok: false, reason: "send_failed", message: emailFailureMessage("EMAIL_ROUTE_NOT_READY") };
    }
    return { ok: true, connectionKey, from: await platformSendingFromEmail().catch(() => createSendDeps().platformFromEmail), to };
  }

  const row = states.find((candidate) => candidate.connectionKey === connectionKey);
  if (!row || row.health !== "ready") return { ok: false, reason: "route_not_ready" };

  const platformFromEmail = createSendDeps().platformFromEmail;

  if (tenantId === PLATFORM_TENANT_ID) {
    const result = await sendPlatformTestEmail(PLATFORM_TENANT_ID, connectionKey, to, { userId, email });
    if (result.status !== "sent") {
      return { ok: false, reason: "send_failed", message: result.message };
    }
    return { ok: true, connectionKey, from: platformFromEmail, to };
  }

  const settings = await stores.settings.getCompanySettings(tenantId);
  if (!settings) return { ok: false, reason: "route_not_ready" };
  const from = fromAddressFor(row, settings, platformFromEmail);
  const body = testBody(connectionKey);

  const result = await sendCompanyEmail({
    tenantId,
    lane: "manual",
    purpose: "send_test",
    to,
    subject: TEST_SUBJECT,
    html: body.html,
    text: body.text,
    sentByUserId: userId,
    routeConnectionKey: connectionKey,
  });
  if (!result.ok) return { ok: false, reason: "send_failed", message: emailFailureMessage(result.code) };
  if (result.connectionKey !== connectionKey || result.usedPlatformFallback) {
    return { ok: false, reason: "send_failed", message: emailFailureMessage("EMAIL_ROUTE_NOT_READY") };
  }
  return { ok: true, connectionKey, from, to };
}
