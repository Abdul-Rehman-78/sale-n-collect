"use server";

/**
 * Superadmin email actions: Platform Service (Resend, SMTP, receiving), platform
 * quota defaults, company access and quota policy, the inbound address request
 * queue, and company connection setup (delegated to workstream K).
 *
 * Every action calls requireSuperadmin() first. Results are plain and serializable.
 * Plaintext and ciphertext never leave this module: the UI gets presence flags only.
 */

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { appBaseUrlFromRequest } from "@/lib/app-base-url";
import { mailboxAddRefusal } from "@/lib/email-center/mailbox-limit";
import { getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";
import { requireSuperadmin } from "@/lib/auth/session";
import {
  PLATFORM_CONNECTION_KEYS,
  PLATFORM_TENANT_ID,
  type CompanyEmailSettingsRow,
  type ConnectionHealth,
  type ConnectionStateRow,
} from "@/lib/email-center/contracts";
import {
  QuotaPolicyError,
  createQuotaStore,
  type EmailQuotaPolicy,
  type QuotaLaneUsage,
  type QuotaUsageSummary,
} from "@/lib/email-center/quota";
import {
  approveRoute,
  createEmailCenterStores,
  listRoutesByStatus,
  listRoutesForTenant,
  loadCompanyProviderViews,
  loadPlatformProviderViews,
  rejectRoute,
  revokeRoute,
  savePlatformProviderCredentials,
  type InboundRouteRow,
  type ProviderView,
} from "@/lib/email-center/store";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { managedRouteAvailable } from "@/lib/email-center/managed-route";
import { createSendDeps } from "@/lib/email-center/send";
import {
  activateRouteAction,
  createMailboxDraftAction,
  disconnectRouteAction,
  pauseRouteAction,
  saveConnectionDraftAction,
  sendTestEmailAction,
  verifyConnectionAction,
} from "@/actions/email-center/connections";
import {
  accessPolicyFromSettings,
  defaultCompanySettingsRow,
  normalizeAccessPolicy,
  withAccessPolicy,
} from "@/components/superadmin/email-center/access-rules";
import {
  buildResendFallbacks,
  parseFallbackSlots,
  buildResendReceivingCredentials,
  buildResendSendCredentials,
  currentApiKeys,
  buildSmtpCredentials,
  smtpPublicFields,
  parseSecretChange,
  type CredentialBuild,
  type SecretChange,
  type SmtpCredentialInput,
} from "@/components/superadmin/email-center/secret-changes";
import { readStoredFromName } from "@/lib/email-center/engine/from-identity";
import { createResendExhaustionStore } from "@/lib/email-center/store/resend-exhaustion-store";
import { fingerprintResendKey } from "@/lib/email-center/transports/resend";
import { loadPlatformSendAccounts, mainFromEmail, platformSendingFromEmail } from "@/lib/email-center/platform-send-accounts";
import { readResendFallbacks } from "@/lib/email-center/engine/resolve-route";
import { probeResendApiKey, probeResendFromDomain } from "@/lib/email-center/diagnostics/resend-domain";
import { startReceivingObservation } from "@/lib/email-center/diagnostics/approval";
import {
  EMAIL_QUOTA_DEFAULTS_KEY,
  parseEmailQuotaDefaults,
  serializeEmailQuotaDefaults,
  validateEmailQuotaDefaults,
  type EmailQuotaDefaults,
} from "@/components/superadmin/email-center/quota-defaults";
import { sanitizeQuotaPatch, type QuotaPolicyView } from "@/components/superadmin/email-center/quota-form";
import {
  filterRequestRows,
  legacyConfirmation,
  parseRequestFilter,
  statusesForFilter,
  validateReviewReason,
  type RequestFilter,
  type RequestQueueRow,
} from "@/components/superadmin/email-center/request-queue";
import {
  draftStateRow,
  PLATFORM_CONNECTION_PROVIDER,
  PLATFORM_SEND_KEYS,
  isPlatformConnectionKey,
  isPlatformSendKey,
  platformSaveKeepsRouteState,
  receivingWebhookUrl,
  type PlatformProviderName,
} from "@/components/superadmin/email-center/platform-connections";
import {
  autoReplyBlocker,
  buildSyncRulesRow,
} from "@/components/superadmin/email-center/inbound-rules";
import { platformSendEventsUrl } from "@/components/superadmin/email-center/webhook-urls";
import { fingerprintSecret } from "@/lib/email-center/secrets";
import { orgNeedsAttention } from "@/components/superadmin/email-center/health-view";
import type {
  CompanyEmailView,
  CompanySettingsSummary,
  ConnectionView,
  EmailActionCode,
  EmailActionResult,
  FallbackSaveResult,
  OrganizationListRow,
  PlatformEmailView,
  PlatformRouteCard,
  ProviderFlagsView,
  QuotaLaneView,
  QuotaUsageView,
} from "@/components/superadmin/email-center/view-types";
import { getGoogleOAuthConfig } from "@/lib/email-center/oauth/config";

/** AppSetting key for the organization's auto-reply on first inbound email ("on" or "off"). */
/** AppSetting key for the organization's auto-reply on first inbound email ("on" or "off"). */
const AUTO_REPLY_SETTING_KEY = "email_center.auto_reply";

async function loadAutoReplyEnabled(tenantId: string): Promise<boolean> {
  const { data, error } = await getSupabaseServiceRole()
    .from("AppSetting")
    .select("value")
    .eq("tenantId", tenantId)
    .eq("key", AUTO_REPLY_SETTING_KEY)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`load auto-reply setting failed: ${error.message}`);
  return (data as { value?: unknown } | null)?.value === "on";
}

function settingsSummary(row: CompanyEmailSettingsRow | null, autoReplyEnabled: boolean): CompanySettingsSummary {
  return {
    syncLookbackMinutes: row?.syncLookbackMinutes ?? 10080,
    syncKeywords: row?.syncKeywords ?? [],
    autoReplyEnabled,
    storedBy: row?.updatedBy ?? "",
  };
}

/** Google OAuth client settings are present (the Gmail connect flow can start). */
function oauthClientsConfigured(): boolean {
  try {
    getGoogleOAuthConfig();
    return true;
  } catch {
    return false;
  }
}

