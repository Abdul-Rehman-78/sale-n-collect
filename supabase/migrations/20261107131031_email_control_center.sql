-- Email control center (company-scoped email transports and ledger).
-- Ported from the salesflow email system (JadeedX-protfolio, Convex) to PostgreSQL.
--
-- Conventions:
-- - Secrets are AES-256-GCM ciphertext via encryptLlmSecret (LLM_SECRETS_ENCRYPTION_KEY).
-- - tenantId is the company tenant. Platform-owned rows use tenantId = 'platform'.
-- - Timestamps are timestamptz; ids are text (app-generated) to match existing tables.
-- - Every table has RLS enabled with NO policies: only the server service role reaches it.
-- - Idempotent: safe to re-run.
--
-- Quota functions (reserve / accept / consume / release) ship in a later migration.

-- ---------------------------------------------------------------------------
-- Platform-owned transports (superadmin "Platform Service")
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."PlatformEmailProvider" (
  provider text PRIMARY KEY,
  "encryptedCredentials" text NOT NULL DEFAULT '',
  "keyVersion" integer NOT NULL DEFAULT 1,
  "credentialFingerprint" text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT true,
  "updatedBy" text NOT NULL DEFAULT '',
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT platform_email_provider_check
    CHECK (provider IN ('resend', 'smtp', 'resend_receiving'))
);

-- ---------------------------------------------------------------------------
-- Company-owned transports (BYOK). usePlatformDefaults = inherit platform row.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."CompanyEmailProvider" (
  "tenantId" text NOT NULL,
  provider text NOT NULL,
  "encryptedCredentials" text NOT NULL DEFAULT '',
  "keyVersion" integer NOT NULL DEFAULT 1,
  "credentialFingerprint" text NOT NULL DEFAULT '',
  "usePlatformDefaults" boolean NOT NULL DEFAULT true,
  enabled boolean NOT NULL DEFAULT true,
  "updatedBy" text NOT NULL DEFAULT '',
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("tenantId", provider),
  CONSTRAINT company_email_provider_check
    CHECK (provider IN ('resend', 'smtp', 'resend_receiving'))
);

-- ---------------------------------------------------------------------------
-- Company email settings: who manages email, sender identity, sync rules.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."CompanyEmailSettings" (
  "tenantId" text PRIMARY KEY,
  "managementMode" text NOT NULL DEFAULT 'admin_managed',
  "allowGmailOAuth" boolean NOT NULL DEFAULT true,
  "allowReadyRouteSelection" boolean NOT NULL DEFAULT true,
  "senderName" text NOT NULL DEFAULT '',
  "senderEmail" text NOT NULL DEFAULT '',
  "replyTo" text NOT NULL DEFAULT '',
  "defaultCc" text[] NOT NULL DEFAULT '{}',
  "defaultBcc" text[] NOT NULL DEFAULT '{}',
  signature text NOT NULL DEFAULT '',
  "syncLookbackMinutes" integer NOT NULL DEFAULT 10080,
  "syncKeywords" text[] NOT NULL DEFAULT '{}',
  "activeSendKey" text NOT NULL DEFAULT '',
  "updatedBy" text NOT NULL DEFAULT '',
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_email_settings_management_mode_check
    CHECK ("managementMode" IN ('admin_managed', 'superadmin_managed'))
);

