/**
 * Send route resolution. Pure: credentials and connection rows arrive as data.
 *
 * Precedence:
 *  1. Company route: the tenant's single active send row, only when health is ready.
 *  2. System lane only: platform active route (usedPlatformFallback = true).
 *  3. System lane only: environment variables (migration), source "env".
 *
 * manual and automation lanes never fall back to the platform route rows or env routes. A company
 * with no active send route of its own uses Amekit-managed sending (platform Resend keys), the
 * route Settings → Email shows as active. An active company route that is not ready, or no platform
 * Resend key, returns null and the caller maps it to EMAIL_ROUTE_NOT_READY.
 *
 * Credential precedence per provider (ported from salesflow resolveOneEmailProvider):
 * company row (usePlatformDefaults false and usable) -> platform row -> env.
 */

import {
  PLATFORM_TENANT_ID,
  type CompanyEmailSettingsRow,
  type ConnectionStateRow,
  type EmailLane,
  MAX_PLATFORM_FALLBACKS,
  type ResendFallbackAccount,
  type ResolvedRoute,
  type ResolvedSendCredentials,
  type Transport,
} from "../contracts";
import { isSmtpInstanceKey } from "../diagnostics/stages";
import type { SmtpMailboxCredentials } from "../store/smtp-mailbox-store";
import { deriveActiveSendRoute, hasActiveCompanySendRoute } from "./readiness";
import { readStoredFromName } from "./from-identity";

export type EnvBag = Record<string, string | undefined>;

export type CompanyProviderRow = {
  usePlatformDefaults: boolean;
  enabled: boolean;
  credentials: unknown;
};

export type PlatformProviderRow = {
  enabled: boolean;
  credentials: unknown;
};

export type RouteProviderSet<TRow> = {
  resend?: TRow | null;
  smtp?: TRow | null;
};

export type GmailAccess = {
  accountEmail: string;
  accessToken: string;
  /** OAuth scopes stored with the grant. Absent when the grant's scopes are unknown. */
  scopes?: readonly string[];
};

export type ResolveRouteInput = {
  lane: EmailLane;
  /** Null for platform-only mail (sign-up OTP, password reset). */
  companySettings: CompanyEmailSettingsRow | null;
  companyProviders: RouteProviderSet<CompanyProviderRow>;
  platformProviders: RouteProviderSet<PlatformProviderRow>;
  /** Company rows and platform rows together; rows are filtered by tenantId. */
  connectionStates: ConnectionStateRow[];
  /** Gmail OAuth access keyed by connectionKey (gmail_send). Fetched by the gateway. */
  gmailAccess?: Record<string, GmailAccess | undefined>;
  /** SMTP send mailbox credentials keyed by smtp_send:<instanceId>. Each mailbox uses only its own. */
  smtpMailboxes?: Record<string, SmtpMailboxCredentials | undefined>;
  env: EnvBag;
  /** System lane only: skip the company route and use the platform route (or env fallback). */
  platformOnly?: boolean;
  /** The sending company, for the managed fallback when it has no settings row yet. */
  companyTenantId?: string | null;
};

/**
 * ResolvedRoute without the identity fields. The gateway fills fromEmail,
 * replyTo and fromName with buildFromIdentity once the route is known.
 *
 * platformFromName is the From display name stored on the platform provider row
 * that supplied a platform route's credentials (null when none is stored). It is
 * absent on company routes, including managed_send, which use platform keys but
 * keep the company's own display name.
 */
export type ResolvedRouteCore = Omit<ResolvedRoute, "fromEmail" | "replyTo" | "fromName"> & {
  platformFromName?: string | null;
  /** Backup account From address. Replaces the platform From address for this candidate only. */
  platformFromEmail?: string;
  /** The company route's own verified From (ConnectionStateRow.outboundIdentityEmail). Company routes only. */
  routeFromEmail?: string | null;
  /** The company route's own From display name. Company routes only. */
  routeFromName?: string | null;
  /** The company route's own Reply-To address. Company routes only. */
  routeReplyTo?: string | null;
};

export type SmtpCredentials = {
  host: string;
  port: number;
  username: string;
  password: string;
  /** Implicit TLS. Undefined or false keeps the port rule (465 uses TLS). */
  secure?: boolean;
};

export function transportForConnectionKey(connectionKey: string): Transport | null {
  if (isSmtpInstanceKey(connectionKey)) return "smtp";
  switch (connectionKey) {
    case "resend_send":
    case "managed_send":
    case "platform_resend_send":
      return "resend";
    case "smtp_send":
    case "outlook_send":
    case "platform_smtp_send":
      return "smtp";
    case "gmail_send":
      return "gmail";
    default:
      return null;
  }
}