const PLATFORM_EMAIL_PATH = "/superadmin/settings/email";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEEP: SecretChange = { action: "keep" };

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function fail(code: EmailActionCode, message: string, activeKey?: string): EmailActionResult {
  return activeKey ? { ok: false, code, message, activeKey } : { ok: false, code, message };
}

/** Maps a workstream K result onto the shared shape. K's actions report ok, status and message. */
function fromDelegated(value: unknown): EmailActionResult {
  const result = value as { ok?: unknown; message?: unknown; status?: unknown; currentKey?: unknown } | null | undefined;
  if (result?.ok === true) {
    // Carry a non-final status (for example waiting for a delivery code) so the UI can say so.
    const status = typeof result.status === "string" ? result.status : undefined;
    const message = typeof result.message === "string" ? result.message : undefined;
    return status && message ? { ok: true, status, message } : { ok: true };
  }
  const message = typeof result?.message === "string" && result.message ? result.message : "The email action failed.";
  if (result?.status === "replace_required") {
    return fail("replace_required", message, typeof result.currentKey === "string" ? result.currentKey : undefined);
  }
  return fail("failed", message);
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function companyTenant(tenantId: string): string | null {
  const trimmed = typeof tenantId === "string" ? tenantId.trim() : "";
  if (!trimmed || trimmed === PLATFORM_TENANT_ID) return null;
  return trimmed;
}

function revalidateCompany(tenantId: string) {
  revalidatePath(`/superadmin/companies/${tenantId}`);
}

async function loadEmailQuotaDefaults(): Promise<EmailQuotaDefaults> {
  return parseEmailQuotaDefaults(await getPlatformSetting(EMAIL_QUOTA_DEFAULTS_KEY));
}

/**
 * Quota store bound to the stored platform defaults. PlatformQuotaDefaults takes numbers
 * only, so an unlimited platform default falls back to the engine default until the
 * policy engine accepts unlimited platform limits.
 */
function quotaStoreFor(defaults: EmailQuotaDefaults) {
  return createQuotaStore({
    platformDefaults: {
      manualLimit: defaults.manualLimit ?? undefined,
      automationLimit: defaults.automationLimit ?? undefined,
    },
  });
}

async function companyNames(tenantIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(tenantIds.filter((id) => id.length > 0))];
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const { data, error } = await getSupabaseServiceRole().from("Company").select("tenantId, name").in("tenantId", ids);
  if (error) throw new Error(`load company names failed: ${error.message}`);
  for (const row of (data ?? []) as Array<{ tenantId?: unknown; name?: unknown }>) {
    if (typeof row.tenantId === "string") names.set(row.tenantId, asText(row.name));
  }
  return names;
}

function toRequestRow(route: InboundRouteRow, companyName: string): RequestQueueRow {
  return {
    id: route.id,
    address: route.address,
    tenantId: route.tenantId,
    companyName,
    channel: route.channel,
    requestStatus: route.requestStatus,
    requestedByEmail: route.requestedByEmail,
    requestedAt: route.requestedAt,
    reviewedByEmail: route.reviewedByEmail,
    reviewedAt: route.reviewedAt,
    reviewReason: route.reviewReason,
  };
}

function connectionView(row: ConnectionStateRow): ConnectionView {
  return {
    connectionKey: row.connectionKey,
    capabilities: [...row.capabilities],
    active: row.active,
    health: row.health,
    failureCode: row.failureCode,
    failureMessage: row.failureMessage,
    // Keeps the waiting instruction (for example the diagnostic subject); the org loader does the same.
    diagnosticStages: row.diagnosticStages.map(({ id, status, checkedAt, message }) => ({
      id,
      status,
      checkedAt,
      ...(message ? { message } : {}),
    })),
    outboundIdentityEmail: row.outboundIdentityEmail,
    deliveryInboxEmail: row.deliveryInboxEmail,
    lastVerifiedAt: row.lastVerifiedAt,
    updatedAt: row.updatedAt,
    updatedByEmail: row.updatedByEmail,
  };
}

function flagsView(view: ProviderView): ProviderFlagsView {
  return {
    provider: view.provider,
    enabled: view.enabled,
    usePlatformDefaults: view.usePlatformDefaults,
    hasApiKeys: view.hasApiKeys,
    apiKeyCount: view.apiKeyCount,
    hasSmtpPassword: view.hasSmtpPassword,
    hasWebhookSecret: view.hasWebhookSecret,
    hasSendWebhookSecret: view.hasSendWebhookSecret,
    updatedAt: view.updatedAt,
  };
}

function laneView(lane: QuotaLaneUsage): QuotaLaneView {
  return {
    limit: lane.limit,
    unlimited: lane.unlimited,
    used: lane.used,
    reserved: lane.reserved,
    remaining: lane.remaining,
    warning: lane.warning,
  };
}

function usageView(usage: QuotaUsageSummary): QuotaUsageView {
  return {
    mode: usage.mode,
    configuredMode: usage.configuredMode,
    configurationRequired: usage.configurationRequired,
    timezone: usage.timezone,
    dayKey: usage.dayKey,
    resetsAt: usage.resetsAt.toISOString(),
    pool: usage.pool,
    reservePercent: usage.reservePercent,
    manual: laneView(usage.lanes.manual),
    automation: laneView(usage.lanes.automation),
    pooled: usage.pooled ? laneView(usage.pooled) : null,
  };
}

function policyView(policy: EmailQuotaPolicy): QuotaPolicyView {
  return {
    mode: policy.mode,
    timezone: policy.timezone,
    pendingTimezone: policy.pendingTimezone,
    pendingTimezoneEffectiveAt: policy.pendingTimezoneEffectiveAt?.toISOString() ?? null,
    manualLimitMode: policy.manualLimitMode,
    manualLimitValue: policy.manualLimitValue,
    automationLimitMode: policy.automationLimitMode,
    automationLimitValue: policy.automationLimitValue,
    pooledLimitMode: policy.pooledLimitMode,
    pooledLimitValue: policy.pooledLimitValue,
    poolMode: policy.poolMode,
    providerReservePercent: policy.providerReservePercent,
    confirmed: policy.confirmedAt !== null,
  };
}