-- ---------------------------------------------------------------------------
-- Connection readiness. tenantId = 'platform' rows are the platform routes.
-- Exactly one active send-capable connection per tenant.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."EmailConnectionState" (
  "tenantId" text NOT NULL,
  "connectionKey" text NOT NULL,
  capabilities text[] NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT false,
  health text NOT NULL DEFAULT 'not_configured',
  "failureCode" text NOT NULL DEFAULT '',
  "failureMessage" text NOT NULL DEFAULT '',
  "credentialFingerprint" text NOT NULL DEFAULT '',
  "redactedIdentity" text NOT NULL DEFAULT '',
  "mailboxHostHint" text NOT NULL DEFAULT '',
  "mailboxUsernameHint" text NOT NULL DEFAULT '',
  "outboundIdentityEmail" text NOT NULL DEFAULT '',
  "outboundIdentityVerifiedAt" timestamptz,
  "outboundIdentityRouteFingerprint" text NOT NULL DEFAULT '',
  "deliveryInboxEmail" text NOT NULL DEFAULT '',
  "currentDiagnosticToken" text,
  "diagnosticStartedAt" timestamptz,
  "diagnosticExpiresAt" timestamptz,
  "deliveryCodeHash" text NOT NULL DEFAULT '',
  "deliveryCodeExpiresAt" timestamptz,
  "diagnosticStages" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "lastVerifiedAt" timestamptz,
  "updatedByEmail" text NOT NULL DEFAULT '',
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("tenantId", "connectionKey"),
  CONSTRAINT email_connection_health_check
    CHECK (health IN (
      'not_configured', 'needs_verification', 'verifying', 'ready',
      'pending_approval', 'degraded', 'blocked', 'expired'
    ))
);

CREATE UNIQUE INDEX IF NOT EXISTS email_connection_state_diagnostic_token_key
  ON public."EmailConnectionState" ("currentDiagnosticToken")
  WHERE "currentDiagnosticToken" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS email_connection_state_one_active_send
  ON public."EmailConnectionState" ("tenantId")
  WHERE active AND 'send' = ANY (capabilities);

-- ---------------------------------------------------------------------------
-- Custom IMAP mailboxes (up to 10 per company, enforced in app code).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."CompanyEmailImapMailbox" (
  "tenantId" text NOT NULL,
  "instanceId" text NOT NULL,
  "encryptedCredentials" text NOT NULL DEFAULT '',
  "keyVersion" integer NOT NULL DEFAULT 1,
  "credentialFingerprint" text NOT NULL DEFAULT '',
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("tenantId", "instanceId")
);

-- ---------------------------------------------------------------------------
-- Gmail OAuth (send via SMTP XOAUTH2, read via IMAP XOAUTH2).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."EmailOauthConnection" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL,
  provider text NOT NULL DEFAULT 'gmail',
  "refreshTokenEncrypted" text NOT NULL DEFAULT '',
  "accessTokenEncrypted" text NOT NULL DEFAULT '',
  "accessTokenExpiresAt" timestamptz,
  "accountEmail" text NOT NULL DEFAULT '',
  "accountLabel" text NOT NULL DEFAULT '',
  scopes text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'active',
  "connectedByEmail" text NOT NULL DEFAULT '',
  "connectedAt" timestamptz NOT NULL DEFAULT now(),
  "revokedAt" timestamptz,
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_oauth_provider_check CHECK (provider IN ('gmail')),
  CONSTRAINT email_oauth_status_check CHECK (status IN ('active', 'revoked'))
);

