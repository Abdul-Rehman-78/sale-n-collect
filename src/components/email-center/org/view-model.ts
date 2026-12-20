/**
 * Pure view-model for the company Email control center (/settings/email).
 *
 * No I/O and no server-only imports, so the client components, the server
 * loader and the tests all share one derivation. Functions return i18n keys
 * (or structured states) rather than translated text; components call t().
 */

import type {
  ConnectionHealth,
  DiagnosticStage,
  EmailMessageStatus,
  ManagementMode,
  SmtpInstanceConnectionKey,
} from "@/lib/email-center/contracts";
import { isSmtpInstanceKey } from "@/lib/email-center/diagnostics/stages";
import { emailFailureMessage } from "@/lib/email-center/copy";
import { isRetryableFailureCode } from "@/lib/email-center/engine/errors";
import { isPublicMailDomain } from "@/lib/email-center/engine/from-identity";
import { DEFAULT_QUOTA_TIMEZONE } from "@/lib/email-center/quota/constants";
import type { CapacityState, PoolMode, QuotaMode } from "@/lib/email-center/quota/policy";
import type { ActivityRow } from "@/lib/email-center/activity/list";
import type { InboundRequestStatus, InboundRouteChannel } from "@/lib/email-center/store/inbound-route-store";
import type { EmailProviderKey } from "@/components/email-center/ui/email-provider-logo";

/* ------------------------------------------------------------------ */
/* Serialized view shapes (server loader -> client). No secrets.       */
/* ------------------------------------------------------------------ */

/**
 * A stage as the org loader serializes it. `message` is optional: the loader
 * does not forward it yet (backend Wave 0b populates it). The UI renders it when present.
 */
export type OrgDiagnosticStage = Pick<DiagnosticStage, "id" | "status" | "checkedAt"> & { message?: string };

export type OrgRouteView = {
  connectionKey: string;
  /** Saved SMTP settings of one SMTP send mailbox (smtp_send:<id>). Absent for every other route. */
  smtpSettings?: OrgSmtpView | null;
  health: ConnectionHealth;
  active: boolean;
  capabilities: string[];
  redactedIdentity: string;
  outboundIdentityEmail: string;
  /** The route's own From display name. Blank falls back to the company sender name. */
  outboundIdentityName: string;
  /** The route's own Reply-To address. Blank falls back to the company Reply-To. */
  replyToEmail: string;
  outboundIdentityVerifiedAt: string | null;
  deliveryInboxEmail: string;
  failureCode: string;
  diagnosticStages: OrgDiagnosticStage[];
  deliveryCodeExpiresAt: string | null;
  lastVerifiedAt: string | null;
  updatedAt: string;
};

export type OrgProviderView = {
  enabled: boolean;
  usePlatformDefaults: boolean;
  hasApiKeys: boolean;
  apiKeyCount: number;
  hasSmtpPassword: boolean;
  hasWebhookSecret: boolean;
  hasSendWebhookSecret: boolean;
  updatedAt: string;
};

export type OrgSettingsView = {
  senderName: string;
  senderEmail: string;
  replyTo: string;
  defaultCc: string[];
  defaultBcc: string[];
  signature: string;
  bankDetails: string;
  syncLookbackMinutes: number;
  syncKeywords: string[];
};

export type OrgSmtpView = {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  hasPassword: boolean;
};

export type OrgMailboxView = {
  instanceId: string;
  label: string;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  hasPassword: boolean;
  route: OrgRouteView | null;
};

export type OrgAllowanceLaneView = {
  lane: "manual" | "automation";
  limit: number | null;
  unlimited: boolean;
  used: number;
  reserved: number;
  remaining: number | null;
  warning: CapacityState;
};

export type OrgAllowanceView = {
  mode: QuotaMode;
  configuredMode: QuotaMode;
  configurationRequired: boolean;
  timezone: string;
  resetsAt: string;
  pool: PoolMode;
  lanes: OrgAllowanceLaneView[];
  pooled: OrgAllowanceLaneView | null;
};

export type OrgObservedUsageView = {
  dailyUsed: number | null;
  monthlyUsed: number | null;
  observedAt: string | null;
};

export type OrgInboundRouteView = {
  id: string;
  address: string;
  channel: InboundRouteChannel;
  active: boolean;
  requestStatus: InboundRequestStatus;
  requestedAt: string;
  reviewReason: string;
};

export type OrgEmailView = {
  tenantId: string;
  origin: string;
  managementMode: ManagementMode;
  /** settings.email.settings (write permission). */
  canWrite: boolean;
  /** settings.email.send (test send permission). */
  canSend: boolean;
  settings: OrgSettingsView;
  autoReplyEnabled: boolean;
  allowGmailOAuth: boolean;
  managedAvailable: boolean;
  /** The platform address Amekit-managed mail goes out from now, and whether a backup account carries it. Null when unknown. */
  managedSending: { fromEmail: string; usingBackup: boolean } | null;
  /** Effective active send route key (managed when no company route is active). */
  activeSendKey: string;
  routes: OrgRouteView[];
  providers: {
    resend: OrgProviderView | null;
    smtp: OrgProviderView | null;
    resend_receiving: OrgProviderView | null;
  };
  smtp: OrgSmtpView | null;
  /** The Outlook route's own SMTP settings. Separate from `smtp`, so Outlook can be removed alone. */
  outlookSmtp: OrgSmtpView | null;
  mailboxes: OrgMailboxView[];
  gmailMailbox: OrgRouteView | null;
  inboundRoutes: OrgInboundRouteView[];
  allowance: OrgAllowanceView;
  observed: OrgObservedUsageView | null;
  activity: { rows: ActivityRow[]; nextCursor: string | null };
};

/* ------------------------------------------------------------------ */
/* Health labels                                                       */
/* ------------------------------------------------------------------ */

export type HealthLabel =
  | "ready"
  | "action_needed"
  | "verifying"
  | "pending_approval"
  | "not_enabled"
  | "degraded"
  | "blocked"
  | "expired";

export const HEALTH_LABEL_KEYS: Record<HealthLabel, string> = {
  ready: "emailOrg.health.ready",
  action_needed: "emailOrg.health.actionNeeded",
  verifying: "emailOrg.health.verifying",
  pending_approval: "emailOrg.health.pendingApproval",
  not_enabled: "emailOrg.health.notEnabled",
  degraded: "emailOrg.health.degraded",
  blocked: "emailOrg.health.blocked",
  expired: "emailOrg.health.expired",
};