/** Orgs whose active send route is not ready, or whose enforce policy is unconfirmed. Platform excluded. */
async function countOrgsNeedingAttention(): Promise<number> {
  const db = getSupabaseServiceRole();
  const [{ data: states, error: stateError }, { data: policies, error: policyError }] = await Promise.all([
    db
      .from("EmailConnectionState")
      .select('"tenantId", capabilities, active, health')
      .eq("active", true),
    db
      .from("EmailQuotaPolicy")
      .select('"tenantId", mode, "confirmedAt"')
      .eq("mode", "enforce")
      .is("confirmedAt", null),
  ]);
  if (stateError) throw new Error(`load active email routes failed: ${stateError.message}`);
  if (policyError) throw new Error(`load email quota policies failed: ${policyError.message}`);

  const activeSend = new Map<string, ConnectionHealth>();
  for (const row of (states ?? []) as Array<Record<string, unknown>>) {
    const tenantId = asText(row.tenantId);
    const capabilities = Array.isArray(row.capabilities) ? row.capabilities : [];
    if (!tenantId || tenantId === PLATFORM_TENANT_ID || !capabilities.includes("send")) continue;
    activeSend.set(tenantId, asText(row.health) as ConnectionHealth);
  }
  const enforceUnconfirmed = new Set<string>();
  for (const row of (policies ?? []) as Array<Record<string, unknown>>) {
    const tenantId = asText(row.tenantId);
    if (tenantId && tenantId !== PLATFORM_TENANT_ID) enforceUnconfirmed.add(tenantId);
  }

  const tenants = new Set<string>([...activeSend.keys(), ...enforceUnconfirmed]);
  let count = 0;
  for (const tenantId of tenants) {
    if (
      orgNeedsAttention({
        activeSendHealth: activeSend.get(tenantId) ?? null,
        enforceUnconfirmed: enforceUnconfirmed.has(tenantId),
      })
    ) {
      count += 1;
    }
  }
  return count;
}

/* ------------------------------------------------------------------ */
/* Credential input parsing (untrusted payloads)                       */
/* ------------------------------------------------------------------ */

export type PlatformCredentialsInput = {
  connectionKey: string;
  /** Sending address for the route. Send routes only. */
  fromEmail?: string;
  /**
   * Display name on the sender line. Send routes only. Undefined keeps the stored
   * name, blank clears it, otherwise it is trimmed and at most 80 characters.
   */
  fromName?: string;
  apiKey?: unknown;
  sendWebhookSecret?: unknown;
  webhookSecret?: unknown;
  smtp?: unknown;
};

/** The optional From display name from untrusted input. Anything but a string is treated as absent. */
function fromNameInput(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function parseSmtpInput(value: unknown): SmtpCredentialInput | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  return {
    host: asText(raw.host),
    port: typeof raw.port === "number" ? raw.port : Number.NaN,
    secure: raw.secure === true,
    username: asText(raw.username),
    password: parseSecretChange(raw.password) ?? KEEP,
  };
}

/** Builds the payload for a provider from the current decrypted payload and the requested changes. */
function buildProviderPayload(
  provider: PlatformProviderName,
  current: Record<string, unknown>,
  input: Omit<PlatformCredentialsInput, "connectionKey" | "fromEmail">,
): CredentialBuild {
  const apiKey = parseSecretChange(input.apiKey) ?? KEEP;
  if (provider === "resend") {
    return buildResendSendCredentials(current, {
      apiKey,
      sendWebhookSecret: parseSecretChange(input.sendWebhookSecret) ?? KEEP,
      fromName: fromNameInput(input.fromName),
    });
  }
  if (provider === "resend_receiving") {
    return buildResendReceivingCredentials(current, {
      apiKey,
      webhookSecret: parseSecretChange(input.webhookSecret) ?? KEEP,
    });
  }
  const smtp = parseSmtpInput(input.smtp);
  if (!smtp) return { ok: false, missing: ["smtp"] };
  return buildSmtpCredentials(current, { ...smtp, fromName: fromNameInput(input.fromName) });
}

function isEmailAddress(value: string): boolean {
  return EMAIL_PATTERN.test(value);
}

/* ------------------------------------------------------------------ */
/* Platform Service: views                                             */
/* ------------------------------------------------------------------ */

export async function loadPlatformEmailView(): Promise<PlatformEmailView> {
  await requireSuperadmin();
  const stores = createEmailCenterStores();
  const [providerViews, states, quotaDefaults, pendingRoutes, orgsNeedingAttention] = await Promise.all([
    loadPlatformProviderViews(),
    stores.connections.listConnectionStates(PLATFORM_TENANT_ID),
    loadEmailQuotaDefaults(),
    listRoutesByStatus("pending"),
    countOrgsNeedingAttention(),
  ]);

  const sendAccounts = await loadPlatformSendAccounts();
  const routes: PlatformRouteCard[] = [];
  for (const key of PLATFORM_CONNECTION_KEYS) {
    const provider = PLATFORM_CONNECTION_PROVIDER[key];
    let stored: Record<string, unknown> | null = null;
    try {
      const row = await stores.providers.getPlatformProviderCredentials(provider);
      stored = row ? asRecord(row.credentials) : null;
    } catch {
      // An unreadable row reads as absent here. The send path fails loudly on the same row.
      stored = null;
    }
    const connection = states.find((row) => row.connectionKey === key) ?? null;
    const flags = providerViews.find((view) => view.provider === provider) ?? null;
    routes.push({
      key,
      provider,
      flags: flags ? flagsView(flags) : null,
      smtp: provider === "smtp" && stored ? smtpPublicFields(stored) : null,
      fromEmail: connection?.outboundIdentityEmail ?? "",
      fromName: readStoredFromName(stored?.fromName) ?? "",
      fallbacks:
        key === "platform_resend_send" && stored
          ? readResendFallbacks(stored).map((account) => ({
              fromEmail: account.fromEmail,
              fromName: account.fromName ?? "",
              hasWebhookSecret: Boolean(account.sendWebhookSecret),
            }))
          : [],
      sendAccounts: key === "platform_resend_send" ? sendAccounts : [],
      connection: connection ? connectionView(connection) : null,
    });
  }

  const activeSend = states.find((row) => row.active && (PLATFORM_SEND_KEYS as readonly string[]).includes(row.connectionKey));
  return {
    routes,
    activeSendKey: activeSend?.connectionKey ?? null,
    quotaDefaults,
    pendingRequests: pendingRoutes.length,
    orgsNeedingAttention,
    receivingUrl: receivingWebhookUrl(appBaseUrlFromRequest()),
    sendEventsUrl: platformSendEventsUrl(appBaseUrlFromRequest()),
    oauthClientsConfigured: oauthClientsConfigured(),
  };
}