CREATE UNIQUE INDEX IF NOT EXISTS email_oauth_connection_one_active
  ON public."EmailOauthConnection" ("tenantId", provider)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS public."EmailOauthPendingState" (
  state text PRIMARY KEY,
  "tenantId" text NOT NULL,
  provider text NOT NULL DEFAULT 'gmail',
  "codeVerifier" text NOT NULL DEFAULT '',
  "createdBy" text NOT NULL DEFAULT '',
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "expiresAt" timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS email_oauth_pending_expires_idx
  ON public."EmailOauthPendingState" ("expiresAt");

-- ---------------------------------------------------------------------------
-- Inbound routes (address -> company). Approved by superadmin.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."EmailInboundRoute" (
  id text PRIMARY KEY,
  address text NOT NULL,
  "tenantId" text NOT NULL,
  channel text NOT NULL,
  active boolean NOT NULL DEFAULT false,
  "requestStatus" text NOT NULL DEFAULT 'pending',
  "requestedByEmail" text NOT NULL DEFAULT '',
  "requestedAt" timestamptz NOT NULL DEFAULT now(),
  "reviewedByEmail" text NOT NULL DEFAULT '',
  "reviewedAt" timestamptz,
  "reviewReason" text NOT NULL DEFAULT '',
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_inbound_channel_check
    CHECK (channel IN ('resend_shared', 'resend_org', 'imap')),
  CONSTRAINT email_inbound_request_status_check
    CHECK ("requestStatus" IN ('pending', 'approved', 'rejected', 'revoked'))
);

-- An address is held by at most one pending or approved route at a time.
CREATE UNIQUE INDEX IF NOT EXISTS email_inbound_route_live_address_key
  ON public."EmailInboundRoute" (lower(address))
  WHERE "requestStatus" IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS email_inbound_route_tenant_idx
  ON public."EmailInboundRoute" ("tenantId");

-- ---------------------------------------------------------------------------
-- Transport ledger. Every outbound send and every received message.
-- Replaces the per-flow transport code; domain logs (DocumentEmailLog,
-- EmailBillingMessage, CollectionDispatchLog) reference this row.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."EmailMessage" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL,
  direction text NOT NULL,
  lane text NOT NULL DEFAULT '',
  purpose text NOT NULL DEFAULT '',
  "connectionKey" text NOT NULL DEFAULT '',
  provider text NOT NULL DEFAULT '',
  status text NOT NULL,
  "fromEmail" text NOT NULL DEFAULT '',
  "toEmails" text[] NOT NULL DEFAULT '{}',
  "ccEmails" text[] NOT NULL DEFAULT '{}',
  "bccEmails" text[] NOT NULL DEFAULT '{}',
  subject text NOT NULL DEFAULT '',
  "providerMessageId" text NOT NULL DEFAULT '',
  "rfcMessageId" text NOT NULL DEFAULT '',
  "inReplyTo" text NOT NULL DEFAULT '',
  "referencesHeader" text NOT NULL DEFAULT '',
  "externalMessageId" text NOT NULL DEFAULT '',
  "idempotencyKey" text NOT NULL DEFAULT '',
  "domainType" text NOT NULL DEFAULT '',
  "domainId" text NOT NULL DEFAULT '',
  "usedPlatformFallback" boolean NOT NULL DEFAULT false,
  "errorCode" text NOT NULL DEFAULT '',
  "errorMessage" text NOT NULL DEFAULT '',
  "sentByUserId" text NOT NULL DEFAULT '',
  "sentAt" timestamptz,
  "statusUpdatedAt" timestamptz NOT NULL DEFAULT now(),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_message_direction_check
    CHECK (direction IN ('outbound', 'inbound')),
  CONSTRAINT email_message_status_check
    CHECK (status IN (
      'queued', 'sent', 'delivered', 'bounced', 'complained',
      'failed', 'opened', 'received', 'blocked'
    ))
);

-- Idempotent send: one ledger row per company idempotency key.
CREATE UNIQUE INDEX IF NOT EXISTS email_message_idempotency_key
  ON public."EmailMessage" ("tenantId", "idempotencyKey")
  WHERE "idempotencyKey" <> '';

-- Inbound dedupe: one row per provider message id per company.
CREATE UNIQUE INDEX IF NOT EXISTS email_message_external_key
  ON public."EmailMessage" ("tenantId", provider, "externalMessageId")
  WHERE "externalMessageId" <> '';

-- Webhook lookup: provider id -> ledger row.
CREATE INDEX IF NOT EXISTS email_message_provider_id_idx
  ON public."EmailMessage" ("providerMessageId")
  WHERE "providerMessageId" <> '';

-- Reply matching (In-Reply-To / References -> sent message).
CREATE INDEX IF NOT EXISTS email_message_rfc_id_idx
  ON public."EmailMessage" ("rfcMessageId")
  WHERE "rfcMessageId" <> '';