/** Maps the stored connection health onto the user-facing label set. */
export function healthLabelFor(health: ConnectionHealth): HealthLabel {
  switch (health) {
    case "not_configured":
      return "not_enabled";
    case "needs_verification":
      return "action_needed";
    case "verifying":
      return "verifying";
    case "ready":
      return "ready";
    case "pending_approval":
      return "pending_approval";
    case "degraded":
      return "degraded";
    case "blocked":
      return "blocked";
    case "expired":
      return "expired";
    default:
      return "action_needed";
  }
}

/** Worst-first order used when several rows feed one readiness item. */
const HEALTH_PRIORITY: readonly HealthLabel[] = [
  "blocked",
  "expired",
  "degraded",
  "action_needed",
  "pending_approval",
  "verifying",
  "not_enabled",
];

function worstLabel(labels: readonly HealthLabel[]): HealthLabel {
  for (const candidate of HEALTH_PRIORITY) {
    if (labels.includes(candidate)) return candidate;
  }
  return "not_enabled";
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

export const SEND_ROUTE_KEYS = [
  "managed_send",
  "resend_send",
  "smtp_send",
  "outlook_send",
  "gmail_send",
] as const;
export type FixedSendRouteKey = (typeof SEND_ROUTE_KEYS)[number];
/** A send route row: one of the fixed routes, or one SMTP send mailbox (smtp_send:<instanceId>). */
export type SendRouteKey = FixedSendRouteKey | SmtpInstanceConnectionKey;

export const ROUTE_TITLE_KEYS: Record<FixedSendRouteKey, string> = {
  managed_send: "emailOrg.sending.managed.title",
  resend_send: "emailOrg.sending.resend.title",
  smtp_send: "emailOrg.sending.smtp.title",
  outlook_send: "emailOrg.sending.outlook.title",
  gmail_send: "emailOrg.sending.gmail.title",
};

export const ROUTE_DESCRIPTION_KEYS: Record<FixedSendRouteKey, string> = {
  managed_send: "emailOrg.sending.managed.description",
  resend_send: "emailOrg.sending.resend.description",
  smtp_send: "emailOrg.sending.smtp.description",
  outlook_send: "emailOrg.sending.outlook.description",
  gmail_send: "emailOrg.sending.gmail.description",
};

/** Provider logo for each send route row and for its setup dialog header. */
export const PROVIDER_BY_SEND_ROUTE = {
  managed_send: "platform",
  resend_send: "resend",
  smtp_send: "smtp",
  outlook_send: "outlook",
  gmail_send: "gmail",
} as const;

/** Provider of a send route. Every SMTP mailbox is an SMTP provider. */
export function providerForSendRoute(key: string): (typeof PROVIDER_BY_SEND_ROUTE)[FixedSendRouteKey] | "smtp" {
  if (isSmtpInstanceKey(key)) return "smtp";
  return PROVIDER_BY_SEND_ROUTE[key as FixedSendRouteKey];
}

/** Routes whose setup ends in a six-digit delivery confirmation. */
const DELIVERY_CONFIRMATION_ROUTES: ReadonlySet<string> = new Set([
  "managed_send",
  "resend_send",
  "smtp_send",
  "outlook_send",
]);

/** Only the Resend send code submits itself at six digits. Other routes use the Confirm button. */
const DELIVERY_CODE_AUTO_SUBMIT_ROUTES: ReadonlySet<string> = new Set(["resend_send"]);

/**
 * Platform send routes follow their provider's delivery rules, so the superadmin platform card
 * reuses the same six-digit block: platform_resend_send acts as resend_send, and so on.
 */
const DELIVERY_RULE_ALIAS: Readonly<Record<string, string>> = {
  platform_resend_send: "resend_send",
  platform_smtp_send: "smtp_send",
};

function deliveryRuleKey(connectionKey: string): string {
  // Every SMTP send mailbox follows the SMTP delivery rule, so its code step matches the fixed SMTP route.
  if (isSmtpInstanceKey(connectionKey)) return "smtp_send";
  return DELIVERY_RULE_ALIAS[connectionKey] ?? connectionKey;
}

export function deliveryCodeAutoSubmits(connectionKey: string): boolean {
  return DELIVERY_CODE_AUTO_SUBMIT_ROUTES.has(deliveryRuleKey(connectionKey));
}

/**
 * Per-key actions for a route row. Disconnect clears the stored credentials and
 * returns the route to "not set up" (server: disconnectRoute). Remove deletes the
 * mailbox record (IMAP mailboxes only). Neither flag changes the UI yet.
 */
export type RouteActionFlags = { canDisconnect: boolean; canRemove: boolean };

const DISCONNECT_ROUTES: ReadonlySet<string> = new Set([
  "resend_send",
  "smtp_send",
  "outlook_send",
  "gmail_send",
  "gmail_mailbox",
  "resend_receiving",
]);

const IMAP_MAILBOX_KEY_PREFIX = "imap_mailbox:";

export function routeActionFlags(connectionKey: string): RouteActionFlags {
  return {
    canDisconnect: DISCONNECT_ROUTES.has(connectionKey) || isSmtpInstanceKey(connectionKey),
    canRemove: connectionKey.startsWith(IMAP_MAILBOX_KEY_PREFIX),
  };
}

export function isSendRouteKey(key: string): key is SendRouteKey {
  return (SEND_ROUTE_KEYS as readonly string[]).includes(key) || isSmtpInstanceKey(key);
}

/** True for the fixed SMTP route and for every SMTP send mailbox. Both use the SMTP form. */
export function isSmtpRouteKey(key: string): boolean {
  return key === "smtp_send" || isSmtpInstanceKey(key);
}

/** Title key for a send route. Every SMTP mailbox is titled from its saved provider, so it uses the SMTP key here. */
export function routeTitleKeyFor(key: string): string {
  if (isSmtpInstanceKey(key)) return ROUTE_TITLE_KEYS.smtp_send;
  return ROUTE_TITLE_KEYS[key as FixedSendRouteKey] ?? "emailOrg.activity.route.unknown";
}

/** Description key for a send route. */
export function routeDescriptionKeyFor(key: string): string {
  if (isSmtpInstanceKey(key)) return ROUTE_DESCRIPTION_KEYS.smtp_send;
  return ROUTE_DESCRIPTION_KEYS[key as FixedSendRouteKey] ?? "emailOrg.activity.route.unknown";
}

export function findRoute(routes: readonly OrgRouteView[], key: string): OrgRouteView | null {
  return routes.find((route) => route.connectionKey === key) ?? null;
}

/**
 * Effective active send route: the single active send row, else the managed
 * platform route when it is available (it needs no company setup).
 */
export function effectiveActiveSendKey(
  routes: readonly Pick<OrgRouteView, "connectionKey" | "active">[],
  managedAvailable: boolean,
): string {
  const active = routes.filter(
    (route) => route.active && isSendRouteKey(route.connectionKey),
  );
  if (active.length === 1) return active[0]!.connectionKey;
  return managedAvailable ? "managed_send" : "";
}

/** Replacing an active route needs confirmation ("Replace active send route?"). */
export function needsReplaceConfirm(activeKey: string, nextKey: string): boolean {
  return activeKey !== "" && activeKey !== nextKey;
}

/** Delivery confirmation (six-digit code) applies to managed, Resend, SMTP, Outlook and Gmail send. */
export function supportsDeliveryConfirmation(connectionKey: string): boolean {
  return DELIVERY_CONFIRMATION_ROUTES.has(deliveryRuleKey(connectionKey));
}

export function deliveryConfirmationNeeded(
  route: Pick<OrgRouteView, "connectionKey" | "failureCode">,
): boolean {
  if (!supportsDeliveryConfirmation(route.connectionKey)) return false;
  return (
    route.failureCode === "DELIVERY_CONFIRMATION_PENDING" ||
    route.failureCode === "DELIVERY_CONFIRMATION_REJECTED"
  );
}

/** Repair is offered when a route is blocked or needs verification (salesflow rule). */
export function needsRepair(health: ConnectionHealth): boolean {
  return health === "blocked" || health === "needs_verification";
}

/** Diagnostics show for a route that has stages or is in a failing state. */
export function showDiagnostics(route: Pick<OrgRouteView, "health" | "diagnosticStages">): boolean {
  return route.diagnosticStages.length > 0 || needsRepair(route.health);
}

/** One stage row for the diagnostic panel. `checkedAt` is null when the loader sent no time. */
export type DiagnosticStageView = {
  id: string;
  titleKey: string;
  status: DiagnosticStage["status"];
  statusKey: string;
  checkedAt: string | null;
  message: string | null;
};

export function diagnosticStageViews(stages: readonly OrgDiagnosticStage[]): DiagnosticStageView[] {
  return stages.map((stage) => ({
    id: stage.id,
    titleKey: stageTitleKey(stage.id),
    status: stage.status,
    statusKey: STAGE_STATUS_KEYS[stage.status],
    checkedAt: stage.checkedAt ? stage.checkedAt : null,
    message: stage.message?.trim() ? stage.message.trim() : null,
  }));
}

/* ------------------------------------------------------------------ */
/* Diagnostics stages                                                  */
/* ------------------------------------------------------------------ */

const STAGE_TITLE_KEYS: Record<string, string> = {
  credentials: "emailOrg.diagnostics.stage.credentials",
  connection: "emailOrg.diagnostics.stage.connection",
  sender_identity: "emailOrg.diagnostics.stage.senderIdentity",
  test_send: "emailOrg.diagnostics.stage.testSend",
  delivery_confirmation: "emailOrg.diagnostics.stage.deliveryConfirmation",
  inbound_webhook: "emailOrg.diagnostics.stage.inboundWebhook",
  mailbox_access: "emailOrg.diagnostics.stage.mailboxAccess",
  approval: "emailOrg.diagnostics.stage.approval",
};

export const STAGE_STATUS_KEYS: Record<DiagnosticStage["status"], string> = {
  passed: "emailOrg.diagnostics.passed",
  failed: "emailOrg.diagnostics.failed",
  running: "emailOrg.diagnostics.running",
  pending: "emailOrg.diagnostics.pending",
};

export function stageTitleKey(id: string): string {
  return STAGE_TITLE_KEYS[id] ?? "emailOrg.diagnostics.stage.generic";
}

/* ------------------------------------------------------------------ */
/* Readiness strip                                                     */
/* ------------------------------------------------------------------ */

export type ReadinessId = "sending" | "receiving" | "inboundRouting" | "automation";

export const READINESS_ANCHORS: Record<ReadinessId, string> = {
  sending: "email-sending",
  receiving: "email-receiving",
  inboundRouting: "email-receiving",
  automation: "email-automation",
};

export type ReadinessItem = {
  id: ReadinessId;
  titleKey: string;
  label: HealthLabel;
  labelKey: string;
  anchor: string;
};

export type ReadinessInput = {
  activeSend: Pick<OrgRouteView, "health" | "active" | "connectionKey"> | null;
  managedAvailable: boolean;
  receivingRoutes: Array<Pick<OrgRouteView, "health" | "active">>;
  inboundRoutes: Array<Pick<OrgInboundRouteView, "requestStatus" | "active">>;
  resendReceivingHealth: ConnectionHealth | null;
  quotaConfigurationRequired: boolean;
};

export function deriveSendingLabel(input: Pick<ReadinessInput, "activeSend" | "managedAvailable">): HealthLabel {
  if (input.activeSend) return healthLabelFor(input.activeSend.health);
  return input.managedAvailable ? "ready" : "not_enabled";
}

/**
 * A receive route is live only when it is ready and switched on. A ready route that is paused
 * (or never activated) is not receiving, so it reads as action needed, not ready.
 */
export function isReceiveLive(route: Pick<OrgRouteView, "health" | "active"> | null | undefined): boolean {
  return route?.health === "ready" && route.active === true;
}

export function deriveReceivingLabel(routes: Array<Pick<OrgRouteView, "health" | "active">>): HealthLabel {
  if (routes.length === 0) return "not_enabled";
  const labels = routes.map((route) =>
    route.health === "ready" && !route.active ? "action_needed" : healthLabelFor(route.health),
  );
  if (labels.includes("ready")) return "ready";
  return worstLabel(labels);
}

export function deriveInboundRoutingLabel(input: Pick<ReadinessInput, "inboundRoutes" | "resendReceivingHealth">): HealthLabel {
  const routes = input.inboundRoutes;
  const approved = routes.some((route) => route.requestStatus === "approved" && route.active);
  if (approved && input.resendReceivingHealth === "ready") return "ready";
  if (routes.some((route) => route.requestStatus === "pending")) return "pending_approval";
  if (approved) {
    return input.resendReceivingHealth ? healthLabelFor(input.resendReceivingHealth) : "action_needed";
  }
  if (routes.some((route) => route.requestStatus === "rejected" || route.requestStatus === "revoked")) {
    return "blocked";
  }
  return "not_enabled";
}

export function deriveAutomationLabel(sending: HealthLabel, quotaConfigurationRequired: boolean): HealthLabel {
  if (sending !== "ready") return "not_enabled";
  return quotaConfigurationRequired ? "action_needed" : "ready";
}

export function readinessStrip(input: ReadinessInput): ReadinessItem[] {
  const sending = deriveSendingLabel(input);
  const labels: Record<ReadinessId, HealthLabel> = {
    sending,
    receiving: deriveReceivingLabel(input.receivingRoutes),
    inboundRouting: deriveInboundRoutingLabel(input),
    automation: deriveAutomationLabel(sending, input.quotaConfigurationRequired),
  };
  const titles: Record<ReadinessId, string> = {
    sending: "emailOrg.readiness.sending",
    receiving: "emailOrg.readiness.receiving",
    inboundRouting: "emailOrg.readiness.inboundRouting",
    automation: "emailOrg.readiness.automation",
  };
  return (Object.keys(labels) as ReadinessId[]).map((id) => ({
    id,
    titleKey: titles[id],
    label: labels[id],
    labelKey: HEALTH_LABEL_KEYS[labels[id]],
    anchor: READINESS_ANCHORS[id],
  }));
}

/* ------------------------------------------------------------------ */
/* Allowance                                                           */
/* ------------------------------------------------------------------ */

const QUOTA_MODE_KEYS: Record<QuotaMode, { label: string }> = {
  off: { label: "emailOrg.allowance.mode.off" },
  observe: { label: "emailOrg.allowance.mode.observe" },
  enforce: { label: "emailOrg.allowance.mode.enforce" },
};

export function allowanceModeKeys(mode: QuotaMode): { label: string } {
  return QUOTA_MODE_KEYS[mode];
}

/** Notice for a lane's warning level. Null when the lane is comfortably under its limit. */
export function allowanceNoticeKey(state: CapacityState): string | null {
  switch (state) {
    case "warning80":
      return "emailOrg.allowance.warning80";
    case "warning90":
      return "emailOrg.allowance.warning90";
    case "blocked":
      return "emailOrg.allowance.blocked";
    case "unknown":
      return "emailOrg.allowance.unknown";
    default:
      return null;
  }
}

/** Share of the day's limit used (used + reserved), capped at 100. Null when unlimited. */
export function lanePercent(lane: Pick<OrgAllowanceLaneView, "limit" | "used" | "reserved" | "unlimited">): number | null {
  if (lane.unlimited || lane.limit === null) return null;
  if (lane.limit <= 0) return 100;
  const committed = lane.used + lane.reserved;
  return Math.min(100, Math.floor((committed * 100) / lane.limit));
}

export function laneLabelKey(lane: OrgAllowanceLaneView["lane"]): string {
  return lane === "manual" ? "emailOrg.allowance.lane.manual" : "emailOrg.allowance.lane.automation";
}

/** Enforce is only in force once the policy is confirmed; otherwise it reads as observe. */
export function allowanceModeIsEffective(allowance: Pick<OrgAllowanceView, "mode" | "configuredMode">): boolean {
  return allowance.mode === allowance.configuredMode;
}

/** Resend observed usage: freshness of the last header observation. */
export type Freshness = "live" | "recent" | "stale" | "never";

export const FRESHNESS_LIVE_MS = 5 * 60 * 1000;
export const FRESHNESS_RECENT_MS = 15 * 60 * 1000;

export function freshnessFor(observedAt: string | null, nowMs: number): Freshness {
  if (!observedAt) return "never";
  const observed = Date.parse(observedAt);
  if (Number.isNaN(observed)) return "never";
  const age = nowMs - observed;
  if (age < FRESHNESS_LIVE_MS) return "live";
  if (age < FRESHNESS_RECENT_MS) return "recent";
  return "stale";
}

export const FRESHNESS_LABEL_KEYS: Record<Freshness, string> = {
  live: "emailOrg.allowance.observed.live",
  recent: "emailOrg.allowance.observed.recent",
  stale: "emailOrg.allowance.observed.stale",
  never: "emailOrg.allowance.observed.never",
};

/** Formats the reset instant in the policy timezone, e.g. "08 Nov, 00:00". */
export function formatResetTime(iso: string, timezone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/* ------------------------------------------------------------------ */
/* Inbound channels and keyword rules                                  */
/* ------------------------------------------------------------------ */

export type InboundChannel = "gmail" | "imap" | "resend_org" | "resend_shared";

export const INBOUND_CHANNEL_KEYS: Record<InboundChannel, string> = {
  gmail: "emailOrg.channel.gmail",
  imap: "emailOrg.channel.imap",
  resend_org: "emailOrg.channel.resendOrg",
  resend_shared: "emailOrg.channel.resendShared",
};

/** Inbound channels that are ready to receive mail, derived from the readiness inputs. */
export function readyInboundChannels(input: {
  gmailReady: boolean;
  imapReady: boolean;
  resendOrgReady: boolean;
  resendSharedReady: boolean;
}): InboundChannel[] {
  const channels: InboundChannel[] = [];
  if (input.gmailReady) channels.push("gmail");
  if (input.imapReady) channels.push("imap");
  if (input.resendOrgReady) channels.push("resend_org");
  if (input.resendSharedReady) channels.push("resend_shared");
  return channels;
}

export type KeywordHelp = {
  /** True when keyword rules have no receiving channel to apply to. */
  locked: boolean;
  helpKey: string;
  channels: InboundChannel[];
};

/** Help text names exactly the channels the keywords apply to. */
export function keywordHelp(readyChannels: readonly InboundChannel[]): KeywordHelp {
  if (readyChannels.length === 0) {
    return { locked: true, helpKey: "emailOrg.keywords.helpLocked", channels: [] };
  }
  return {
    locked: false,
    helpKey: "emailOrg.keywords.helpChannels",
    channels: [...readyChannels],
  };
}

/* ------------------------------------------------------------------ */
/* Locks and managed mode                                              */
/* ------------------------------------------------------------------ */

export type LockReason = "superadmin" | "send" | "receive" | "from";

export type LockState = {
  locked: boolean;
  reason: LockReason | null;
  reasonKey: string | null;
};

const LOCK_REASON_KEYS: Record<LockReason, string> = {
  superadmin: "emailOrg.autoReply.lockedSuperadmin",
  send: "emailOrg.autoReply.lockedSend",
  receive: "emailOrg.autoReply.lockedReceive",
  from: "emailOrg.autoReply.lockedFrom",
};

/**
 * Auto-reply stays locked until send, receive and a verified From identity are
 * ready. Superadmin management is reported first because it overrides the rest.
 */
export function autoReplyLock(input: {
  managedBySuperadmin: boolean;
  sendReady: boolean;
  receiveReady: boolean;
  fromVerified: boolean;
}): LockState {
  let reason: LockReason | null = null;
  if (input.managedBySuperadmin) reason = "superadmin";
  else if (!input.sendReady) reason = "send";
  else if (!input.receiveReady) reason = "receive";
  else if (!input.fromVerified) reason = "from";
  return {
    locked: reason !== null,
    reason,
    reasonKey: reason ? LOCK_REASON_KEYS[reason] : null,
  };
}

export type ManagedFlags = {
  /** Setup controls (sender identity, routes, receiving, sync, webhook secret) are read-only. */
  setupReadOnly: boolean;
  /** Badge and copy shown when Superadmin manages email setup. */
  managedBadge: boolean;
  keywordsEditable: boolean;
  testSendAvailable: boolean;
  autoReplyManagedBySuperadmin: boolean;
};

/**
 * Whether a save may change the sync lookback. Managed companies cannot change it. Keywords stay
 * editable, so a save that leaves the lookback alone (or omits it) is never refused.
 */
export function lookbackChangeLocked(input: {
  managementMode: ManagementMode;
  superadmin: boolean;
  currentMinutes: number;
  nextMinutes: number | undefined;
}): boolean {
  if (input.nextMinutes === undefined || input.nextMinutes === input.currentMinutes) return false;
  return input.managementMode === "superadmin_managed" && !input.superadmin;
}

/**
 * Read-only flags for the setup controls. In superadmin_managed mode every setup
 * control is read-only; inbound keyword rules and test send stay available.
 */
export function managedFlags(input: {
  managementMode: ManagementMode;
  canWrite: boolean;
  canSend: boolean;
}): ManagedFlags {
  const managed = input.managementMode === "superadmin_managed";
  return {
    setupReadOnly: managed || !input.canWrite,
    managedBadge: managed,
    keywordsEditable: input.canWrite,
    testSendAvailable: input.canSend,
    autoReplyManagedBySuperadmin: managed,
  };
}

export const MANAGED_BADGE_KEY = "emailOrg.managed.badge";
export const MANAGED_COPY_KEY = "emailOrg.managed.copy";

/* ------------------------------------------------------------------ */
/* Resend Receiving                                                    */
/* ------------------------------------------------------------------ */

export const RESEND_PENDING_REFRESH_SECONDS = 12;

export type ResendReceivingStage = "none" | "pending" | "approved" | "rejected" | "revoked";

/** The live request (pending or approved) wins; otherwise the newest closed request. */
export function resendReceivingStage(routes: readonly OrgInboundRouteView[]): {
  stage: ResendReceivingStage;
  route: OrgInboundRouteView | null;
} {
  const live = routes.find((route) => route.requestStatus === "pending" || route.requestStatus === "approved");
  if (live) return { stage: live.requestStatus as ResendReceivingStage, route: live };
  const closed = routes[0] ?? null;
  if (!closed) return { stage: "none", route: null };
  return { stage: closed.requestStatus as ResendReceivingStage, route: closed };
}

export const INBOUND_CHANNEL_OPTIONS: ReadonlyArray<{ value: InboundRouteChannel; labelKey: string }> = [
  { value: "resend_org", labelKey: "emailOrg.receiving.channel.organization" },
  { value: "resend_shared", labelKey: "emailOrg.receiving.channel.shared" },
];

/** Address rule for Resend Receiving requests. */
export function isValidInboundAddress(address: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.trim());
}

export function webhookUrl(origin: string, path: string): string {
  return `${origin.replace(/\/$/, "")}${path}`;
}

export function resendInboundWebhookUrl(origin: string, tenantId: string): string {
  return webhookUrl(origin, `/api/webhooks/resend-inbound/${tenantId}`);
}

export function resendSendWebhookUrl(origin: string, tenantId: string): string {
  return webhookUrl(origin, `/api/webhooks/resend-send/${tenantId}`);
}

/* ------------------------------------------------------------------ */
/* Delivery confirmation                                               */
/* ------------------------------------------------------------------ */

export const DELIVERY_CODE_COOLDOWN_SECONDS = 30;

/** Seconds left before the code can be resent. Zero when no send is recorded or the cooldown ended. */
export function cooldownRemaining(lastSentAtMs: number | null, nowMs: number): number {
  if (lastSentAtMs === null) return 0;
  const elapsed = Math.floor((nowMs - lastSentAtMs) / 1000);
  return Math.max(0, DELIVERY_CODE_COOLDOWN_SECONDS - elapsed);
}

export type DeliveryInboxRule =
  | { ok: true }
  | { ok: false; reasonKey: "emailOrg.delivery.required" | "emailOrg.delivery.invalid" | "emailOrg.delivery.publicDomain" };

/** The delivery inbox must be a custom-domain address; public mail domains cannot receive the test. */
export function deliveryInboxRule(email: string): DeliveryInboxRule {
  const value = email.trim().toLowerCase();
  if (!value) return { ok: false, reasonKey: "emailOrg.delivery.required" };
  if (!isValidInboundAddress(value)) return { ok: false, reasonKey: "emailOrg.delivery.invalid" };
  if (isPublicMailDomain(value)) return { ok: false, reasonKey: "emailOrg.delivery.publicDomain" };
  return { ok: true };
}

export const DELIVERY_CODE_PATTERN = /^\d{6}$/;

/* ------------------------------------------------------------------ */
/* Failure copy and activity                                           */
/* ------------------------------------------------------------------ */

/** Failure codes render through EMAIL_FAILURE_MESSAGES, never raw provider text. */
export function failureMessageFor(code: string): string {
  return code ? emailFailureMessage(code) : "";
}

const MESSAGE_STATUS_KEYS: Record<EmailMessageStatus, string> = {
  queued: "emailOrg.status.queued",
  sent: "emailOrg.status.sent",
  delivered: "emailOrg.status.delivered",
  bounced: "emailOrg.status.bounced",
  complained: "emailOrg.status.complained",
  failed: "emailOrg.status.failed",
  opened: "emailOrg.status.opened",
  received: "emailOrg.status.received",
  blocked: "emailOrg.status.blocked",
};

export function activityStatusKey(status: string): string {
  return (MESSAGE_STATUS_KEYS as Record<string, string>)[status] ?? "emailOrg.status.unknown";
}

/** Status tone for the badge: success, warning, danger or neutral. */
export function activityStatusTone(status: string): "success" | "warning" | "danger" | "muted" {
  if (status === "delivered" || status === "opened" || status === "received" || status === "sent") return "success";
  if (status === "failed" || status === "bounced" || status === "complained" || status === "blocked") return "danger";
  if (status === "queued") return "warning";
  return "muted";
}

export function activityDirectionKey(direction: string): string {
  return direction === "inbound" ? "emailOrg.activity.inbound" : "emailOrg.activity.outbound";
}

/**
 * Provider whose logo marks an activity row: the route the message went out on (outbound) or
 * came in on (inbound). Platform sends and env routes use the Amekit Sales and Collect logo. An IMAP mailbox has
 * no host on the row, so it shows the IMAP monogram. An unknown route falls back to "@".
 */
export function activityProviderKey(row: Pick<ActivityRow, "connectionKey" | "usedPlatformFallback">): EmailProviderKey {
  const key = row.connectionKey;
  if (row.usedPlatformFallback || key.startsWith("platform_") || key.startsWith("env_") || key === "managed_send") {
    return "platform";
  }
  if (key.startsWith(IMAP_MAILBOX_KEY_PREFIX)) return "imap";
  if (key === "gmail_send" || key === "gmail_mailbox") return "gmail";
  if (key === "resend_send" || key === "resend_receiving") return "resend";
  if (key === "smtp_send" || isSmtpInstanceKey(key)) return "smtp";
  if (key === "outlook_send") return "outlook";
  return "custom";
}

/** A saved SMTP send login that IMAP receiving may reuse. `key` is the send route it belongs to. */
export type SmtpLogin = { key: string; host: string; username: string };

/** Every saved SMTP send login: the fixed SMTP route and each SMTP send mailbox. Only logins with a password count. */
export function smtpLogins(view: Pick<OrgEmailView, "smtp" | "routes">): SmtpLogin[] {
  const logins: SmtpLogin[] = [];
  if (view.smtp?.username && view.smtp.hasPassword) {
    logins.push({ key: "smtp_send", host: view.smtp.host, username: view.smtp.username });
  }
  for (const route of view.routes) {
    const settings = route.smtpSettings;
    if (isSmtpInstanceKey(route.connectionKey) && settings?.username && settings.hasPassword) {
      logins.push({ key: route.connectionKey, host: settings.host, username: settings.username });
    }
  }
  return logins;
}

/**
 * The first SMTP login IMAP receiving can reuse: its provider matches (matchesHost), and no other
 * mailbox already receives through that address. Null when there is none.
 */
export function reusableSmtpLogins(
  view: Pick<OrgEmailView, "smtp" | "routes" | "mailboxes">,
  mailboxInstanceId: string | null,
  matchesHost: (host: string) => boolean,
): SmtpLogin[] {
  const receiving = new Set(
    view.mailboxes
      .filter((entry) => entry.instanceId !== mailboxInstanceId)
      .map((entry) => entry.username.trim().toLowerCase()),
  );
  return smtpLogins(view).filter(
    (login) => matchesHost(login.host) && !receiving.has(login.username.trim().toLowerCase()),
  );
}

export function reusableSmtpLogin(
  view: Pick<OrgEmailView, "smtp" | "routes" | "mailboxes">,
  mailboxInstanceId: string | null,
  matchesHost: (host: string) => boolean,
): SmtpLogin | null {
  return reusableSmtpLogins(view, mailboxInstanceId, matchesHost)[0] ?? null;
}

/**
 * Mailbox host for each route that has one, keyed by connection key. Lets an SMTP or IMAP row show
 * the vendor logo for its server (Gmail, Outlook, Hostinger, GoDaddy). Routes without a host are omitted.
 */
export function activityRouteHosts(view: Pick<OrgEmailView, "smtp" | "outlookSmtp" | "mailboxes" | "routes">): Record<string, string> {
  const hosts: Record<string, string> = {};
  if (view.smtp?.host) hosts.smtp_send = view.smtp.host;
  if (view.outlookSmtp?.host) hosts.outlook_send = view.outlookSmtp.host;
  // Each SMTP send mailbox has its own saved host, which picks its provider logo and name.
  for (const route of view.routes) {
    if (isSmtpInstanceKey(route.connectionKey) && route.smtpSettings?.host) hosts[route.connectionKey] = route.smtpSettings.host;
  }
  for (const mailbox of view.mailboxes) {
    if (mailbox.host) hosts[`${IMAP_MAILBOX_KEY_PREFIX}${mailbox.instanceId}`] = mailbox.host;
  }
  return hosts;
}

/** Translation key for the route a message went out on. Platform and env routes share one label. */
export function activityRouteKey(connectionKey: string, usedPlatformFallback: boolean): string {
  if (usedPlatformFallback || connectionKey.startsWith("platform_") || connectionKey.startsWith("env_")) {
    return "emailOrg.activity.route.platform";
  }
  if (isSmtpInstanceKey(connectionKey)) return ROUTE_TITLE_KEYS.smtp_send;
  if (connectionKey in ROUTE_TITLE_KEYS) return ROUTE_TITLE_KEYS[connectionKey as FixedSendRouteKey];
  return "emailOrg.activity.route.unknown";
}

/**
 * A failed outbound row can be retried only when its failure is transient. The
 * ledger does not keep the message body, so the UI shows the button disabled.
 */
export function isRetryEligible(row: { direction: string; status: string; errorCode: string }): boolean {
  if (row.direction !== "outbound" || row.status !== "failed") return false;
  if (!row.errorCode) return false;
  return isRetryableFailureCode(row.errorCode as Parameters<typeof isRetryableFailureCode>[0]);
}

/* ------------------------------------------------------------------ */
/* Settings validation                                                 */
/* ------------------------------------------------------------------ */

export const SYNC_LOOKBACK_OPTIONS = [
  { minutes: 15, labelKey: "emailOrg.sync.lookback.15m" },
  { minutes: 60, labelKey: "emailOrg.sync.lookback.1h" },
  { minutes: 360, labelKey: "emailOrg.sync.lookback.6h" },
  { minutes: 1440, labelKey: "emailOrg.sync.lookback.24h" },
  { minutes: 10080, labelKey: "emailOrg.sync.lookback.7d" },
] as const;

export function isValidLookbackMinutes(minutes: number): boolean {
  return SYNC_LOOKBACK_OPTIONS.some((option) => option.minutes === minutes);
}

export const MAX_IMAP_MAILBOXES_UI = 10;

/** Trims, lowercases emails, drops blanks and duplicates while keeping order. */
export function normalizeEmailList(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim().toLowerCase();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

export function invalidEmailsIn(values: readonly string[]): string[] {
  return normalizeEmailList(values).filter((value) => !isValidInboundAddress(value));
}

/* ------------------------------------------------------------------ */
/* Derived from the full view (shared by the UI and the server actions) */
/* ------------------------------------------------------------------ */

/** Readiness inputs for the strip, built from one loaded view. */
export function readinessInputFromView(view: OrgEmailView): ReadinessInput {
  const receivingRoutes = [
    findRoute(view.routes, "gmail_mailbox"),
    ...view.mailboxes.map((mailbox) => mailbox.route),
  ].filter((route): route is OrgRouteView => route !== null);
  return {
    activeSend: findRoute(view.routes, view.activeSendKey),
    managedAvailable: view.managedAvailable,
    receivingRoutes,
    inboundRoutes: view.inboundRoutes,
    resendReceivingHealth: findRoute(view.routes, "resend_receiving")?.health ?? null,
    quotaConfigurationRequired: view.allowance.configurationRequired,
  };
}

export type FlowReadiness = {
  sendReady: boolean;
  fromVerified: boolean;
  receiveReady: boolean;
  readyChannels: InboundChannel[];
};

/**
 * What the keyword rules and auto-reply depend on. Managed sending counts as ready
 * and verified when the platform route is available.
 */
export function deriveFlowReadiness(view: OrgEmailView): FlowReadiness {
  const managed = view.activeSendKey === "managed_send";
  const active = findRoute(view.routes, view.activeSendKey);
  const sendReady = managed ? view.managedAvailable : active?.health === "ready";
  const fromVerified = managed ? view.managedAvailable : Boolean(active?.outboundIdentityVerifiedAt);

  const gmailReady = isReceiveLive(findRoute(view.routes, "gmail_mailbox"));
  const imapReady = view.mailboxes.some((mailbox) => isReceiveLive(mailbox.route));
  const resendReceivingReady = isReceiveLive(findRoute(view.routes, "resend_receiving"));
  const approved = (channel: InboundRouteChannel) =>
    view.inboundRoutes.some((route) => route.channel === channel && route.requestStatus === "approved" && route.active);
  const readyChannels = readyInboundChannels({
    gmailReady,
    imapReady,
    resendOrgReady: resendReceivingReady && approved("resend_org"),
    resendSharedReady: resendReceivingReady && approved("resend_shared"),
  });
  return {
    sendReady,
    fromVerified,
    receiveReady: readyChannels.length > 0,
    readyChannels,
  };
}

/** Local time for the activity ledger, fixed to the company default zone so server and client agree. */
export function formatActivityTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: DEFAULT_QUOTA_TIMEZONE,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** Clock only (HH:MM) in the company zone, for rows already grouped under a day heading. */
export function formatActivityClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: DEFAULT_QUOTA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** Day heading date for an older day, e.g. "05 Nov 2026", in the company zone. */
function formatActivityDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: DEFAULT_QUOTA_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** Calendar day key (YYYY-MM-DD) in the company zone. Empty for an invalid timestamp. */
function activityDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_QUOTA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export type ActivityFilter = "all" | "outbound" | "inbound" | "failed";

export const ACTIVITY_FILTERS: readonly ActivityFilter[] = ["all", "outbound", "inbound", "failed"];

/** Filter applied to the loaded rows. "Failed" is any danger-tone status (failed, bounced, complained, blocked). */
export function activityMatchesFilter(row: Pick<ActivityRow, "direction" | "status">, filter: ActivityFilter): boolean {
  switch (filter) {
    case "outbound":
      return row.direction === "outbound";
    case "inbound":
      return row.direction === "inbound";
    case "failed":
      return activityStatusTone(row.status) === "danger";
    default:
      return true;
  }
}

/** Count per filter over the loaded rows, shown on each filter control. */
export function activityFilterCounts(rows: readonly Pick<ActivityRow, "direction" | "status">[]): Record<ActivityFilter, number> {
  return {
    all: rows.length,
    outbound: rows.filter((row) => activityMatchesFilter(row, "outbound")).length,
    inbound: rows.filter((row) => activityMatchesFilter(row, "inbound")).length,
    failed: rows.filter((row) => activityMatchesFilter(row, "failed")).length,
  };
}

export type ActivityDayGroup<T extends Pick<ActivityRow, "createdAt">> = {
  key: string;
  /** Translation key for "Today" or "Yesterday". Null for an older day, which uses dateLabel. */
  labelKey: string | null;
  dateLabel: string;
  rows: T[];
};

/**
 * Groups rows under Today, Yesterday, then each older calendar day, in the company zone.
 * Keeps the input order, so newest-first input gives newest-first groups.
 */
export function groupActivityByDay<T extends Pick<ActivityRow, "createdAt">>(
  rows: readonly T[],
  nowMs: number,
): ActivityDayGroup<T>[] {
  const todayKey = activityDayKey(new Date(nowMs).toISOString());
  const yesterdayKey = activityDayKey(new Date(nowMs - 24 * 60 * 60 * 1000).toISOString());
  const groups = new Map<string, ActivityDayGroup<T>>();
  for (const row of rows) {
    const key = activityDayKey(row.createdAt);
    let group = groups.get(key);
    if (!group) {
      const isToday = key === todayKey;
      const isYesterday = key === yesterdayKey;
      group = {
        key,
        labelKey: isToday ? "emailOrg.activity.today" : isYesterday ? "emailOrg.activity.yesterday" : null,
        dateLabel: isToday || isYesterday ? "" : formatActivityDay(row.createdAt),
        rows: [],
      };
      groups.set(key, group);
    }
    group.rows.push(row);
  }
  return [...groups.values()];
}

/* ------------------------------------------------------------------ */
/* Page layout helpers (route rows, switches, rules, Outreach, Automation) */
/* ------------------------------------------------------------------ */

/** Shared health-state name for healthToneFor(), per the readiness and row label. */
const HEALTH_STATE_FOR_LABEL: Record<HealthLabel, string> = {
  ready: "ready",
  action_needed: "needs_verification",
  verifying: "verifying",
  pending_approval: "pending_approval",
  not_enabled: "not_configured",
  degraded: "degraded",
  blocked: "blocked",
  expired: "expired",
};

export function healthStateForLabel(label: HealthLabel): string {
  return HEALTH_STATE_FOR_LABEL[label];
}

/**
 * Send routes a company can add from "Add another send channel". Outlook is not here:
 * it is a preset tab inside the SMTP form (smtp_send). Existing outlook_send rows still work.
 */
export const ADDABLE_SEND_KEYS: readonly SendRouteKey[] = ["resend_send", "smtp_send", "gmail_send"];

/** Send routes shown as rows: the managed platform route always, company routes once they exist. */
/**
 * A route that is cleared to not_configured reads as absent: a disconnected Gmail route brings the
 * Connect entry back, and a removed or never-finished send setup (any provider) leaves the list.
 * Ready and in-progress routes keep their rows.
 */
export function withoutDisconnectedGmail<T extends Pick<OrgRouteView, "connectionKey" | "health">>(routes: readonly T[]): T[] {
  return routes.filter((route) => {
    if (route.health !== "not_configured") return true;
    if (route.connectionKey === "gmail_send" || route.connectionKey === "gmail_mailbox") return false;
    // Managed platform route is always shown. Every other send route is removed once it is cleared.
    return route.connectionKey === "managed_send" || !isSendRouteKey(route.connectionKey);
  });
}

export function sendRouteRows(routes: readonly Pick<OrgRouteView, "connectionKey" | "health">[]): SendRouteKey[] {
  const fixed = SEND_ROUTE_KEYS.filter(
    (key) => key === "managed_send" || routes.some((route) => route.connectionKey === key),
  );
  // Each SMTP send mailbox is its own row. A mailbox that was removed reads as not configured and is left out.
  const mailboxes = routes
    .filter((route) => isSmtpInstanceKey(route.connectionKey) && route.health !== "not_configured")
    .map((route) => route.connectionKey as SmtpInstanceConnectionKey);
  return [...fixed, ...mailboxes];
}

/** Addable send routes that have no row yet. */
export function addableSendRoutes(routes: readonly Pick<OrgRouteView, "connectionKey">[]): SendRouteKey[] {
  return ADDABLE_SEND_KEYS.filter((key) => !routes.some((route) => route.connectionKey === key));
}

export type SwitchAction = "activate" | "pause" | "none";

export type RouteSwitchModel = {
  checked: boolean;
  disabled: boolean;
  /** What a change does: activate the route, pause it, or nothing (disabled). */
  action: SwitchAction;
  /** i18n key for the accessible name. */
  ariaKey: string;
  /** i18n key for the visible reason when the switch is disabled, or null. */
  reasonKey: string | null;
};

export const SWITCH_ARIA_KEYS = {
  setActive: "emailOrg.switch.setActive",
  disableActive: "emailOrg.switch.disableActive",
  disableReceive: "emailOrg.switch.disableReceive",
} as const;

/**
 * Active send route switch. On = this route sends company email. Turning it off
 * pauses the route (a reason is required). Off routes switch on only when verified.
 */
export function sendSwitchModel(input: {
  key: SendRouteKey;
  route: Pick<OrgRouteView, "health"> | null;
  isActive: boolean;
  managedAvailable: boolean;
  readOnly: boolean;
}): RouteSwitchModel {
  const { key, route, isActive, managedAvailable, readOnly } = input;
  const ariaKey = isActive ? SWITCH_ARIA_KEYS.disableActive : SWITCH_ARIA_KEYS.setActive;
  if (readOnly) {
    return { checked: isActive, disabled: true, action: "none", ariaKey, reasonKey: "emailOrg.switch.managed" };
  }
  if (isActive) {
    // The platform route is the fallback when no company route is active, so it cannot be paused.
    if (key === "managed_send") {
      return { checked: true, disabled: true, action: "none", ariaKey, reasonKey: null };
    }
    return { checked: true, disabled: false, action: "pause", ariaKey, reasonKey: null };
  }
  if (key === "managed_send") {
    if (!managedAvailable) {
      return { checked: false, disabled: true, action: "none", ariaKey, reasonKey: "emailOrg.sending.managed.unavailable" };
    }
    return { checked: false, disabled: false, action: "activate", ariaKey, reasonKey: null };
  }
  if (route?.health !== "ready") {
    return { checked: false, disabled: true, action: "none", ariaKey, reasonKey: "emailOrg.switch.verifyFirst" };
  }
  return { checked: false, disabled: false, action: "activate", ariaKey, reasonKey: null };
}

/**
 * Receive switch. On = the mailbox syncs. Turning it off pauses sync (a reason is
 * required). There is no resume action for receive routes yet, so a paused mailbox
 * stays off and says so.
 */
export function receiveSwitchModel(input: { route: Pick<OrgRouteView, "active" | "health">; readOnly: boolean }): RouteSwitchModel {
  const { route, readOnly } = input;
  const ariaKey = SWITCH_ARIA_KEYS.disableReceive;
  if (readOnly) {
    return { checked: route.active, disabled: true, action: "none", ariaKey, reasonKey: "emailOrg.switch.managed" };
  }
  if (route.active) {
    return { checked: true, disabled: false, action: "pause", ariaKey, reasonKey: null };
  }
  if (route.health !== "ready") {
    return { checked: false, disabled: true, action: "none", ariaKey, reasonKey: "emailOrg.switch.verifyFirst" };
  }
  // Receiving does not depend on the send route, so a ready paused mailbox can be turned back on.
  return { checked: false, disabled: false, action: "activate", ariaKey, reasonKey: null };
}

/** Why "Activate" is disabled in the route setup dialog, or null when it can be used. */
export function activateBlockReasonKey(route: Pick<OrgRouteView, "health"> | null): string | null {
  if (!route) return "emailOrg.route.activateNeedsSave";
  if (route.health !== "ready") return "emailOrg.route.activateNeedsVerify";
  return null;
}

/** Readiness tiles offer "Set up" until the item is ready. */
export function readinessNeedsSetup(label: HealthLabel): boolean {
  return label !== "ready";
}

export type OutreachModel = {
  /** The Outreach delivery events card shows when Resend sending is ready or a secret is stored. */
  visible: boolean;
  /** Secret controls are editable (org admin, not superadmin-managed). */
  editable: boolean;
  reasonKey: string | null;
};

export function outreachEventsModel(input: {
  resendSendReady: boolean;
  hasSecret: boolean;
  readOnly: boolean;
}): OutreachModel {
  const visible = input.resendSendReady || input.hasSecret;
  return {
    visible,
    editable: visible && !input.readOnly,
    reasonKey: input.readOnly ? "emailOrg.switch.managed" : null,
  };
}

/** Inbound rules (sync lookback and shared keywords) have unsaved changes. */
export function inboundRulesDirty(
  saved: { syncLookbackMinutes: number; syncKeywords: readonly string[] },
  draft: { syncLookbackMinutes: number; syncKeywords: readonly string[] },
): boolean {
  if (saved.syncLookbackMinutes !== draft.syncLookbackMinutes) return true;
  if (saved.syncKeywords.length !== draft.syncKeywords.length) return true;
  return saved.syncKeywords.some((keyword, index) => keyword !== draft.syncKeywords[index]);
}

/** Joins the non-empty parts of a row subline, for example "address · date". */
export function joinSubline(parts: readonly (string | null | undefined)[]): string {
  return parts.filter((part): part is string => typeof part === "string" && part.trim() !== "").join(" · ");
}

/** Last date a route was verified, or last changed. Empty when unknown. */
export function routeDateLabel(route: Pick<OrgRouteView, "lastVerifiedAt" | "updatedAt">): string {
  const iso = route.lastVerifiedAt ?? route.updatedAt;
  return iso ? formatActivityTime(iso) : "";
}

/** Reason text for a pause, enforced server side as 1 to 200 characters. */
export const PAUSE_REASON_MAX = 200;

export function pauseReasonError(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return "emailOrg.pause.reasonRequired";
  if (trimmed.length > PAUSE_REASON_MAX) return "emailOrg.pause.reasonTooLong";
  return null;
}