/* ------------------------------------------------------------------ */
/* Platform Service: credentials, verify, activate, pause, test        */
/* ------------------------------------------------------------------ */

/** Saves platform credentials as a draft. Sends on the route stop until it is verified again. */
export async function savePlatformCredentialsAction(input: PlatformCredentialsInput): Promise<EmailActionResult> {
  const user = await requireSuperadmin();
  if (!isPlatformConnectionKey(input.connectionKey)) return fail("invalid_input", "Choose a platform route.");
  const key = input.connectionKey;
  const provider = PLATFORM_CONNECTION_PROVIDER[key];
  const isSend = isPlatformSendKey(key);

  const fromEmail = typeof input.fromEmail === "string" ? input.fromEmail.trim() : "";
  if (isSend && fromEmail && !isEmailAddress(fromEmail)) {
    return fail("invalid_input", "Enter a valid sending address.");
  }

  const stores = createEmailCenterStores();
  const existing = await stores.providers.getPlatformProviderCredentials(provider);
  const currentPayload = asRecord(existing?.credentials);
  const build = buildProviderPayload(provider, currentPayload, input);
  if (!build.ok) {
    return fail("invalid_input", `Missing or invalid: ${build.missing.join(", ")}.`);
  }

  // A main account that was a backup carries its own From address. Keep it in step with this form.
  if (isSend && provider === "resend" && fromEmail && typeof currentPayload.fromEmail === "string") {
    build.payload.fromEmail = fromEmail;
  }

  // A key that already belongs to a backup account would make two entries share one account and quota.
  if (isSend && provider === "resend") {
    const backupKeys = new Set(readResendFallbacks(currentPayload).flatMap((account) => account.apiKeys));
    if (currentApiKeys(build.payload).some((apiKey) => backupKeys.has(apiKey))) {
      return fail("invalid_input", "That API key is already used by a backup account.");
    }
  }

  const base = await stores.connections.getConnectionState(PLATFORM_TENANT_ID, key);
  // A From name alone is display text: the route keeps its health, active flag and verification.
  const fromEmailChanged = isSend && fromEmail !== "" && fromEmail !== (base?.outboundIdentityEmail ?? "");
  const keepRouteState = platformSaveKeepsRouteState({ current: currentPayload, next: build.payload, fromEmailChanged });

  await savePlatformProviderCredentials(provider, build.payload, {
    enabled: existing?.enabled ?? true,
    updatedBy: user.email,
  });

  if (keepRouteState) {
    // Health, active flag and verification stay as they are. Only the fingerprint and the editor follow the new payload.
    if (base) {
      await stores.connections.upsertConnectionState({
        ...base,
        credentialFingerprint: await fingerprintSecret(JSON.stringify(build.payload)),
        updatedByEmail: user.email,
        updatedAt: new Date().toISOString(),
      });
    }
    revalidatePath(PLATFORM_EMAIL_PATH);
    return { ok: true };
  }

  const now = new Date().toISOString();
  await stores.connections.upsertConnectionState(
    draftStateRow(base, key, {
      actorEmail: user.email,
      now,
      fingerprint: await fingerprintSecret(JSON.stringify(build.payload)),
      fromEmail: isSend && fromEmail !== "" ? fromEmail : null,
    }),
  );

  revalidatePath(PLATFORM_EMAIL_PATH);
  return { ok: true };
}

/**
 * Replaces the backup Resend accounts of the platform Resend route. Each new or changed account is
 * checked against Resend first (key accepted, From domain verified in that account), so a bad one is
 * refused at save time. The primary route keeps its health, active flag and verification.
 */
export async function savePlatformFallbacksAction(input: unknown): Promise<FallbackSaveResult> {
  const user = await requireSuperadmin();
  const slots = parseFallbackSlots(input);
  if (!slots) return { ok: false, message: "Fallback accounts are not valid." };

  const stores = createEmailCenterStores();
  const existing = await stores.providers.getPlatformProviderCredentials("resend");
  const current = asRecord(existing?.credentials);
  if (!existing || currentApiKeys(current).length === 0) {
    return { ok: false, message: "Save the primary Resend account before adding fallback accounts." };
  }

  const build = buildResendFallbacks(current, slots);
  if (!build.ok) {
    return { ok: false, message: "Check the highlighted fields.", fields: build.missing };
  }

  const accounts = readResendFallbacks(build.payload);
  for (const index of build.changed) {
    const account = accounts[index];
    if (!account) continue;
    const keyProbe = await probeResendApiKey(fetch, account.apiKeys[0]!);
    if (keyProbe.status === "failed") {
      return { ok: false, message: keyProbe.detail, step: "key", fields: [`fallback_${index}_apiKey`] };
    }
    const domainProbe = await probeResendFromDomain(fetch, account.apiKeys[0]!, account.fromEmail);
    if (domainProbe.status === "failed") {
      return { ok: false, message: domainProbe.detail, step: "domain", fields: [`fallback_${index}_fromEmail`] };
    }
  }

  await savePlatformProviderCredentials("resend", build.payload, {
    enabled: existing.enabled,
    updatedBy: user.email,
  });

  // The primary route keeps its health and verification. Only the stored fingerprint follows the payload.
  const base = await stores.connections.getConnectionState(PLATFORM_TENANT_ID, "platform_resend_send");
  if (base) {
    await stores.connections.upsertConnectionState({
      ...base,
      credentialFingerprint: await fingerprintSecret(JSON.stringify(build.payload)),
      updatedByEmail: user.email,
      updatedAt: new Date().toISOString(),
    });
  }

  revalidatePath(PLATFORM_EMAIL_PATH);
  return { ok: true };
}

