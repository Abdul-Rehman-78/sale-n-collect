/**
 * Shared contracts for the company email control center.
 *
 * Every workstream codes against these types. Change them only through the
 * integrator (see the plan's "Parallel execution rules").
 *
 * Ported from salesflow (JadeedX-protfolio) lib/org-email-types.ts,
 * lib/org-email-readiness-types.ts and lib/org-email-transport-errors.ts,
 * adjusted to the ERP tenant model.
 */

/** Tenant id used for platform-owned rows (platform routes, platform templates). */
export const PLATFORM_TENANT_ID = "platform";

/** Who may send. system = auth/invites/alerts; manual = a user clicked send; automation = scheduled. */
export const EMAIL_LANES = ["system", "manual", "automation"] as const;
export type EmailLane = (typeof EMAIL_LANES)[number];

/** Lanes counted against the daily quota. system is never quota-governed. */
export const QUOTA_LANES = ["manual", "automation"] as const;
export type QuotaLane = (typeof QUOTA_LANES)[number];

/** Company send routes. Platform routes use the same keys with tenantId = platform. */
export const CONNECTION_KEYS = [
  "managed_send",
  "resend_send",
  "smtp_send",
  "outlook_send",
  "gmail_send",
  "gmail_mailbox",
  "resend_receiving",
] as const;
export type FixedConnectionKey = (typeof CONNECTION_KEYS)[number];

/** IMAP mailboxes are keyed per instance: imap_mailbox:<instanceId>. */
export type ImapConnectionKey = `imap_mailbox:${string}`;
/** SMTP send mailboxes are keyed per instance: smtp_send:<instanceId>. Each one is its own route. */
export type SmtpInstanceConnectionKey = `smtp_send:${string}`;
export type ConnectionKey = FixedConnectionKey | ImapConnectionKey | SmtpInstanceConnectionKey;

export const PLATFORM_CONNECTION_KEYS = [
  "platform_resend_send",
  "platform_smtp_send",
  "platform_resend_receiving",
] as const;
export type PlatformConnectionKey = (typeof PLATFORM_CONNECTION_KEYS)[number];

/** Transport family actually used to deliver. */
export const TRANSPORTS = ["resend", "smtp", "gmail"] as const;
export type Transport = (typeof TRANSPORTS)[number];

/** Readiness states, copied from salesflow org-email-readiness. */
export const CONNECTION_HEALTH = [
  "not_configured",
  "needs_verification",
  "verifying",
  "ready",
  "pending_approval",
  "degraded",
  "blocked",
  "expired",
] as const;
export type ConnectionHealth = (typeof CONNECTION_HEALTH)[number];

/** Capabilities a connection can declare. Exactly one active 'send' per tenant. */
export const CONNECTION_CAPABILITIES = ["send", "mailbox_read", "webhook_receive"] as const;
export type ConnectionCapability = (typeof CONNECTION_CAPABILITIES)[number];

/** Management mode decides who may change email setup. */
export const MANAGEMENT_MODES = ["admin_managed", "superadmin_managed"] as const;
export type ManagementMode = (typeof MANAGEMENT_MODES)[number];

/** Failure codes shown to users. Copy lives in email-center copy map, never raw provider text. */
export const FAILURE_CODES = [
  "AUTH_EXPIRED",
  "AUTH_REJECTED",
  "SCOPE_MISSING",
  "FROM_DOMAIN_UNVERIFIED",
  "FROM_DOMAIN_PERMISSION_DENIED",
  "DELIVERY_CONFIRMATION_PENDING",
  "DELIVERY_CONFIRMATION_REJECTED",
  "SMTP_AUTH_FAILED",
  "IMAP_AUTH_FAILED",
  "ROUTE_PENDING",
  "ROUTE_CONFLICT",
  "WEBHOOK_SECRET_INVALID",
  "WEBHOOK_NOT_OBSERVED",
  "RECEIVING_CREDENTIAL_MISSING",
  "PLATFORM_UNAVAILABLE",
  "CONNECTION_NOT_READY",
  "EMAIL_ROUTE_NOT_READY",
  "EMAIL_ROUTE_OVERRIDE_REJECTED",
  "EMAIL_SUPPRESSED",
  "EMAIL_QUOTA_BLOCKED",
  "EMAIL_CONFIGURATION_REQUIRED",
  "EMAIL_SEND_OUTCOME_UNKNOWN",
  "EMAIL_PROVIDER_RATE_LIMITED",
  "EMAIL_INVALID_RECIPIENT",
  "EMAIL_TRANSPORT_FAILED",
] as const;
export type EmailFailureCode = (typeof FAILURE_CODES)[number];