function nonEmpty(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Accepts { apiKeys: string[] } or legacy { apiKey: string }. */
export function readResendApiKeys(raw: unknown): string[] {
  if (!raw || typeof raw !== "object") return [];
  const record = raw as Record<string, unknown>;
  const keys = Array.isArray(record.apiKeys)
    ? record.apiKeys.map(nonEmpty).filter(Boolean)
    : [];
  if (keys.length === 0 && nonEmpty(record.apiKey)) {
    keys.push(nonEmpty(record.apiKey));
  }
  return keys;
}

/**
 * Backup Resend accounts stored on the platform Resend credentials ({ fallbacks: [...] }).
 * Entries without a key or a From address are skipped; at most MAX_PLATFORM_FALLBACKS are read.
 */
export function readResendFallbacks(raw: unknown): ResendFallbackAccount[] {
  if (!raw || typeof raw !== "object") return [];
  const list = (raw as Record<string, unknown>).fallbacks;
  if (!Array.isArray(list)) return [];
  const accounts: ResendFallbackAccount[] = [];
  for (const entry of list) {
    const apiKeys = readResendApiKeys(entry);
    const record = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
    const fromEmail = nonEmpty(record.fromEmail);
    if (apiKeys.length === 0 || !fromEmail) continue;
    const fromName = nonEmpty(record.fromName);
    const sendWebhookSecret = nonEmpty(record.sendWebhookSecret);
    accounts.push({
      apiKeys,
      fromEmail,
      ...(fromName ? { fromName } : {}),
      ...(sendWebhookSecret ? { sendWebhookSecret } : {}),
    });
    if (accounts.length >= MAX_PLATFORM_FALLBACKS) break;
  }
  return accounts;
}

/** RESEND_API_KEY plus RESEND_API_KEY_2..10 (salesflow readEnvResend). */
export function readEnvResendApiKeys(env: EnvBag): string[] {
  const keys: string[] = [];
  const primary = nonEmpty(env.RESEND_API_KEY);
  if (primary) keys.push(primary);
  for (let i = 2; i <= 10; i += 1) {
    const key = nonEmpty(env[`RESEND_API_KEY_${i}`]);
    if (key) keys.push(key);
  }
  return keys;
}

/** Accepts { host, port, username, password } or the nested { smtp: {...} } shape. */
export function readSmtpCredentials(raw: unknown): SmtpCredentials | null {
  if (!raw || typeof raw !== "object") return null;
  const outer = raw as Record<string, unknown>;
  const record = (
    outer.smtp && typeof outer.smtp === "object" ? outer.smtp : outer
  ) as Record<string, unknown>;
  const host = nonEmpty(record.host);
  const username = nonEmpty(record.username ?? record.user);
  const password = typeof record.password === "string" ? record.password : "";
  const port = Number(record.port ?? 587);
  if (!host || !username || !password || !Number.isFinite(port) || port <= 0) {
    return null;
  }
  return record.secure === true ? { host, port, username, password, secure: true } : { host, port, username, password };
}

/** SMTP_HOST / SMTP_USER / SMTP_PASSWORD / SMTP_PORT (default 587). */
export function readEnvSmtpCredentials(env: EnvBag): SmtpCredentials | null {
  const host = nonEmpty(env.SMTP_HOST);
  const username = nonEmpty(env.SMTP_USER);
  const password = env.SMTP_PASSWORD ?? "";
  const portRaw = nonEmpty(env.SMTP_PORT);
  const port = portRaw ? Number.parseInt(portRaw, 10) : 587;
  if (!host || !username || !password || !Number.isFinite(port) || port <= 0) {
    return null;
  }
  return { host, port, username, password };
}

function resolveResendCredentials(
  company: CompanyProviderRow | null | undefined,
  platform: PlatformProviderRow | null | undefined,
  env: EnvBag,
): ResolvedSendCredentials | null {
  if (company && !company.enabled) return null;
  if (company && !company.usePlatformDefaults) {
    const keys = readResendApiKeys(company.credentials);
    if (keys.length > 0) return { transport: "resend", apiKeys: keys, source: "company" };
  }
  if ((!company || company.usePlatformDefaults) && platform && platform.enabled) {
    const keys = readResendApiKeys(platform.credentials);
    if (keys.length > 0) {
      const fallbacks = readResendFallbacks(platform.credentials);
      const mainFrom = nonEmpty((platform.credentials as Record<string, unknown> | null)?.fromEmail);
      return {
        transport: "resend",
        apiKeys: keys,
        source: "platform",
        ...(mainFrom ? { fromEmail: mainFrom } : {}),
        ...(fallbacks.length > 0 ? { fallbacks } : {}),
      };
    }
  }
  const envKeys = readEnvResendApiKeys(env);
  if (envKeys.length > 0) return { transport: "resend", apiKeys: envKeys, source: "env" };
  return null;
}

function resolveSmtpCredentials(
  company: CompanyProviderRow | null | undefined,
  platform: PlatformProviderRow | null | undefined,
  env: EnvBag,
): ResolvedSendCredentials | null {
  if (company && !company.enabled) return null;
  if (company && !company.usePlatformDefaults) {
    const creds = readSmtpCredentials(company.credentials);
    if (creds) return { transport: "smtp", ...creds, secure: creds.secure === true || creds.port === 465, source: "company" };
  }
  if ((!company || company.usePlatformDefaults) && platform && platform.enabled) {
    const creds = readSmtpCredentials(platform.credentials);
    if (creds) return { transport: "smtp", ...creds, secure: creds.secure === true || creds.port === 465, source: "platform" };
  }
  const envCreds = readEnvSmtpCredentials(env);
  if (envCreds) return { transport: "smtp", ...envCreds, secure: envCreds.port === 465, source: "env" };
  return null;
}

type RouteContext = Pick<ResolveRouteInput, "companyProviders" | "platformProviders" | "gmailAccess" | "smtpMailboxes" | "env">;

function credentialsForRow(
  connectionKey: string,
  ctx: RouteContext,
): ResolvedSendCredentials | null {
  const company = ctx.companyProviders;
  const platform = ctx.platformProviders;
  switch (connectionKey) {
    case "resend_send":
      return resolveResendCredentials(company.resend, platform.resend, ctx.env);
    case "managed_send":
    case "platform_resend_send":
      // Amekit-managed and platform sends never use the company's own key.
      return resolveResendCredentials(null, platform.resend, ctx.env);
    case "smtp_send":
      return resolveSmtpCredentials(company.smtp, platform.smtp, ctx.env);
    case "platform_smtp_send":
      return resolveSmtpCredentials(null, platform.smtp, ctx.env);
    case "gmail_send": {
      const access = ctx.gmailAccess?.[connectionKey];
      if (!access?.accessToken || !access.accountEmail) return null;
      return {
        transport: "gmail",
        accessToken: access.accessToken,
        accountEmail: access.accountEmail,
        source: "company",
      };
    }
    default: {
      // An SMTP mailbox sends only with its own credentials. There is no platform fallback for it.
      if (!isSmtpInstanceKey(connectionKey)) return null;
      const stored = ctx.smtpMailboxes?.[connectionKey];
      const creds = stored ? readSmtpCredentials(stored) : null;
      if (!creds) return null;
      return { transport: "smtp", ...creds, secure: creds.secure === true || creds.port === 465, source: "company" };
    }
  }
}

/** The tenant's single active send row, only when it is ready. */
/**
 * Credentials for one named company route (manual send-test override). Does not pick the
 * active route and never falls back to the platform. The caller checks the route is ready.
 */
export function resolveRouteForConnection(
  input: ResolveRouteInput,
  tenantId: string,
  connectionKey: string,
): ResolvedRouteCore | null {
  const row = input.connectionStates.find(
    (candidate) => candidate.tenantId === tenantId && candidate.connectionKey === connectionKey,
  );
  if (!row) return null;
  return routeFromRow(row, {
    companyProviders: input.companyProviders,
    platformProviders: input.platformProviders,
    gmailAccess: input.gmailAccess,
    smtpMailboxes: input.smtpMailboxes,
    env: input.env,
  });
}

export function pickReadyRouteRow(
  states: readonly ConnectionStateRow[],
  tenantId: string,
): ConnectionStateRow | null {
  const rows = states.filter((row) => row.tenantId === tenantId);
  const activeKey = deriveActiveSendRoute(rows);
  if (!activeKey) return null;
  const row = rows.find((candidate) => candidate.connectionKey === activeKey);
  return row && row.health === "ready" ? row : null;
}

function routeFromRow(row: ConnectionStateRow, ctx: RouteContext): ResolvedRouteCore | null {
  const transport = transportForConnectionKey(row.connectionKey);
  if (!transport) return null;
  const credentials = credentialsForRow(row.connectionKey, ctx);
  if (!credentials || credentials.transport !== transport) return null;
  return {
    connectionKey: row.connectionKey,
    transport,
    credentials,
    usedPlatformFallback: false,
    routeFromEmail: row.outboundIdentityEmail.trim() || null,
    routeFromName: row.outboundIdentityName.trim() || null,
    routeReplyTo: row.replyToEmail.trim() || null,
  };
}

/**
 * Stored From name on the platform row that supplied a platform route's credentials.
 * Only applies when those credentials came from the platform row (source "platform").
 */
function platformFromNameOf(route: ResolvedRouteCore, ctx: RouteContext): string | null {
  if (route.credentials.source !== "platform") return null;
  const row = route.transport === "smtp" ? ctx.platformProviders.smtp : ctx.platformProviders.resend;
  const raw = row?.credentials;
  if (!raw || typeof raw !== "object") return null;
  return readStoredFromName((raw as Record<string, unknown>).fromName);
}

/**
 * Amekit-managed sending for a company that has not turned on a send route of its own.
 * Settings → Email shows this route as the active one in that case (effectiveActiveSendKey),
 * so manual and automation sends use it too: platform Resend keys, the platform From address,
 * and the company's display name and Reply-To. A company that has an active route of its own
 * (ready or not) never falls back here; that route's health decides.
 */
function managedFallbackRoute(
  states: readonly ConnectionStateRow[],
  tenantId: string,
  ctx: RouteContext,
): ResolvedRouteCore | null {
  if (hasActiveCompanySendRoute(states, tenantId)) return null;
  const credentials = resolveResendCredentials(null, ctx.platformProviders.resend, ctx.env);
  if (!credentials) return null;
  return {
    connectionKey: "managed_send",
    transport: "resend",
    credentials,
    usedPlatformFallback: true,
    platformFromName: null,
  };
}

/** Env-only route for migration. Only reached on the system lane. */
function envRoute(env: EnvBag): ResolvedRouteCore | null {
  const apiKeys = readEnvResendApiKeys(env);
  if (apiKeys.length > 0) {
    return {
      connectionKey: "env_resend",
      transport: "resend",
      credentials: { transport: "resend", apiKeys, source: "env" },
      usedPlatformFallback: true,
      platformFromName: null,
    };
  }
  return envSmtpRoute(env);
}

/** SMTP_HOST / SMTP_USER / SMTP_PASSWORD route from the server environment, or null when unset. */
function envSmtpRoute(env: EnvBag): ResolvedRouteCore | null {
  const smtp = readEnvSmtpCredentials(env);
  if (!smtp) return null;
  return {
    connectionKey: "env_smtp",
    transport: "smtp",
    credentials: {
      transport: "smtp",
      ...smtp,
      secure: smtp.port === 465,
      source: "env",
    },
    usedPlatformFallback: true,
    platformFromName: null,
  };
}

/**
 * Companies listed in EMAIL_ENV_SMTP_TENANT_IDS (comma-separated) may send manual and automation
 * mail through the server's SMTP_* settings when they have no active send route of their own.
 * Any other company keeps the default behaviour.
 */
function envSmtpAllowedFor(tenantId: string, env: EnvBag): boolean {
  return nonEmpty(env.EMAIL_ENV_SMTP_TENANT_IDS)
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .includes(tenantId);
}

/**
 * Resolve the route for one send. Returns null when no route may carry the mail.
 */
export function resolveRoute(input: ResolveRouteInput): ResolvedRouteCore | null {
  const ctx: RouteContext = {
    companyProviders: input.companyProviders,
    platformProviders: input.platformProviders,
    gmailAccess: input.gmailAccess,
    smtpMailboxes: input.smtpMailboxes,
    env: input.env,
  };

  if (input.companySettings && !input.platformOnly) {
    const row = pickReadyRouteRow(input.connectionStates, input.companySettings.tenantId);
    const route = row ? routeFromRow(row, ctx) : null;
    if (route) return route;
  }

  if (input.lane !== "system") {
    const tenantId = input.companySettings?.tenantId ?? input.companyTenantId ?? null;
    if (!tenantId || input.platformOnly) return null;
    const managed = managedFallbackRoute(input.connectionStates, tenantId, ctx);
    if (managed) return managed;
    if (!hasActiveCompanySendRoute(input.connectionStates, tenantId) && envSmtpAllowedFor(tenantId, input.env)) {
      return envSmtpRoute(input.env);
    }
    return null;
  }

  const platformRow = pickReadyRouteRow(input.connectionStates, PLATFORM_TENANT_ID);
  const platformRoute = platformRow ? routeFromRow(platformRow, ctx) : null;
  if (platformRoute) {
    return {
      ...platformRoute,
      usedPlatformFallback: true,
      platformFromName: platformFromNameOf(platformRoute, ctx),
    };
  }

  return envRoute(input.env);
}