/**
 * Makes a backup account the main one. The two swap places, so the old main account becomes the backup
 * in that slot. Both were already checked when they were saved, so nothing is probed again, and the
 * route keeps its health, active flag and verification.
 */
export async function promotePlatformFallbackAction(index: unknown): Promise<FallbackSaveResult> {
  const user = await requireSuperadmin();
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0) {
    return { ok: false, message: "Choose a backup account." };
  }
  const stores = createEmailCenterStores();
  const existing = await stores.providers.getPlatformProviderCredentials("resend");
  const current = asRecord(existing?.credentials);
  const mainKeys = currentApiKeys(current);
  const backups = readResendFallbacks(current);
  const target = backups[index];
  if (!existing || mainKeys.length === 0 || !target) return { ok: false, message: "Choose a backup account." };

  const oldFrom = mainFromEmail(current) || createSendDeps().platformFromEmail;
  const oldName = readStoredFromName(current.fromName);
  const oldSecret = typeof current.sendWebhookSecret === "string" ? current.sendWebhookSecret : "";
  const swapped = backups.map((account, i) =>
    i === index
      ? {
          apiKeys: mainKeys,
          fromEmail: oldFrom,
          ...(oldName ? { fromName: oldName } : {}),
          ...(oldSecret ? { sendWebhookSecret: oldSecret } : {}),
        }
      : account,
  );
  const payload: Record<string, unknown> = {
    ...current,
    apiKeys: target.apiKeys,
    fromEmail: target.fromEmail,
    fallbacks: swapped,
  };
  delete payload.apiKey;
  if (target.fromName) payload.fromName = target.fromName;
  else delete payload.fromName;
  if (target.sendWebhookSecret) payload.sendWebhookSecret = target.sendWebhookSecret;
  else delete payload.sendWebhookSecret;

  await savePlatformProviderCredentials("resend", payload, { enabled: existing.enabled, updatedBy: user.email });

  const base = await stores.connections.getConnectionState(PLATFORM_TENANT_ID, "platform_resend_send");
  if (base) {
    await stores.connections.upsertConnectionState({
      ...base,
      outboundIdentityEmail: target.fromEmail,
      credentialFingerprint: await fingerprintSecret(JSON.stringify(payload)),
      updatedByEmail: user.email,
      updatedAt: new Date().toISOString(),
    });
  }
  revalidatePath(PLATFORM_EMAIL_PATH);
  return { ok: true };
}

/**
 * "Check main now": forgets that the main platform Resend account is out of quota, so the next send asks
 * it again. If it is still out of quota the first send marks it again, at the cost of one quick refusal.
 */
export async function recheckPlatformMainAccountAction(): Promise<EmailActionResult> {
  await requireSuperadmin();
  const existing = await createEmailCenterStores().providers.getPlatformProviderCredentials("resend");
  const [mainKey] = currentApiKeys(asRecord(existing?.credentials));
  if (!mainKey) return fail("config_required", "Save the primary Resend account first.");
  await createResendExhaustionStore().unmark(fingerprintResendKey(mainKey));
  revalidatePath(PLATFORM_EMAIL_PATH);
  return { ok: true };
}

/** Runs the provider check through workstream K's verification. */
export async function verifyPlatformRouteAction(connectionKey: string): Promise<EmailActionResult> {
  await requireSuperadmin();
  if (!isPlatformConnectionKey(connectionKey)) return fail("invalid_input", "Choose a platform route.");
  const result = fromDelegated(await verifyConnectionAction({ tenantId: PLATFORM_TENANT_ID, connectionKey }));
  revalidatePath(PLATFORM_EMAIL_PATH);
  return result;
}

/**
 * Makes a verified route live through workstream K. Replacing another active send
 * route needs replaceActive: true, which the UI sends only after the replace confirmation.
 */
export async function activatePlatformRouteAction(
  connectionKey: string,
  replaceActive = false,
): Promise<EmailActionResult> {
  await requireSuperadmin();
  if (!isPlatformConnectionKey(connectionKey)) return fail("invalid_input", "Choose a platform route.");
  const result = fromDelegated(
    await activateRouteAction({ tenantId: PLATFORM_TENANT_ID, connectionKey, replaceActive }),
  );
  revalidatePath(PLATFORM_EMAIL_PATH);
  return result;
}

/** Stops a platform route through workstream K. The reason is required and kept for the operator. */
export async function pausePlatformRouteAction(connectionKey: string, reason: string): Promise<EmailActionResult> {
  await requireSuperadmin();
  if (!isPlatformConnectionKey(connectionKey)) return fail("invalid_input", "Choose a platform route.");
  const checked = validateReviewReason(reason);
  if (!checked.ok) return fail("reason_required", "Enter a reason for pausing this route.");
  const result = fromDelegated(
    await pauseRouteAction({ tenantId: PLATFORM_TENANT_ID, connectionKey, reason: checked.reason }),
  );
  revalidatePath(PLATFORM_EMAIL_PATH);
  return result;
}

/** Sends a test email from a platform route to any address through workstream K. */
export async function sendPlatformTestEmailAction(connectionKey: string, to: string): Promise<EmailActionResult> {
  await requireSuperadmin();
  if (!isPlatformConnectionKey(connectionKey)) return fail("invalid_input", "Choose a platform route.");
  const address = typeof to === "string" ? to.trim() : "";
  if (!isEmailAddress(address)) return fail("invalid_input", "Enter a valid recipient address.");
  return fromDelegated(await sendTestEmailAction({ tenantId: PLATFORM_TENANT_ID, connectionKey, to: address }));
}

/* ------------------------------------------------------------------ */
/* Platform receiving                                                  */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Platform quota defaults                                             */
/* ------------------------------------------------------------------ */