/** Ledger statuses for one message (outbound or inbound). */
export const MESSAGE_STATUSES = [
  "queued",
  "sent",
  "delivered",
  "bounced",
  "complained",
  "failed",
  "opened",
  "received",
  "blocked",
] as const;
export type EmailMessageStatus = (typeof MESSAGE_STATUSES)[number];

/** Suppression reasons. Bounce and complaint are added automatically from webhooks. */
export const SUPPRESSION_REASONS = ["bounce", "complaint", "unsubscribe", "manual"] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];

/** Domain a message belongs to (drives the document thread panel). */
export type EmailDomainRef = {
  domainType: string;
  domainId: string;
};

/** Outbound send request accepted by the gateway. */
export type SendEmailInput = {
  /** Company tenant. Omit for platform-only system mail (sign-up OTP, password reset). */
  tenantId?: string;
  lane: EmailLane;
  /** Short purpose label for the ledger, e.g. "document", "invitation", "otp". */
  purpose: string;
  to: string | string[];
  cc?: string[];
  bcc?: string[];
  /**
   * How the company default CC applies. "defaults" (the default) adds it. "explicit" means the
   * caller, usually a send dialog the user edited, already chose the final CC, so it is not added
   * again. Default BCC is unaffected.
   */
  ccMode?: "defaults" | "explicit";
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
  /** Overrides company sender identity (e.g. a teammate's address). */
  fromOverride?: string;
  replyToOverride?: string;
  headers?: Record<string, string>;
  /** Ledger link to the business object this mail belongs to. */
  domain?: EmailDomainRef;
  /** Company-scoped idempotency key. Replays return the original result. */
  idempotencyKey?: string;
  /** Actor for the audit trail. */
  sentByUserId?: string;
  /**
   * Manual lane only (send test). Sends through this company send route instead of the active
   * one. The route must be a company send route, of the same tenant, and ready. A rejected or
   * not-ready override never falls back to another route, and never to the platform route.
   */
  routeConnectionKey?: string;
  /**
   * System lane only. Sends through the platform route (or the environment fallback) even when the
   * company has its own ready route, and from the platform sender. Delivery codes use this, so a
   * company's active route cannot block the verification of another route.
   */
  platformOnly?: boolean;
};

export type EmailAttachment = {
  filename: string;
  /** Raw bytes as base64 (no data: prefix). */
  contentBase64: string;
  contentType?: string;
  /** Inline CID id when the HTML references cid:<id>. */
  contentId?: string;
};

/** Gateway outcome. Never throws for expected provider failures; returns ok=false. */
export type SendEmailResult =
  | {
      ok: true;
      messageId: string;
      providerMessageId: string;
      rfcMessageId: string;
      transport: Transport;
      connectionKey: string;
      usedPlatformFallback: boolean;
      /** Sender address used for the message (stored in the ledger, so replays return it too). */
      fromEmail?: string;
      /** To addresses left out because they are suppressed, when other To addresses were still sent. */
      droppedSuppressed?: string[];
    }
  | {
      ok: false;
      messageId: string | null;
      code: EmailFailureCode;
      message: string;
      retryable: boolean;
    };

/** Ledger row as stored. Field names mirror the EmailMessage table columns. */
export type EmailMessageRow = {
  id: string;
  tenantId: string;
  direction: "outbound" | "inbound";
  lane: EmailLane | "";
  purpose: string;
  connectionKey: string;
  provider: string;
  status: EmailMessageStatus;
  fromEmail: string;
  toEmails: string[];
  ccEmails: string[];
  bccEmails: string[];
  subject: string;
  providerMessageId: string;
  rfcMessageId: string;
  inReplyTo: string;
  referencesHeader: string;
  externalMessageId: string;
  idempotencyKey: string;
  domainType: string;
  domainId: string;
  usedPlatformFallback: boolean;
  errorCode: string;
  errorMessage: string;
  sentByUserId: string;
  sentAt: string | null;
  statusUpdatedAt: string;
  createdAt: string;
  /**
   * Body of outbound customer mail (manual and automation lanes). Never stored for the system lane.
   * Optional: list queries do not select it, so rows read back without it carry empty values.
   */
  bodyHtml?: string;
  bodyText?: string;
  /** Attachment metadata only (no bytes). */
  attachments?: EmailMessageAttachmentMeta[];
};

