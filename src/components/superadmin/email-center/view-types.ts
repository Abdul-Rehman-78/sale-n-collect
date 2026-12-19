/**
 * Serializable shapes shared by the superadmin email server actions and components.
 * Types only. Nothing here carries plaintext or ciphertext: secrets reach the
 * browser as presence flags.
 */

import type { CapacityState, PoolMode, QuotaMode } from "@/lib/email-center/quota/policy";
import type { ConnectionCapability, ConnectionHealth, PlatformConnectionKey } from "@/lib/email-center/contracts";
import type { CompanyAccessPolicy } from "./access-rules";
import type { EmailQuotaDefaults } from "./quota-defaults";
import type { QuotaPolicyView } from "./quota-form";
import type { RequestQueueRow } from "./request-queue";
import type { PlatformProviderName } from "./platform-connections";

export type EmailActionCode =
  | "invalid_input"
  | "not_ready"
  | "replace_required"
  | "reason_required"
  | "not_active"
  | "not_found"
  | "invalid_transition"
  | "config_required"
  | "mailbox_limit"
  | "failed";

export type EmailActionResult<T extends object = object> =
  | ({ ok: true; status?: string; message?: string } & T)
  | { ok: false; code: EmailActionCode; message: string; activeKey?: string };

/** One stage of a route's connection check, as the superadmin sees it. `message` is the waiting instruction when present. */
export type ConnectionDiagnosticStage = {
  id: string;
  status: "pending" | "running" | "passed" | "failed";
  checkedAt: string;
  message?: string;
};

export type ConnectionView = {
  connectionKey: string;
  capabilities: ConnectionCapability[];
  active: boolean;
  health: ConnectionHealth;
  failureCode: string;
  failureMessage: string;
  /** Stage list for the route's Diagnostics panel. Empty when the check has not run. */
  diagnosticStages: ConnectionDiagnosticStage[];
  outboundIdentityEmail: string;
  /** The inbox the delivery code was sent to (the saved one). Empty until a code is sent. */
  deliveryInboxEmail: string;
  lastVerifiedAt: string | null;
  updatedAt: string;
  updatedByEmail: string;
};

/** Presence flags for one saved provider row. No plaintext, no ciphertext. */
export type ProviderFlagsView = {
  provider: string;
  enabled: boolean;
  usePlatformDefaults: boolean;
  hasApiKeys: boolean;
  apiKeyCount: number;
  hasSmtpPassword: boolean;
  hasWebhookSecret: boolean;
  hasSendWebhookSecret: boolean;
  updatedAt: string;
};

export type SmtpPublicFields = {
  host: string;
  port: number | null;
  secure: boolean;
  username: string;
};

/**
 * Result of saving the backup Resend accounts. `step` names the check that failed (the key, or the
 * sending domain) and `fields` the form fields to highlight, so the dialog can say exactly what to fix.
 */
export type FallbackSaveResult =
  | { ok: true }
  | { ok: false; message: string; step?: "key" | "domain"; fields?: string[] };

/** One backup Resend account on the platform Resend route. Presence flags only: no key, no secret. */
export type PlatformFallbackView = {
  fromEmail: string;
  fromName: string;
  hasWebhookSecret: boolean;
};

export type PlatformRouteCard = {
  key: PlatformConnectionKey;
  provider: PlatformProviderName;
  /** null when nothing is saved for this provider. */
  flags: ProviderFlagsView | null;
  smtp: SmtpPublicFields | null;
  fromEmail: string;
  /** Display name on the sender line. Plain text, not a secret. Empty when none is stored. */
  fromName: string;
  /** Backup Resend accounts in priority order. Only the platform Resend send route has any. */
  fallbacks: PlatformFallbackView[];
  /** Platform Resend send route only: every account in sending order (primary first), with the one in use. */
  sendAccounts: Array<{ fromEmail: string; exhaustedUntil: string | null; issue: "quota" | "fault" | null; inUse: boolean }>;
  connection: ConnectionView | null;
};

export type PlatformEmailView = {
  routes: PlatformRouteCard[];
  activeSendKey: string | null;
  quotaDefaults: EmailQuotaDefaults;
  pendingRequests: number;
  orgsNeedingAttention: number;
  receivingUrl: string;
  /** Resend Sending webhook URL for the platform route (delivered, bounced, complained). */
  sendEventsUrl: string;
  /** True when the server has the Google OAuth client settings for Gmail routes. */
  oauthClientsConfigured: boolean;
};

export type QuotaLaneView = {
  limit: number | null;
  unlimited: boolean;
  used: number;
  reserved: number;
  remaining: number | null;
  warning: CapacityState;
};

export type QuotaUsageView = {
  mode: QuotaMode;
  configuredMode: QuotaMode;
  configurationRequired: boolean;
  timezone: string;
  dayKey: string;
  resetsAt: string;
  pool: PoolMode;
  reservePercent: number;
  manual: QuotaLaneView;
  automation: QuotaLaneView;
  pooled: QuotaLaneView | null;
};

/** Read-only inbound and automation settings for one organization. */
export type CompanySettingsSummary = {
  syncLookbackMinutes: number;
  syncKeywords: string[];
  autoReplyEnabled: boolean;
  /** Who last saved the settings row. Empty when there is no row. */
  storedBy: string;
};

/** One row of the Organizations tab. */
export type OrganizationListRow = {
  tenantId: string;
  companyName: string;
  /** Active send route, or null when no send route is active. */
  activeSendKey: string | null;
  activeSendHealth: ConnectionHealth | null;
  /** True when the organization has any connection row. */
  hasConnections: boolean;
  /** Approved inbound addresses that route into the organization. */
  inboundCount: number;
  /** Approved inbound addresses with no recorded reviewer (legacy routes). */
  legacyInboundCount: number;
};

export type CompanyEmailView = {
  tenantId: string;
  companyName: string;
  access: CompanyAccessPolicy;
  settings: CompanySettingsSummary;
  /** Stored settings timestamp, or null when the company has no settings row yet. */
  storedAt: string | null;
  connections: ConnectionView[];
  providers: ProviderFlagsView[];
  quotaPolicy: QuotaPolicyView;
  quotaUsage: QuotaUsageView;
  requests: RequestQueueRow[];
  platformQuotaDefaults: EmailQuotaDefaults;
  /**
   * JadeedX-managed sending. A company with no active send route of its own sends through it
   * (platform Resend keys, from the platform address, with the company name).
   */
  managedSend: { available: boolean; fromEmail: string };
};