export async function saveQuotaDefaultsAction(input: unknown): Promise<EmailActionResult> {
  await requireSuperadmin();
  const validation = validateEmailQuotaDefaults(input);
  if (!validation.ok) {
    return fail("invalid_input", "Limits must be empty for unlimited or at least 1. Reserve must be 0 to 90.");
  }
  await setPlatformSetting(EMAIL_QUOTA_DEFAULTS_KEY, serializeEmailQuotaDefaults(validation.value));
  revalidatePath(PLATFORM_EMAIL_PATH);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Company: views                                                      */
/* ------------------------------------------------------------------ */

export async function loadCompanyEmailView(tenantId: string): Promise<CompanyEmailView> {
  await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) throw new Error("Company is required.");

  const stores = createEmailCenterStores();
  const defaults = await loadEmailQuotaDefaults();
  const quota = quotaStoreFor(defaults);
  const [settings, connections, providers, platformProviders, policy, usage, routes, names, autoReply] = await Promise.all([
    stores.settings.getCompanySettings(tid),
    stores.connections.listConnectionStates(tid),
    loadCompanyProviderViews(tid),
    loadPlatformProviderViews(),
    quota.getPolicy(tid),
    quota.getUsageSummary(tid),
    listRoutesForTenant(tid),
    companyNames([tid]),
    loadAutoReplyEnabled(tid),
  ]);

  return {
    tenantId: tid,
    companyName: names.get(tid) ?? "",
    access: accessPolicyFromSettings(settings),
    settings: settingsSummary(settings, autoReply),
    storedAt: settings?.updatedAt ?? null,
    connections: connections.map(connectionView),
    providers: providers.map(flagsView),
    quotaPolicy: policyView(policy),
    quotaUsage: usageView(usage),
    requests: routes.map((route) => toRequestRow(route, names.get(tid) ?? "")),
    platformQuotaDefaults: defaults,
    managedSend: {
      available: managedRouteAvailable(platformProviders, process.env),
      fromEmail: await platformSendingFromEmail(),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Company: access (management mode and exceptions)                    */
/* ------------------------------------------------------------------ */

/**
 * Organizations tab: every company with its active send route and inbound address
 * counts. Platform rows are excluded. Read-only.
 */
export async function loadOrganizationEmailList(): Promise<OrganizationListRow[]> {
  await requireSuperadmin();
  const db = getSupabaseServiceRole();
  const [{ data: companies, error: companyError }, { data: states, error: stateError }, approvedRoutes] =
    await Promise.all([
      db.from("Company").select("tenantId, name").neq("tenantId", PLATFORM_TENANT_ID),
      db
        .from("EmailConnectionState")
        .select('"tenantId", "connectionKey", capabilities, active, health')
        .neq("tenantId", PLATFORM_TENANT_ID),
      listRoutesByStatus("approved"),
    ]);
  if (companyError) throw new Error(`load companies failed: ${companyError.message}`);
  if (stateError) throw new Error(`load email connection states failed: ${stateError.message}`);

  const rows = new Map<string, OrganizationListRow>();
  for (const row of (companies ?? []) as Array<Record<string, unknown>>) {
    const tenantId = asText(row.tenantId);
    if (!tenantId || tenantId === PLATFORM_TENANT_ID) continue;
    rows.set(tenantId, {
      tenantId,
      companyName: asText(row.name),
      activeSendKey: null,
      activeSendHealth: null,
      hasConnections: false,
      inboundCount: 0,
      legacyInboundCount: 0,
    });
  }

  for (const row of (states ?? []) as Array<Record<string, unknown>>) {
    const tenantId = asText(row.tenantId);
    const target = rows.get(tenantId);
    if (!target) continue;
    target.hasConnections = true;
    const capabilities = Array.isArray(row.capabilities) ? row.capabilities : [];
    if (row.active === true && capabilities.includes("send")) {
      target.activeSendKey = asText(row.connectionKey);
      target.activeSendHealth = asText(row.health) as ConnectionHealth;
    }
  }

  for (const route of approvedRoutes) {
    const target = rows.get(route.tenantId);
    if (!target) continue;
    target.inboundCount += 1;
    if (route.reviewedByEmail.trim() === "") target.legacyInboundCount += 1;
  }

  return [...rows.values()].sort((a, b) =>
    (a.companyName || a.tenantId).localeCompare(b.companyName || b.tenantId),
  );
}

export async function saveCompanyAccessPolicyAction(
  tenantId: string,
  input: { managementMode: unknown; allowGmailOAuth?: unknown; allowReadyRouteSelection?: unknown },
): Promise<EmailActionResult> {
  const user = await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");

  const stores = createEmailCenterStores();
  const current = await stores.settings.getCompanySettings(tid);
  const currentAccess = accessPolicyFromSettings(current);
  const normalized = normalizeAccessPolicy(input, currentAccess);
  if (!normalized.ok) return fail("invalid_input", "Choose a valid management mode.");

  const now = new Date().toISOString();
  const row: CompanyEmailSettingsRow = current
    ? withAccessPolicy(current, normalized.value, user.email, now)
    : defaultCompanySettingsRow(tid, user.email, now, normalized.value);
  await stores.settings.upsertCompanySettings(row);
  revalidateCompany(tid);
  return { ok: true };
}

/** Switching to admin_managed clears both exceptions. Switching to superadmin_managed keeps the current ones. */
export async function saveCompanyManagementModeAction(tenantId: string, mode: unknown): Promise<EmailActionResult> {
  return saveCompanyAccessPolicyAction(tenantId, { managementMode: mode });
}

/* ------------------------------------------------------------------ */
/* Company: quota policy                                               */
/* ------------------------------------------------------------------ */

/**
 * Saves only the fields the operator changed (see buildQuotaPatch). The policy engine
 * refuses enforce without confirmation: that comes back as config_required.
 */
export async function saveCompanyQuotaPolicyAction(tenantId: string, input: unknown): Promise<EmailActionResult> {
  const user = await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");

  const patch = sanitizeQuotaPatch(input);
  if (Object.keys(patch).length === 0) return { ok: true };

  const quota = quotaStoreFor(await loadEmailQuotaDefaults());
  try {
    await quota.upsertPolicy(tid, patch, user.email);
  } catch (error) {
    if (error instanceof QuotaPolicyError) {
      if (error.code === "EMAIL_CONFIGURATION_REQUIRED") {
        return fail("config_required", "Confirm the quota policy before enabling enforce mode.");
      }
      return fail("invalid_input", "The quota change is not valid. Check the timezone, limits and reserve.");
    }
    throw error;
  }
  revalidateCompany(tid);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Inbound address requests                                            */
/* ------------------------------------------------------------------ */

/** Review queue for one filter. Not tenant-scoped: superadmin only. */
export async function requestListAction(
  filter: RequestFilter | string,
): Promise<{ ok: true; rows: RequestQueueRow[] } | { ok: false; code: EmailActionCode; message: string }> {
  await requireSuperadmin();
  const parsed = parseRequestFilter(filter);
  const routes = (await Promise.all(statusesForFilter(parsed).map((status) => listRoutesByStatus(status)))).flat();
  const names = await companyNames(routes.map((route) => route.tenantId));
  const rows = filterRequestRows(
    routes.map((route) => toRequestRow(route, names.get(route.tenantId) ?? "")),
    parsed,
  ).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  return { ok: true, rows };
}

function routeFailure(reason: string): EmailActionResult {
  switch (reason) {
    case "not_found":
      return fail("not_found", "This request no longer exists.");
    case "reason_required":
      return fail("reason_required", "Enter a reason.");
    case "invalid_transition":
      return fail("invalid_transition", "This request has already been reviewed. Refresh the queue.");
    default:
      return fail("failed", "The request could not be updated.");
  }
}

export async function approveRouteAction(id: string): Promise<EmailActionResult> {
  const user = await requireSuperadmin();
  const result = await approveRoute(id, user.email);
  if (!result.ok) return routeFailure(result.reason);
  if (result.route.channel === "resend_org" || result.route.channel === "resend_shared") {
    // Starts the receiving observation. The approval stands even when this fails.
    await startReceivingObservation({
      tenantId: result.route.tenantId,
      routeAddress: result.route.address,
      actor: { userId: user.id, email: user.email },
    }).catch(() => undefined);
  }
  revalidatePath(PLATFORM_EMAIL_PATH);
  revalidateCompany(result.route.tenantId);
  return { ok: true };
}

export async function rejectRouteAction(id: string, reason: string): Promise<EmailActionResult> {
  const user = await requireSuperadmin();
  const checked = validateReviewReason(reason);
  if (!checked.ok) return fail("reason_required", "Enter a reason for rejecting this request.");
  const result = await rejectRoute(id, user.email, checked.reason);
  if (!result.ok) return routeFailure(result.reason);
  revalidatePath(PLATFORM_EMAIL_PATH);
  revalidateCompany(result.route.tenantId);
  return { ok: true };
}

export async function revokeRouteAction(id: string, reason: string): Promise<EmailActionResult> {
  const user = await requireSuperadmin();
  const checked = validateReviewReason(reason);
  if (!checked.ok) return fail("reason_required", "Enter a reason for revoking this address.");
  const result = await revokeRoute(id, user.email, checked.reason);
  if (!result.ok) return routeFailure(result.reason);
  revalidatePath(PLATFORM_EMAIL_PATH);
  revalidateCompany(result.route.tenantId);
  return { ok: true };
}

/**
 * Confirms a legacy approved route: the address stays and the reviewer is recorded.
 * Only applies to approved routes with no reviewer yet.
 */
export async function confirmLegacyRouteAction(id: string): Promise<EmailActionResult> {
  const user = await requireSuperadmin();
  const values = legacyConfirmation(user.email, new Date().toISOString());
  const { data, error } = await getSupabaseServiceRole()
    .from("EmailInboundRoute")
    .update({
      reviewedByEmail: values.reviewedByEmail,
      reviewedAt: values.reviewedAt,
      reviewReason: values.reviewReason,
      updatedAt: values.updatedAt,
    })
    .eq("id", id)
    .eq("requestStatus", "approved")
    .eq("reviewedByEmail", "")
    .select("id");
  if (error) return fail("failed", "The request could not be updated.");
  if (!Array.isArray(data) || data.length === 0) {
    return fail("invalid_transition", "This route does not need review.");
  }
  revalidatePath(PLATFORM_EMAIL_PATH);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Company: connection setup (delegated to workstream K)               */
/* ------------------------------------------------------------------ */

export type CompanyConnectionDraftInput = {
  connectionKey: "resend_send" | "smtp_send" | "resend_receiving";
  fromEmail?: string;
  apiKey?: unknown;
  sendWebhookSecret?: unknown;
  webhookSecret?: unknown;
  smtp?: unknown;
};

/**
 * Saves a company send draft on the company's behalf. Plaintext is built here and
 * handed to K's saveConnectionDraftAction, which encrypts and stores it.
 */
export async function saveCompanyConnectionDraftAction(
  tenantId: string,
  input: CompanyConnectionDraftInput,
): Promise<EmailActionResult> {
  await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");
  const isReceiving = input.connectionKey === "resend_receiving";
  const provider: PlatformProviderName = isReceiving
    ? "resend_receiving"
    : input.connectionKey === "smtp_send"
      ? "smtp"
      : "resend";

  // Receiving has no sending address. Send drafts keep the stored address when blank.
  const fromEmail = isReceiving || typeof input.fromEmail !== "string" ? "" : input.fromEmail.trim();
  if (fromEmail && !isEmailAddress(fromEmail)) return fail("invalid_input", "Enter a valid sending address.");

  const stores = createEmailCenterStores();
  const existing = await stores.providers.getCompanyProviderCredentials(tid, provider);
  // Company drafts never store a From name: the company keeps its own display name.
  const build = buildProviderPayload(provider, asRecord(existing?.credentials), { ...input, fromName: undefined });
  if (!build.ok) return fail("invalid_input", `Missing or invalid: ${build.missing.join(", ")}.`);

  const result = fromDelegated(
    await saveConnectionDraftAction({
      tenantId: tid,
      connectionKey: input.connectionKey,
      ...(isReceiving ? {} : { fromEmail }),
      credentials: build.payload,
    }),
  );
  revalidateCompany(tid);
  return result;
}

export async function verifyCompanyConnectionAction(tenantId: string, connectionKey: string): Promise<EmailActionResult> {
  await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");
  const result = fromDelegated(await verifyConnectionAction({ tenantId: tid, connectionKey }));
  revalidateCompany(tid);
  return result;
}

export async function activateCompanyConnectionAction(
  tenantId: string,
  connectionKey: string,
  replaceActive = false,
): Promise<EmailActionResult> {
  await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");
  const result = fromDelegated(await activateRouteAction({ tenantId: tid, connectionKey, replaceActive }));
  revalidateCompany(tid);
  return result;
}

export async function pauseCompanyConnectionAction(
  tenantId: string,
  connectionKey: string,
  reason: string,
): Promise<EmailActionResult> {
  await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");
  const checked = validateReviewReason(reason);
  if (!checked.ok) return fail("reason_required", "Enter a reason for pausing this route.");
  const result = fromDelegated(await pauseRouteAction({ tenantId: tid, connectionKey, reason: checked.reason }));
  revalidateCompany(tid);
  return result;
}

export async function disconnectCompanyConnectionAction(
  tenantId: string,
  connectionKey: string,
): Promise<EmailActionResult> {
  await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");
  const result = fromDelegated(await disconnectRouteAction({ tenantId: tid, connectionKey }));
  revalidateCompany(tid);
  return result;
}

export async function sendCompanyTestEmailAction(
  tenantId: string,
  connectionKey: string,
  to: string,
): Promise<EmailActionResult> {
  await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");
  const address = typeof to === "string" ? to.trim() : "";
  if (!isEmailAddress(address)) return fail("invalid_input", "Enter a valid recipient address.");
  return fromDelegated(await sendTestEmailAction({ tenantId: tid, connectionKey, to: address }));
}

/* ------------------------------------------------------------------ */
/* Company: inbound rules, automation and custom mailboxes             */
/* ------------------------------------------------------------------ */


/** Writes the company auto-reply flag. Same row the company screen reads. */
async function storeCompanyAutoReply(tenantId: string, enabled: boolean): Promise<void> {
  const client = getSupabaseServiceRole();
  const value = enabled ? "on" : "off";
  const { data, error } = await client
    .from("AppSetting")
    .select("id")
    .eq("tenantId", tenantId)
    .eq("key", AUTO_REPLY_SETTING_KEY)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`read auto-reply setting: ${error.message}`);
  if (data) {
    const { error: updateError } = await client
      .from("AppSetting")
      .update({ value })
      .eq("tenantId", tenantId)
      .eq("key", AUTO_REPLY_SETTING_KEY);
    if (updateError) throw new Error(`save auto-reply setting: ${updateError.message}`);
    return;
  }
  const { error: insertError } = await client
    .from("AppSetting")
    .insert({ id: randomUUID(), tenantId, key: AUTO_REPLY_SETTING_KEY, value });
  if (insertError) throw new Error(`save auto-reply setting: ${insertError.message}`);
}

/**
 * Saves the company's manual sync lookback and shared keyword rules. Same validation and
 * row as the company screen (buildSyncRulesRow), without the company session.
 */
export async function saveCompanySyncRulesAction(
  tenantId: string,
  input: { syncLookbackMinutes?: unknown; syncKeywords: unknown },
): Promise<EmailActionResult> {
  const user = await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");
  if (!Array.isArray(input.syncKeywords) || !input.syncKeywords.every((item) => typeof item === "string")) {
    return fail("invalid_input", "Keywords must be a list of text.");
  }
  const lookback = typeof input.syncLookbackMinutes === "number" ? input.syncLookbackMinutes : undefined;

  const stores = createEmailCenterStores();
  const now = new Date().toISOString();
  const current = await stores.settings.getCompanySettings(tid);
  const base = current ?? defaultCompanySettingsRow(tid, user.email, now, accessPolicyFromSettings(null));
  const built = buildSyncRulesRow(base, { syncLookbackMinutes: lookback, syncKeywords: input.syncKeywords }, user.email, now);
  if (!built.ok) {
    return built.error === "invalid_lookback"
      ? fail("invalid_input", "Choose a lookback from the list.")
      : fail("invalid_input", "Keep up to 50 keywords, each 100 characters or fewer.");
  }
  await stores.settings.upsertCompanySettings(built.row);
  revalidateCompany(tid);
  return { ok: true };
}

/**
 * Turns auto-reply on or off for a company. Turning it on needs the send route ready, a
 * ready receive route and a verified From identity (the same rule as the company screen).
 */
export async function saveCompanyAutoReplyAction(tenantId: string, enabled: unknown): Promise<EmailActionResult> {
  await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return fail("invalid_input", "Company is required.");
  if (typeof enabled !== "boolean") return fail("invalid_input", "Choose on or off.");

  if (enabled) {
    const states = await createEmailCenterStores().connections.listConnectionStates(tid);
    const blocker = autoReplyBlocker(
      states.map((row) => ({
        capabilities: row.capabilities,
        active: row.active,
        health: row.health,
        outboundIdentityVerifiedAt: row.outboundIdentityVerifiedAt,
      })),
    );
    if (blocker) return fail("not_ready", "Auto-reply needs a ready send route, a receive route and a verified From address.");
  }

  await storeCompanyAutoReply(tid, enabled);
  revalidateCompany(tid);
  return { ok: true };
}

export type CompanyMailboxInput = {
  host: unknown;
  port: unknown;
  secure: unknown;
  username: unknown;
  password: unknown;
};

export type CompanyMailboxResult = { ok: true; connectionKey: string; message?: string } | { ok: false; code: EmailActionCode; message: string };

/** Adds one custom IMAP mailbox for a company through the connection service. Verify it next. */
export async function createCompanyMailboxAction(
  tenantId: string,
  input: CompanyMailboxInput,
): Promise<CompanyMailboxResult> {
  await requireSuperadmin();
  const tid = companyTenant(tenantId);
  if (!tid) return { ok: false, code: "invalid_input", message: "Company is required." };
  const port = typeof input.port === "number" || typeof input.port === "string" ? input.port : "";
  const result = await createMailboxDraftAction({
    tenantId: tid,
    host: asText(input.host),
    port,
    secure: input.secure === true,
    username: asText(input.username),
    password: asText(input.password),
  });
  revalidateCompany(tid);
  if (!result.ok || !("connectionKey" in result) || typeof result.connectionKey !== "string") {
    // The mailbox limit arrives as a field error; map it to the same limit copy the organization screen uses.
    const fieldErrors = (result as { fieldErrors?: { mailbox?: string | null } | null }).fieldErrors ?? null;
    const refusal = mailboxAddRefusal({ message: result.message, fieldErrors });
    return { ok: false, code: refusal.code, message: refusal.message };
  }
  return { ok: true, connectionKey: result.connectionKey, message: result.message };
}