export type EmailMessageAttachmentMeta = {
  filename: string;
  contentType: string;
  size: number;
};

/** Connection readiness row as stored. */
export type ConnectionStateRow = {
  tenantId: string;
  connectionKey: string;
  capabilities: ConnectionCapability[];
  active: boolean;
  health: ConnectionHealth;
  failureCode: string;
  failureMessage: string;
  credentialFingerprint: string;
  redactedIdentity: string;
  outboundIdentityEmail: string;
  /** The route's own From display name. Blank falls back to the company sender name. */
  outboundIdentityName: string;
  /** The route's own Reply-To address. Blank falls back to the company Reply-To. */
  replyToEmail: string;
  outboundIdentityVerifiedAt: string | null;
  deliveryInboxEmail: string;
  currentDiagnosticToken: string | null;
  diagnosticStartedAt: string | null;
  diagnosticExpiresAt: string | null;
  deliveryCodeHash: string;
  deliveryCodeExpiresAt: string | null;
  diagnosticStages: DiagnosticStage[];
  lastVerifiedAt: string | null;
  updatedByEmail: string;
  updatedAt: string;
};

export type DiagnosticStage = {
  id: string;
  status: "pending" | "running" | "passed" | "failed";
  message?: string;
  checkedAt: string;
  /** Wrong delivery codes typed in the current run (delivery_confirmation only). Stored in the existing JSON. */
  attempts?: number;
};

/** Company settings row (sender identity, management, sync rules). */
export type CompanyEmailSettingsRow = {
  tenantId: string;
  managementMode: ManagementMode;
  allowGmailOAuth: boolean;
  allowReadyRouteSelection: boolean;
  senderName: string;
  senderEmail: string;
  replyTo: string;
  defaultCc: string[];
  defaultBcc: string[];
  signature: string;
  /** Bank details printed on document and billing emails (one detail per line). */
  bankDetails: string;
  syncLookbackMinutes: number;
  syncKeywords: string[];
  activeSendKey: string;
  updatedBy: string;
  updatedAt: string;
};

/** Decrypted provider credentials handed to transports. Never sent to the browser. */
export type ResolvedSendCredentials =
  | {
      transport: "resend";
      apiKeys: string[];
      sendWebhookSecret?: string;
      source: CredentialSource;
      /** Platform source only: the main account's own From address, set when a backup was made the main account. */
      fromEmail?: string;
      /** Platform source only: ordered backup Resend accounts, tried when this account is out of quota. */
      fallbacks?: ResendFallbackAccount[];
    }
  | {
      transport: "smtp";
      host: string;
      port: number;
      secure: boolean;
      username: string;
      password: string;
      source: CredentialSource;
    }
  | { transport: "gmail"; accessToken: string; accountEmail: string; source: CredentialSource };

export type CredentialSource = "company" | "platform" | "env";

/** Most backup Resend accounts the platform route can hold, after the primary account. */
export const MAX_PLATFORM_FALLBACKS = 3;

/** One backup Resend account for the platform route. A different Resend team, so it owns its From address. */
export type ResendFallbackAccount = {
  apiKeys: string[];
  fromEmail: string;
  fromName?: string;
  sendWebhookSecret?: string;
};

/** Result of resolving which route a send should use. */
export type ResolvedRoute = {
  connectionKey: string;
  transport: Transport;
  credentials: ResolvedSendCredentials;
  usedPlatformFallback: boolean;
  fromEmail: string;
  replyTo: string;
  fromName: string;
};

/* ------------------------------------------------------------------ */
/* Store interfaces. Implemented in src/lib/email-center/store/**.      */
/* Engine and UI code depend only on these, never on Supabase directly. */
/* ------------------------------------------------------------------ */

/**
 * Platform Resend accounts that are out of quota, keyed by the key fingerprint, with the ISO time the
 * quota clears. Lets the gateway skip an exhausted account instead of asking it again on every send.
 */
export interface ResendExhaustionStore {
  load(): Promise<Record<string, string>>;
  mark(fingerprint: string, untilIso: string): Promise<void>;
  /** Forgets a mark, so the account is asked again on the next send. */
  unmark(fingerprint: string): Promise<void>;
}