-- Thread view on a document or receivable.
CREATE INDEX IF NOT EXISTS email_message_domain_idx
  ON public."EmailMessage" ("tenantId", "domainType", "domainId", "createdAt" DESC);

-- Ledger list per company.
CREATE INDEX IF NOT EXISTS email_message_tenant_created_idx
  ON public."EmailMessage" ("tenantId", "createdAt" DESC);

-- ---------------------------------------------------------------------------
-- Suppression (bounce, complaint, unsubscribe, manual). Per company.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."EmailSuppression" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "emailNormalized" text NOT NULL,
  reason text NOT NULL,
  "sourceMessageId" text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  "createdByEmail" text NOT NULL DEFAULT '',
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_suppression_reason_check
    CHECK (reason IN ('bounce', 'complaint', 'unsubscribe', 'manual'))
);

CREATE UNIQUE INDEX IF NOT EXISTS email_suppression_tenant_email_key
  ON public."EmailSuppression" ("tenantId", "emailNormalized");

-- ---------------------------------------------------------------------------
-- Resend send-event webhooks (Svix). svixId is the dedupe key.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."EmailSendWebhookEvent" (
  "svixId" text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "eventType" text NOT NULL,
  "providerMessageId" text NOT NULL DEFAULT '',
  result text NOT NULL DEFAULT '',
  "receivedAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS email_send_webhook_received_idx
  ON public."EmailSendWebhookEvent" ("receivedAt");

-- ---------------------------------------------------------------------------
-- Provider telemetry observed from Resend response headers.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."EmailProviderObservation" (
  "tenantId" text NOT NULL,
  "scopeKey" text NOT NULL,
  "observedAt" timestamptz NOT NULL DEFAULT now(),
  "dailyUsed" integer,
  "monthlyUsed" integer,
  "rateLimitLimit" integer,
  "rateLimitRemaining" integer,
  "rateLimitResetAt" timestamptz,
  "billingMode" text NOT NULL DEFAULT 'unknown',
  trusted boolean NOT NULL DEFAULT false,
  "resetEpoch" bigint,
  "lastErrorType" text NOT NULL DEFAULT '',
  "keyFingerprint" text NOT NULL DEFAULT '',
  PRIMARY KEY ("tenantId", "scopeKey"),
  CONSTRAINT email_provider_observation_billing_check
    CHECK ("billingMode" IN ('free', 'paid', 'unknown'))
);

-- ---------------------------------------------------------------------------
-- Quota ledger tables (lanes: manual, automation). Logic in a later migration.
-- Limit override is tri-state: inherit platform default, unlimited, or custom.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."EmailQuotaPolicy" (
  "tenantId" text PRIMARY KEY,
  mode text NOT NULL DEFAULT 'off',
  timezone text NOT NULL DEFAULT 'Asia/Karachi',
  "pendingTimezone" text,
  "pendingTimezoneEffectiveAt" timestamptz,
  "manualLimitMode" text NOT NULL DEFAULT 'inherit',
  "manualLimitValue" integer,
  "automationLimitMode" text NOT NULL DEFAULT 'inherit',
  "automationLimitValue" integer,
  "poolMode" text NOT NULL DEFAULT 'split',
  "providerReservePercent" integer NOT NULL DEFAULT 20,
  "confirmedAt" timestamptz,
  "updatedBy" text NOT NULL DEFAULT '',
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_quota_policy_mode_check
    CHECK (mode IN ('off', 'observe', 'enforce')),
  CONSTRAINT email_quota_policy_manual_limit_check
    CHECK ("manualLimitMode" IN ('inherit', 'unlimited', 'custom')),
  CONSTRAINT email_quota_policy_automation_limit_check
    CHECK ("automationLimitMode" IN ('inherit', 'unlimited', 'custom')),
  CONSTRAINT email_quota_policy_pool_check
    CHECK ("poolMode" IN ('split', 'merged')),
  CONSTRAINT email_quota_policy_reserve_check
    CHECK ("providerReservePercent" BETWEEN 0 AND 100)
);

CREATE TABLE IF NOT EXISTS public."EmailDailyBucket" (
  "tenantId" text NOT NULL,
  category text NOT NULL,
  "dayKey" text NOT NULL,
  "windowStartsAt" timestamptz NOT NULL,
  "windowEndsAt" timestamptz NOT NULL,
  timezone text NOT NULL,
  consumed integer NOT NULL DEFAULT 0,
  reserved integer NOT NULL DEFAULT 0,
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("tenantId", category, "dayKey"),
  CONSTRAINT email_daily_bucket_category_check
    CHECK (category IN ('manual', 'automation')),
  CONSTRAINT email_daily_bucket_counts_check
    CHECK (consumed >= 0 AND reserved >= 0)
);

CREATE TABLE IF NOT EXISTS public."EmailQuotaReservation" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "idempotencyKey" text NOT NULL,
  "bucketDayKey" text NOT NULL,
  category text NOT NULL,
  lane text NOT NULL,
  units integer NOT NULL,
  state text NOT NULL DEFAULT 'active',
  "leaseExpiresAt" timestamptz NOT NULL,
  "providerMessageId" text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT '',
  "actorType" text NOT NULL DEFAULT '',
  "actorUserId" text NOT NULL DEFAULT '',
  "actorEmail" text NOT NULL DEFAULT '',
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  "failureCode" text NOT NULL DEFAULT '',
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_quota_reservation_state_check
    CHECK (state IN ('active', 'accepted', 'consumed', 'released', 'expired', 'would_block')),
  CONSTRAINT email_quota_reservation_lane_check
    CHECK (lane IN ('manual', 'automation')),
  CONSTRAINT email_quota_reservation_units_check
    CHECK (units > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS email_quota_reservation_idempotency_key
  ON public."EmailQuotaReservation" ("tenantId", "idempotencyKey");

CREATE INDEX IF NOT EXISTS email_quota_reservation_active_lease_idx
  ON public."EmailQuotaReservation" ("leaseExpiresAt")
  WHERE state = 'active';

CREATE TABLE IF NOT EXISTS public."EmailQuotaEvent" (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "tenantId" text NOT NULL,
  "reservationId" text NOT NULL DEFAULT '',
  kind text NOT NULL,
  category text NOT NULL DEFAULT '',
  lane text NOT NULL DEFAULT '',
  units integer NOT NULL DEFAULT 0,
  state text NOT NULL DEFAULT '',
  "providerMessageId" text NOT NULL DEFAULT '',
  "failureCode" text NOT NULL DEFAULT '',
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  "occurredAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS email_quota_event_tenant_time_idx
  ON public."EmailQuotaEvent" ("tenantId", "occurredAt" DESC);

-- ---------------------------------------------------------------------------
-- Mailbox sync cursor (IMAP / Gmail). One row per tenant and connection.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public."EmailMailboxSyncState" (
  "tenantId" text NOT NULL,
  "connectionKey" text NOT NULL,
  "uidValidity" bigint,
  "lastUidProcessed" bigint,
  "lookbackMinutes" integer NOT NULL DEFAULT 0,
  phase text NOT NULL DEFAULT 'idle',
  "lockGeneration" integer NOT NULL DEFAULT 0,
  "lockExpiresAt" timestamptz,
  "lastAttemptAt" timestamptz,
  "lastSuccessAt" timestamptz,
  "hasMore" boolean NOT NULL DEFAULT false,
  error text NOT NULL DEFAULT '',
  "statsExamined" integer NOT NULL DEFAULT 0,
  "statsImported" integer NOT NULL DEFAULT 0,
  "statsSkipped" integer NOT NULL DEFAULT 0,
  "statsDuplicates" integer NOT NULL DEFAULT 0,
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("tenantId", "connectionKey"),
  CONSTRAINT email_mailbox_sync_phase_check
    CHECK (phase IN ('idle', 'running', 'partial', 'complete', 'error'))
);

-- ---------------------------------------------------------------------------
-- RLS: enabled with no policies. Only the service role (which bypasses RLS)
-- can read or write these tables. Revoke client roles explicitly as well.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'PlatformEmailProvider',
    'CompanyEmailProvider',
    'CompanyEmailSettings',
    'EmailConnectionState',
    'CompanyEmailImapMailbox',
    'EmailOauthConnection',
    'EmailOauthPendingState',
    'EmailInboundRoute',
    'EmailMessage',
    'EmailSuppression',
    'EmailSendWebhookEvent',
    'EmailProviderObservation',
    'EmailQuotaPolicy',
    'EmailDailyBucket',
    'EmailQuotaReservation',
    'EmailQuotaEvent',
    'EmailMailboxSyncState'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', t);
  END LOOP;
END $$;

COMMENT ON TABLE public."PlatformEmailProvider" IS
  'Platform-owned email transports (Resend, SMTP). Credentials are AES-256-GCM ciphertext.';
COMMENT ON TABLE public."CompanyEmailProvider" IS
  'Company-owned email transports (BYOK). usePlatformDefaults inherits the platform row.';
COMMENT ON TABLE public."CompanyEmailSettings" IS
  'Company email management mode, sender identity and mailbox sync rules.';
COMMENT ON TABLE public."EmailConnectionState" IS
  'Readiness of each email connection. tenantId = platform for platform routes. One active send route per tenant.';
COMMENT ON TABLE public."CompanyEmailImapMailbox" IS
  'Custom IMAP mailboxes per company (max 10, enforced in app). Credentials are ciphertext.';
COMMENT ON TABLE public."EmailOauthConnection" IS
  'Gmail OAuth grants for send and mailbox sync. Tokens are ciphertext.';
COMMENT ON TABLE public."EmailOauthPendingState" IS
  'OAuth state and PKCE verifier for an in-flight Gmail connect. Expires after 10 minutes.';
COMMENT ON TABLE public."EmailInboundRoute" IS
  'Inbound address to company routes. Requests are approved by superadmin.';
COMMENT ON TABLE public."EmailMessage" IS
  'Transport ledger for every outbound send and received email. Idempotent per tenant key.';
COMMENT ON TABLE public."EmailSuppression" IS
  'Addresses a company must not email (bounce, complaint, unsubscribe, manual).';
COMMENT ON TABLE public."EmailSendWebhookEvent" IS
  'Resend send-event webhooks received. svixId dedupes redeliveries.';
COMMENT ON TABLE public."EmailProviderObservation" IS
  'Resend quota and rate-limit telemetry observed from response headers.';
COMMENT ON TABLE public."EmailQuotaPolicy" IS
  'Per-company daily email guardrail policy (off, observe, enforce).';
COMMENT ON TABLE public."EmailDailyBucket" IS
  'Daily email counts per company, category and org-local day.';
COMMENT ON TABLE public."EmailQuotaReservation" IS
  'Quota reservation lifecycle for one send attempt.';
COMMENT ON TABLE public."EmailQuotaEvent" IS
  'Append-only quota audit trail.';
COMMENT ON TABLE public."EmailMailboxSyncState" IS
  'IMAP / Gmail sync cursor, lock and statistics per company connection.';

-- Rollback (run manually if this migration must be reverted; drops all new tables):
-- DROP TABLE IF EXISTS
--   public."EmailMailboxSyncState", public."EmailQuotaEvent", public."EmailQuotaReservation",
--   public."EmailDailyBucket", public."EmailQuotaPolicy", public."EmailProviderObservation",
--   public."EmailSendWebhookEvent", public."EmailSuppression", public."EmailMessage",
--   public."EmailInboundRoute", public."EmailOauthPendingState", public."EmailOauthConnection",
--   public."CompanyEmailImapMailbox", public."EmailConnectionState", public."CompanyEmailSettings",
--   public."CompanyEmailProvider", public."PlatformEmailProvider";
