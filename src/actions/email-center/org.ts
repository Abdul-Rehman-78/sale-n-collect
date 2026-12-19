"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";

import {
  deriveFlowReadiness,
  effectiveActiveSendKey,
  findRoute,
  invalidEmailsIn,
  isValidInboundAddress,
  isValidLookbackMinutes,
  normalizeEmailList,
  autoReplyLock,
  type OrgAllowanceLaneView,
  type OrgAllowanceView,
  type OrgEmailView,
  type OrgInboundRouteView,
  type OrgMailboxView,
  type OrgProviderView,
  type OrgRouteView,
  type OrgSettingsView,
  type OrgSmtpView,
  lookbackChangeLocked,
} from "@/components/email-center/org/view-model";
import { appBaseUrlFromRequest } from "@/lib/app-base-url";
import { loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { listActivity, type ActivityPage } from "@/lib/email-center/activity/list";
import type { CompanyEmailSettingsRow, ConnectionStateRow } from "@/lib/email-center/contracts";
import { managedRouteAvailable } from "@/lib/email-center/managed-route";
import { loadPlatformSendAccounts, platformSendingFromEmail } from "@/lib/email-center/platform-send-accounts";
import { isSmtpInstanceKey } from "@/lib/email-center/diagnostics/stages";
import { listSmtpMailboxCredentials, readSmtpMailbox } from "@/lib/email-center/store/smtp-mailbox-store";
import {
  createEmailCenterStores,
  createProviderStore,
  listRoutesForTenant,
  loadCompanyProviderViews,
  loadPlatformProviderViews,
  requestRoute,
  saveCompanyProviderCredentials,
  readMailboxCredentials,
  removeMailbox,
  type InboundRouteChannel,
  type InboundRouteRow,
  type ProviderView,
} from "@/lib/email-center/store";
import { getUsageSummary, type QuotaLaneUsage } from "@/lib/email-center/quota";
import { syncTenantMailboxesNow, type SyncNowSummary } from "@/lib/email-center/mailbox/tick-sync";
import {
  createMailboxDraftAction,
  saveConnectionDraftAction,
} from "@/actions/email-center/connections";
import { getServerT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { currentTenantId } from "@/lib/tenant-scope";

/**
 * Org-admin server surface for /settings/email. Reads are gated by
 * settings.email.view; writes by settings.email.settings and, for company users,
 * by admin_managed mode (superadmin_managed makes setup read-only). Secrets are
 * never returned: the view carries presence flags only.
 */

const APP_SETTING_AUTO_REPLY_KEY = "email_center.auto_reply";
const MAX_KEYWORDS = 50;
const MAX_KEYWORD_LENGTH = 100;
const MAX_CHIP_ADDRESSES = 20;
const MAX_BANK_DETAILS_LENGTH = 1024;
const MAX_SIGNATURE_LENGTH = 2000;

export type OrgActionResult = { ok: true; message?: string } | { ok: false; message: string };

type Actor = {
  userId: string;
  email: string;
  role: string;
  tenantId: string;
  canView: boolean;
  canWrite: boolean;
  canSend: boolean;
};

async function resolveActor(): Promise<Actor | null> {
  const { user, permissions } = await requireSessionPermissions();
  const tenantId = await currentTenantId();
  if (!tenantId) return null;
  const check = (key: string) => hasPermission(key as PermissionKey, permissions);
  return {
    userId: user.id,
    email: user.email,
    role: String(user.role),
    tenantId,
    canView: check("settings.email.view"),
    canWrite: check("settings.email.settings"),
    canSend: check("settings.email.send"),
  };
}

async function translate(key: string, params?: Record<string, string | number>): Promise<string> {
  const t = await getServerT();
  return t(key as MessageKey, params);
}

function fail(message: string): OrgActionResult {
  return { ok: false, message };
}

/** Company users may write only in admin_managed mode. Superadmin keeps write access. */
async function writeBlock(actor: Actor, settings: CompanyEmailSettingsRow): Promise<string | null> {
  if (!actor.canWrite) return translate("emailOrg.common.noAccess");
  const superadmin = actor.role === "superadmin";
  if (settings.managementMode === "superadmin_managed" && !superadmin) {
    return translate("emailOrg.managed.copy");
  }
  return null;
}

function revalidateEmailSettings() {
  revalidatePath("/settings/email");
}

function defaultSettings(tenantId: string): CompanyEmailSettingsRow {
  return {
    tenantId,
    managementMode: "admin_managed",
    allowGmailOAuth: true,
    allowReadyRouteSelection: true,
    senderName: "",
    senderEmail: "",
    replyTo: "",
    defaultCc: [],
    defaultBcc: [],
    signature: "",
    bankDetails: "",
    syncLookbackMinutes: 10080,
    syncKeywords: [],
    activeSendKey: "",
    updatedBy: "",
    updatedAt: new Date().toISOString(),
  };
}

function toRouteView(row: ConnectionStateRow, activeKey: string): OrgRouteView {
  return {
    connectionKey: row.connectionKey,
    health: row.health,
    active: row.active || row.connectionKey === activeKey,
    capabilities: [...row.capabilities],
    redactedIdentity: row.redactedIdentity,
    outboundIdentityEmail: row.outboundIdentityEmail,
    outboundIdentityName: row.outboundIdentityName,
    replyToEmail: row.replyToEmail,
    outboundIdentityVerifiedAt: row.outboundIdentityVerifiedAt,
    deliveryInboxEmail: row.deliveryInboxEmail,
    failureCode: row.failureCode,
    // The stage message carries the waiting instruction (for example the diagnostic subject), so it is kept.
    diagnosticStages: row.diagnosticStages.map(({ id, status, checkedAt, message }) => ({
      id,
      status,
      checkedAt,
      ...(message ? { message } : {}),
    })),
    deliveryCodeExpiresAt: row.deliveryCodeExpiresAt,
    lastVerifiedAt: row.lastVerifiedAt,
    updatedAt: row.updatedAt,
  };
}

function toProviderView(view: ProviderView): OrgProviderView {
  return {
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

function toLaneView(lane: QuotaLaneUsage): OrgAllowanceLaneView {
  return {
    lane: lane.lane,
    limit: lane.limit,
    unlimited: lane.unlimited,
    used: lane.used,
    reserved: lane.reserved,
    remaining: lane.remaining,
    warning: lane.warning,
  };
}


function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function smtpFromCredentials(raw: unknown): OrgSmtpView {
  const creds = asRecord(raw);
  return {
    host: textOf(creds.host),
    port: typeof creds.port === "number" ? creds.port : 587,
    secure: creds.secure === true,
    username: textOf(creds.username),
    hasPassword: textOf(creds.password) !== "",
  };
}

async function loadAutoReplyFlag(tenantId: string): Promise<boolean> {
  const { data, error } = await getSupabaseServiceRole()
    .from("AppSetting")
    .select("value")
    .eq("tenantId", tenantId)
    .eq("key", APP_SETTING_AUTO_REPLY_KEY)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`load auto-reply setting: ${error.message}`);
  return (data as { value?: unknown } | null)?.value === "on";
}

async function storeAutoReplyFlag(tenantId: string, enabled: boolean): Promise<void> {
  const client = getSupabaseServiceRole();
  const { data, error } = await client
    .from("AppSetting")
    .select("id")
    .eq("tenantId", tenantId)
    .eq("key", APP_SETTING_AUTO_REPLY_KEY)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`read auto-reply setting: ${error.message}`);
  const value = enabled ? "on" : "off";
  if (data) {
    const { error: updateError } = await client
      .from("AppSetting")
      .update({ value })
      .eq("tenantId", tenantId)
      .eq("key", APP_SETTING_AUTO_REPLY_KEY);
    if (updateError) throw new Error(`save auto-reply setting: ${updateError.message}`);
    return;
  }
  const { error: insertError } = await client
    .from("AppSetting")
    .insert({ id: randomUUID(), tenantId, key: APP_SETTING_AUTO_REPLY_KEY, value });
  if (insertError) throw new Error(`save auto-reply setting: ${insertError.message}`);
}

async function loadObservedUsage(tenantId: string): Promise<OrgEmailView["observed"]> {
  const { data, error } = await getSupabaseServiceRole()
    .from("EmailProviderObservation")
    .select("dailyUsed, monthlyUsed, observedAt")
    .eq("tenantId", tenantId)
    .in("scopeKey", ["resend_send", "managed_send"])
    .order("observedAt", { ascending: false })
    .limit(1);
  if (error) throw new Error(`load Resend usage: ${error.message}`);
  const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
  if (!row) return null;
  return {
    dailyUsed: typeof row.dailyUsed === "number" ? row.dailyUsed : null,
    monthlyUsed: typeof row.monthlyUsed === "number" ? row.monthlyUsed : null,
    observedAt: typeof row.observedAt === "string" ? row.observedAt : null,
  };
}

/**
 * Everything the /settings/email page renders, in one read. Returns null when the
 * caller may not view email settings or has no company selected.
 */
export async function loadEmailCenterView(): Promise<OrgEmailView | null> {
  const actor = await resolveActor();
  if (!actor || !actor.canView) return null;

  const stores = createEmailCenterStores();
  const providers = createProviderStore();
  const tenantId = actor.tenantId;

  const [
    settingsRow,
    stateRows,
    companyProviders,
    platformProviders,
    smtpCreds,
    mailboxList,
    inboundRows,
    quota,
    observed,
    autoReply,
    activity,
    smtpMailboxCreds,
  ] = await Promise.all([
    stores.settings.getCompanySettings(tenantId),
    stores.connections.listConnectionStates(tenantId),
    loadCompanyProviderViews(tenantId),
    loadPlatformProviderViews(),
    providers.getCompanyProviderCredentials(tenantId, "smtp").catch(() => null),
    stores.imap.listMailboxes(tenantId),
    listRoutesForTenant(tenantId),
    getUsageSummary(tenantId, new Date()),
    loadObservedUsage(tenantId),
    loadAutoReplyFlag(tenantId),
    listActivity(tenantId),
    listSmtpMailboxCredentials(tenantId).catch(() => ({}) as Record<string, Record<string, unknown>>),
  ]);

  const [outlookSmtpCreds, companyBankDetails] = await Promise.all([
    providers.getCompanyProviderCredentials(tenantId, "smtp_outlook").catch(() => null),
    loadCompanyBankDetails(tenantId).catch(() => ""),
  ]);
  const settings = settingsRow ?? defaultSettings(tenantId);
  const managedAvailable = managedRouteAvailable(platformProviders, process.env);
  const sendAccounts = managedAvailable ? await loadPlatformSendAccounts() : [];
  const inUseAccount = sendAccounts.find((account) => account.inUse);
  const managedSending = inUseAccount
    ? { fromEmail: inUseAccount.fromEmail, usingBackup: sendAccounts.indexOf(inUseAccount) > 0 }
    : managedAvailable
      ? // No saved platform Resend account (env-based sending): the platform From address is what mail goes out as.
        { fromEmail: await platformSendingFromEmail(), usingBackup: false }
      : null;

  const activeSendKey = effectiveActiveSendKey(
    stateRows.map((row) => ({ connectionKey: row.connectionKey, active: row.active })),
    managedAvailable,
  );
  // Each SMTP send mailbox is its own route with its own saved settings; nothing is shared between them.
  const routes = stateRows.map((row) => {
    const view = toRouteView(row, activeSendKey);
    const creds = isSmtpInstanceKey(row.connectionKey) ? smtpMailboxCreds[row.connectionKey] : undefined;
    return creds ? { ...view, smtpSettings: smtpFromCredentials(creds) } : view;
  });

  const mailboxes: OrgMailboxView[] = [];
  for (const entry of mailboxList) {
    const credentials = asRecord(await readMailboxCredentials(tenantId, entry.instanceId, undefined).catch(() => null));
    mailboxes.push({
      instanceId: entry.instanceId,
      label: textOf(credentials.label),
      host: textOf(credentials.host),
      port: typeof credentials.port === "number" ? credentials.port : 993,
      secure: credentials.secure !== false,
      username: textOf(credentials.username),
      hasPassword: textOf(credentials.password) !== "",
      route: findRoute(routes, `imap_mailbox:${entry.instanceId}`),
    });
  }

  const inboundRoutes: OrgInboundRouteView[] = inboundRows.map((row: InboundRouteRow) => ({
    id: row.id,
    address: row.address,
    channel: row.channel,
    active: row.active,
    requestStatus: row.requestStatus,
    requestedAt: row.requestedAt,
    reviewReason: row.reviewReason,
  }));

  const summaryLanes = quota.lanes;
  const allowance: OrgAllowanceView = {
    mode: quota.mode,
    configuredMode: quota.configuredMode,
    configurationRequired: quota.configurationRequired,
    timezone: quota.timezone,
    resetsAt: quota.resetsAt.toISOString(),
    pool: quota.pool,
    lanes: [toLaneView(summaryLanes.manual), toLaneView(summaryLanes.automation)],
    pooled: quota.pooled ? toLaneView(quota.pooled) : null,
  };

  const companyProviderViews = Object.fromEntries(
    companyProviders.map((view) => [view.provider, toProviderView(view)]),
  ) as Partial<Record<string, OrgProviderView>>;

  return {
    tenantId,
    origin: appBaseUrlFromRequest(),
    managementMode: settings.managementMode,
    canWrite: actor.canWrite,
    canSend: actor.canSend,
    settings: {
      senderName: settings.senderName,
      senderEmail: settings.senderEmail,
      replyTo: settings.replyTo,
      defaultCc: settings.defaultCc,
      defaultBcc: settings.defaultBcc,
      signature: settings.signature,
      bankDetails: companyBankDetails || settings.bankDetails,
      syncLookbackMinutes: settings.syncLookbackMinutes,
      syncKeywords: settings.syncKeywords,
    },
    autoReplyEnabled: autoReply,
    allowGmailOAuth: settings.allowGmailOAuth,
    managedAvailable,
    managedSending,
    activeSendKey,
    routes,
    providers: {
      resend: companyProviderViews.resend ?? null,
      smtp: companyProviderViews.smtp ?? null,
      resend_receiving: companyProviderViews.resend_receiving ?? null,
    },
    smtp: smtpCreds ? smtpFromCredentials(smtpCreds.credentials) : null,
    outlookSmtp: outlookSmtpCreds ? smtpFromCredentials(outlookSmtpCreds.credentials) : null,
    mailboxes,
    gmailMailbox: findRoute(routes, "gmail_mailbox"),
    inboundRoutes,
    allowance,
    observed,
    activity: { rows: activity.rows, nextCursor: activity.nextCursor },
  };
}

/* ------------------------------------------------------------------ */
/* Sender identity and sync rules                                       */
/* ------------------------------------------------------------------ */

export type SenderSettingsInput = Pick<
  OrgSettingsView,
  "senderName" | "senderEmail" | "replyTo" | "defaultCc" | "defaultBcc" | "signature"
> & {
  bankDetails?: string;
};

export async function saveSenderSettingsAction(input: SenderSettingsInput): Promise<OrgActionResult> {
  const actor = await resolveActor();
  if (!actor) return fail(await translate("emailOrg.common.error"));
  const stores = createEmailCenterStores();
  const current = (await stores.settings.getCompanySettings(actor.tenantId)) ?? defaultSettings(actor.tenantId);
  const blocked = await writeBlock(actor, current);
  if (blocked) return fail(blocked);

  const senderEmail = input.senderEmail.trim().toLowerCase();
  const replyTo = input.replyTo.trim().toLowerCase();
  const cc = normalizeEmailList(input.defaultCc);
  const bcc = normalizeEmailList(input.defaultBcc);
  const invalid = [
    ...(senderEmail && !isValidInboundAddress(senderEmail) ? [senderEmail] : []),
    ...(replyTo && !isValidInboundAddress(replyTo) ? [replyTo] : []),
    ...invalidEmailsIn(cc),
    ...invalidEmailsIn(bcc),
  ];
  if (invalid.length > 0) {
    return fail(await translate("emailOrg.sender.invalidAddresses", { addresses: invalid.join(", ") }));
  }
  if (cc.length > MAX_CHIP_ADDRESSES || bcc.length > MAX_CHIP_ADDRESSES) {
    return fail(await translate("emailOrg.common.error"));
  }
  if (typeof input.bankDetails === "string" && input.bankDetails.length > MAX_BANK_DETAILS_LENGTH) {
    return fail(await translate("emailOrg.common.error"));
  }
  if (input.senderName.trim().length > 120 || input.signature.length > MAX_SIGNATURE_LENGTH) {
    return fail(await translate("emailOrg.common.error"));
  }

  await stores.settings.upsertCompanySettings({
    ...current,
    senderName: input.senderName.trim(),
    senderEmail,
    replyTo,
    defaultCc: cc,
    defaultBcc: bcc,
    signature: input.signature,
    bankDetails: typeof input.bankDetails === "string" ? input.bankDetails.trim() : current.bankDetails,
    updatedBy: actor.email,
    updatedAt: new Date().toISOString(),
  });
  revalidateEmailSettings();
  return { ok: true, message: await translate("emailOrg.sender.saved") };
}

export type SyncRulesInput = {
  syncLookbackMinutes?: number;
  syncKeywords: string[];
};

/** Keywords stay editable in superadmin_managed mode; lookback is a setup control. */
export async function saveSyncRulesAction(input: SyncRulesInput): Promise<OrgActionResult> {
  const actor = await resolveActor();
  if (!actor) return fail(await translate("emailOrg.common.error"));
  const stores = createEmailCenterStores();
  const current = (await stores.settings.getCompanySettings(actor.tenantId)) ?? defaultSettings(actor.tenantId);
  if (!actor.canWrite) return fail(await translate("emailOrg.common.noAccess"));

  // Keywords stay editable in managed mode. Only an actual lookback change is refused.
  if (
    lookbackChangeLocked({
      managementMode: current.managementMode,
      superadmin: actor.role === "superadmin",
      currentMinutes: current.syncLookbackMinutes,
      nextMinutes: input.syncLookbackMinutes,
    })
  ) {
    return fail(await translate("emailOrg.managed.copy"));
  }
  if (input.syncLookbackMinutes !== undefined && !isValidLookbackMinutes(input.syncLookbackMinutes)) {
    return fail(await translate("emailOrg.common.error"));
  }

  const keywords = input.syncKeywords
    .map((keyword) => keyword.trim())
    .filter((keyword, index, all) => keyword !== "" && all.indexOf(keyword) === index);
  if (keywords.length > MAX_KEYWORDS || keywords.some((keyword) => keyword.length > MAX_KEYWORD_LENGTH)) {
    return fail(await translate("emailOrg.common.error"));
  }

  await stores.settings.upsertCompanySettings({
    ...current,
    syncLookbackMinutes: input.syncLookbackMinutes ?? current.syncLookbackMinutes,
    syncKeywords: keywords,
    updatedBy: actor.email,
    updatedAt: new Date().toISOString(),
  });
  revalidateEmailSettings();
  return { ok: true, message: await translate("emailOrg.keywords.saved") };
}

export type SyncNowResult = OrgActionResult & Partial<SyncNowSummary>;

/**
 * Manual "Sync now" for the company's live mailboxes (Gmail and IMAP). Resend receives by
 * webhook, so it has nothing to sync. Allowed in managed mode: it changes no setup.
 */
export async function syncMailboxNowAction(): Promise<SyncNowResult> {
  const actor = await resolveActor();
  if (!actor) return fail(await translate("emailOrg.common.error"));
  if (!actor.canWrite) return fail(await translate("emailOrg.common.noAccess"));
  const summary = await syncTenantMailboxesNow(actor.tenantId);
  if (summary.routes === 0) return { ...fail(await translate("emailOrg.sync.now.needsMailbox")), ...summary };
  if (summary.failed === 0 && summary.busy === 0 && summary.deferred === 0) return { ok: true, ...summary };
  return { ok: false, message: await translate("emailOrg.sync.now.partial"), ...summary };
}

/* ------------------------------------------------------------------ */
/* Auto-reply                                                          */
/* ------------------------------------------------------------------ */

export async function saveAutoReplyAction(input: { enabled: boolean }): Promise<OrgActionResult> {
  const actor = await resolveActor();
  if (!actor) return fail(await translate("emailOrg.common.error"));
  const stores = createEmailCenterStores();
  const settings = (await stores.settings.getCompanySettings(actor.tenantId)) ?? defaultSettings(actor.tenantId);
  const blocked = await writeBlock(actor, settings);
  if (blocked) return fail(blocked);

  if (input.enabled) {
    const view = await loadEmailCenterView();
    if (!view) return fail(await translate("emailOrg.common.noAccess"));
    const flow = deriveFlowReadiness(view);
    const lock = autoReplyLock({
      managedBySuperadmin: settings.managementMode === "superadmin_managed",
      sendReady: flow.sendReady,
      receiveReady: flow.receiveReady,
      fromVerified: flow.fromVerified,
    });
    if (lock.locked && lock.reasonKey) return fail(await translate(lock.reasonKey));
  }

  await storeAutoReplyFlag(actor.tenantId, input.enabled);
  revalidateEmailSettings();
  return { ok: true, message: await translate("emailOrg.autoReply.saved") };
}

/* ------------------------------------------------------------------ */
/* Resend Receiving request                                            */
/* ------------------------------------------------------------------ */

export async function requestInboundRouteAction(input: {
  address: string;
  channel: InboundRouteChannel;
}): Promise<OrgActionResult> {
  const actor = await resolveActor();
  if (!actor) return fail(await translate("emailOrg.common.error"));
  const stores = createEmailCenterStores();
  const settings = (await stores.settings.getCompanySettings(actor.tenantId)) ?? defaultSettings(actor.tenantId);
  const blocked = await writeBlock(actor, settings);
  if (blocked) return fail(blocked);

  if (input.channel !== "resend_org" && input.channel !== "resend_shared") {
    return fail(await translate("emailOrg.receiving.resend.invalidChannel"));
  }
  const address = input.address.trim().toLowerCase();
  if (!isValidInboundAddress(address)) {
    return fail(await translate("emailOrg.receiving.resend.invalidAddress"));
  }

  const result = await requestRoute(actor.tenantId, address, input.channel, actor.email);
  if (!result.ok) {
    const key =
      result.reason === "address_in_use"
        ? "emailOrg.receiving.resend.addressInUse"
        : result.reason === "invalid_channel"
          ? "emailOrg.receiving.resend.invalidChannel"
          : "emailOrg.receiving.resend.invalidAddress";
    return fail(await translate(key));
  }
  revalidateEmailSettings();
  return { ok: true, message: await translate("emailOrg.receiving.resend.requested") };
}

/* ------------------------------------------------------------------ */
/* Send webhook secret                                                 */
/* ------------------------------------------------------------------ */

/** "keep" reuses the stored secret. Only "replace" with a value changes it. */
export async function saveSendWebhookSecretAction(input: {
  mode: "keep" | "replace";
  secret?: string;
}): Promise<OrgActionResult> {
  const actor = await resolveActor();
  if (!actor) return fail(await translate("emailOrg.common.error"));
  const stores = createEmailCenterStores();
  const settings = (await stores.settings.getCompanySettings(actor.tenantId)) ?? defaultSettings(actor.tenantId);
  const blocked = await writeBlock(actor, settings);
  if (blocked) return fail(blocked);

  if (input.mode === "keep") {
    return { ok: true, message: await translate("emailOrg.webhook.saved") };
  }
  const secret = (input.secret ?? "").trim();
  if (secret.length < 8) return fail(await translate("emailOrg.webhook.secretRequired"));

  const providers = createProviderStore();
  const current = await providers.getCompanyProviderCredentials(actor.tenantId, "resend").catch(() => null);
  const credentials = { ...asRecord(current?.credentials), sendWebhookSecret: secret };
  await saveCompanyProviderCredentials(
    actor.tenantId,
    "resend",
    credentials,
    {
      usePlatformDefaults: current?.usePlatformDefaults ?? true,
      enabled: current?.enabled ?? true,
      updatedBy: actor.email,
    },
  );
  revalidateEmailSettings();
  return { ok: true, message: await translate("emailOrg.webhook.saved") };
}

/** Removes the stored Resend Sending webhook secret. Outreach events stop verifying until a new secret is saved. */
export async function removeSendWebhookSecretAction(): Promise<OrgActionResult> {
  const actor = await resolveActor();
  if (!actor) return fail(await translate("emailOrg.common.error"));
  const stores = createEmailCenterStores();
  const settings = (await stores.settings.getCompanySettings(actor.tenantId)) ?? defaultSettings(actor.tenantId);
  const blocked = await writeBlock(actor, settings);
  if (blocked) return fail(blocked);

  const providers = createProviderStore();
  const current = await providers.getCompanyProviderCredentials(actor.tenantId, "resend").catch(() => null);
  if (!current || !asRecord(current.credentials).sendWebhookSecret) {
    return { ok: true, message: await translate("emailOrg.webhook.removed") };
  }
  const credentials: Record<string, unknown> = { ...asRecord(current.credentials) };
  delete credentials.sendWebhookSecret;
  await saveCompanyProviderCredentials(
    actor.tenantId,
    "resend",
    credentials,
    {
      usePlatformDefaults: current.usePlatformDefaults ?? true,
      enabled: current.enabled ?? true,
      updatedBy: actor.email,
    },
  );
  revalidateEmailSettings();
  return { ok: true, message: await translate("emailOrg.webhook.removed") };
}

/* ------------------------------------------------------------------ */
/* IMAP mailboxes                                                      */
/* ------------------------------------------------------------------ */

export type ImapMailboxInput = {
  /** Set when editing an existing mailbox. */
  instanceId?: string;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  /** "keep" reuses the stored password. A blank password is never kept. */
  passwordMode: "keep" | "replace";
  password?: string;
  /** Reuse the SMTP login of one send route instead of typing a username and password. */
  reuseSmtpLogin: boolean;
  /** The send route whose login is reused: smtp_send, or one SMTP send mailbox (smtp_send:<id>). */
  reuseSmtpKey?: string;
};

/** Stored SMTP credentials of one send route a receiving setup may reuse. Null for any other route. */
async function readSendSmtpCredentials(tenantId: string, connectionKey: string): Promise<Record<string, unknown> | null> {
  if (isSmtpInstanceKey(connectionKey)) {
    return (await readSmtpMailbox(tenantId, connectionKey.slice("smtp_send:".length))) ?? null;
  }
  if (connectionKey !== "smtp_send") return null;
  return asRecord((await createProviderStore().getCompanyProviderCredentials(tenantId, "smtp").catch(() => null))?.credentials);
}

/**
 * Adds or edits an IMAP mailbox through the connection workstream, so the
 * connection state and the credentials stay in one place.
 */
export async function saveImapMailboxAction(input: ImapMailboxInput): Promise<OrgActionResult & { instanceId?: string }> {
  const actor = await resolveActor();
  if (!actor) return fail(await translate("emailOrg.common.error"));
  const stores = createEmailCenterStores();
  const settings = (await stores.settings.getCompanySettings(actor.tenantId)) ?? defaultSettings(actor.tenantId);
  const blocked = await writeBlock(actor, settings);
  if (blocked) return fail(blocked);

  const host = input.host.trim();
  const port = Math.floor(input.port);
  if (!host || host.length > 255 || /\s/.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    return fail(await translate("emailOrg.common.error"));
  }

  let username = input.username.trim();
  let password = input.password ?? "";
  if (input.reuseSmtpLogin) {
    const smtp = await readSendSmtpCredentials(actor.tenantId, input.reuseSmtpKey ?? "smtp_send");
    if (!smtp) return fail(await translate("emailOrg.common.error"));
    username = textOf(smtp.username);
    password = textOf(smtp.password);
    if (!username || !password) return fail(await translate("emailOrg.receiving.imap.reuseSmtpMissing"));
  } else {
    if (!username) return fail(await translate("emailOrg.common.required"));
    if (input.passwordMode === "replace" && !password) return fail(await translate("emailOrg.common.secretNotBlank"));
    if (input.passwordMode === "keep" && !input.instanceId) return fail(await translate("emailOrg.common.secretNotBlank"));
  }

  if (input.instanceId) {
    const passwordField = input.reuseSmtpLogin || input.passwordMode === "replace"
      ? { action: "replace" as const, value: password }
      : { action: "keep" as const };
    const saved = await saveConnectionDraftAction({
      connectionKey: `imap_mailbox:${input.instanceId}`,
      mailbox: { host, port, secure: input.secure, username, password: passwordField },
    });
    if (!saved.ok) return fail(saved.message || (await translate("emailOrg.common.error")));
    revalidateEmailSettings();
    return { ok: true, instanceId: input.instanceId, message: await translate("emailOrg.receiving.imap.saved") };
  }

  const created = await createMailboxDraftAction({ host, port, secure: input.secure, username, password });
  if (!created.ok || created.status !== "created") {
    // The mailbox limit arrives as a field error; the generic "check the details" text would hide it.
    const mailboxError = "fieldErrors" in created ? created.fieldErrors?.mailbox : undefined;
    return fail(mailboxError || created.message || (await translate("emailOrg.common.error")));
  }
  const instanceId = created.connectionKey.replace(/^imap_mailbox:/, "");
  revalidateEmailSettings();
  return { ok: true, instanceId, message: await translate("emailOrg.receiving.imap.saved") };
}

export async function removeImapMailboxAction(instanceId: string): Promise<OrgActionResult> {
  const actor = await resolveActor();
  if (!actor) return fail(await translate("emailOrg.common.error"));
  const stores = createEmailCenterStores();
  const settings = (await stores.settings.getCompanySettings(actor.tenantId)) ?? defaultSettings(actor.tenantId);
  const blocked = await writeBlock(actor, settings);
  if (blocked) return fail(blocked);

  const result = await removeMailbox(actor.tenantId, instanceId);
  if (!result.ok) return fail(await translate("emailOrg.common.error"));
  revalidateEmailSettings();
  return { ok: true, message: await translate("emailOrg.receiving.imap.removed") };
}

/* ------------------------------------------------------------------ */
/* Activity                                                            */
/* ------------------------------------------------------------------ */

export async function listActivityAction(input: {
  cursor?: string | null;
  limit?: number;
}): Promise<{ ok: true; page: ActivityPage } | { ok: false; message: string }> {
  const actor = await resolveActor();
  if (!actor || !actor.canView) return { ok: false, message: await translate("emailOrg.common.noAccess") };
  try {
    const page = await listActivity(actor.tenantId, { cursor: input.cursor ?? null, limit: input.limit });
    return { ok: true, page };
  } catch {
    return { ok: false, message: await translate("emailOrg.activity.loadError") };
  }
}

/**
 * Retry is only offered for transient failures. The ledger does not keep the
 * message body, so a retry cannot be replayed from this log yet; the caller is
 * told to send the document again.
 */
export async function retryMessageAction(messageId: string): Promise<OrgActionResult> {
  const actor = await resolveActor();
  if (!actor || !actor.canSend) return fail(await translate("emailOrg.common.noAccess"));
  const { data, error } = await getSupabaseServiceRole()
    .from("EmailMessage")
    .select("id")
    .eq("tenantId", actor.tenantId)
    .eq("id", messageId)
    .maybeSingle();
  if (error || !data) return fail(await translate("emailOrg.common.error"));
  return fail(await translate("emailOrg.common.retryUnavailable"));
}