export interface SettingsStore {
  getCompanySettings(tenantId: string): Promise<CompanyEmailSettingsRow | null>;
  upsertCompanySettings(row: CompanyEmailSettingsRow): Promise<void>;
}

export interface ProviderStore {
  /** Returns decrypted credentials for a company row, or null when absent. */
  getCompanyProviderCredentials(
    tenantId: string,
    provider: "resend" | "smtp" | "smtp_outlook" | "resend_receiving",
  ): Promise<{ usePlatformDefaults: boolean; enabled: boolean; credentials: unknown } | null>;
  getPlatformProviderCredentials(
    provider: "resend" | "smtp" | "resend_receiving",
  ): Promise<{ enabled: boolean; credentials: unknown } | null>;
}

/**
 * The company provider record a connection's SMTP settings live in. Outlook has its own record, so
 * removing Outlook never clears the SMTP login that Custom SMTP uses.
 */
export function companySmtpProviderFor(connectionKey: string): "smtp" | "smtp_outlook" {
  return connectionKey === "outlook_send" ? "smtp_outlook" : "smtp";
}

export interface ConnectionStateStore {
  getConnectionState(tenantId: string, connectionKey: string): Promise<ConnectionStateRow | null>;
  listConnectionStates(tenantId: string): Promise<ConnectionStateRow[]>;
  upsertConnectionState(row: ConnectionStateRow): Promise<void>;
  /** Marks one send route active and deactivates the others, in one transaction. */
  activateSendRoute(tenantId: string, connectionKey: string): Promise<void>;
}

export interface MessageStore {
  findByIdempotencyKey(tenantId: string, idempotencyKey: string): Promise<EmailMessageRow | null>;
  insertMessage(row: EmailMessageRow): Promise<void>;
  updateMessageStatus(
    tenantId: string,
    id: string,
    patch: Partial<Pick<EmailMessageRow, "status" | "providerMessageId" | "errorCode" | "errorMessage" | "sentAt" | "statusUpdatedAt" | "idempotencyKey">>,
  ): Promise<void>;
  listForDomain(tenantId: string, ref: EmailDomainRef, limit: number): Promise<EmailMessageRow[]>;
}

export interface SuppressionStore {
  isSuppressed(tenantId: string, emailNormalized: string): Promise<boolean>;
  add(tenantId: string, emailNormalized: string, reason: SuppressionReason, sourceMessageId: string): Promise<void>;
}

export interface InboundRouteStore {
  findApprovedRouteForAddress(address: string): Promise<{ tenantId: string; channel: string } | null>;
  /** The approved Resend Receiving channel of one company. resend_org wins when both are approved. */
  approvedResendChannelForTenant(tenantId: string): Promise<"resend_org" | "resend_shared" | null>;
}

export interface ImapStore {
  listMailboxes(tenantId: string): Promise<Array<{ instanceId: string; credentialFingerprint: string }>>;
}

export interface MailboxSyncStore {
  acquireLock(tenantId: string, connectionKey: string, ttlMs: number): Promise<number | null>;
  releaseLock(tenantId: string, connectionKey: string, generation: number): Promise<void>;
}

/** Quota store interface. Implemented by workstream C (SQL functions + TS). */
export interface QuotaStore {
  reserve(args: {
    tenantId: string;
    lane: QuotaLane;
    idempotencyKey: string;
    units: number;
  }): Promise<
    | { decision: "allow"; reservationId: string }
    | { decision: "would_block"; reservationId: string }
    | { decision: "block"; reservationId: string | null; reason: string }
  >;
  accept(tenantId: string, reservationId: string, providerMessageId: string): Promise<void>;
  consume(tenantId: string, reservationId: string): Promise<void>;
  release(tenantId: string, reservationId: string, failureCode: string): Promise<void>;
}

/** Transport interface. Implemented in src/lib/email-center/transports/**. */
export interface Transport_<TCred> {
  readonly transport: Transport;
  send(input: {
    from: string;
    replyTo: string;
    to: string[];
    cc: string[];
    bcc: string[];
    subject: string;
    html: string;
    text?: string;
    attachments: EmailAttachment[];
    headers: Record<string, string>;
    idempotencyKey: string;
    credentials: TCred;
  }): Promise<{ providerMessageId: string; rfcMessageId: string }>;
}
