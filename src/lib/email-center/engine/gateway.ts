/**
 * Single send gateway for every ERP email flow.
 *
 * Order: idempotent replay -> suppression -> quota (manual and automation only)
 * -> route resolution -> identity -> ledger "queued" -> transport -> settle.
 * Expected provider failures return ok=false; the function never throws.
 * I/O enters only through `deps`.
 */

import {
  PLATFORM_TENANT_ID,
  QUOTA_LANES,
  type CompanyEmailSettingsRow,
  type ConnectionStateRow,
  type ConnectionStateStore,
  type EmailFailureCode,
  type EmailLane,
  type EmailMessageRow,
  type EmailMessageStatus,
  type MessageStore,
  type ProviderStore,
  type QuotaLane,
  type QuotaStore,
  type ResendExhaustionStore,
  type ResolvedRoute,
  type ResolvedSendCredentials,
  type SendEmailInput,
  type SendEmailResult,
  type SettingsStore,
  type SuppressionStore,
  type Transport,
  type Transport_,
} from "../contracts";
import { EMAIL_FAILURE_MESSAGES } from "../copy";
import { withCompanyRecipientDefaults } from "../company-mail-defaults";
import { buildFromIdentity, formatFromHeader, ownRouteFromEmail } from "./from-identity";
import { faultMark, readMark } from "./resend-accounts";
import {
  ACCOUNT_FAULT_CODES,
  ACCOUNT_FAULT_SKIP_MINUTES,
  asFailureCode,
  classifyTransportError,
  isAmbiguousTransportError,
  isRetryableFailureCode,
  quotaResetAt,
} from "./errors";
import { fingerprintResendKey } from "../transports/resend";
import { deriveActiveSendRoute } from "./readiness";
import {
  resolveRoute,
  resolveRouteForConnection,
  type CompanyProviderRow,
  type EnvBag,
  type GmailAccess,
  type PlatformProviderRow,
  type ResolvedRouteCore,
} from "./resolve-route";
import { isSmtpInstanceKey } from "../diagnostics/stages";

export type GatewayTransports = {
  resend: Transport_<Extract<ResolvedSendCredentials, { transport: "resend" }>>;
  smtp: Transport_<Extract<ResolvedSendCredentials, { transport: "smtp" }>>;
  gmail: Transport_<Extract<ResolvedSendCredentials, { transport: "gmail" }>>;
};

export type SendGatewayDeps = {
  settings: SettingsStore;
  providers: ProviderStore;
  connections: ConnectionStateStore;
  messages: MessageStore;
  suppression: SuppressionStore;
  /** Null disables quota governance (observe-only environments). */
  quota: QuotaStore | null;
  /** Remembers platform Resend accounts that are out of quota, so they are skipped until it clears. */
  resendExhaustion?: ResendExhaustionStore;
  transports: GatewayTransports;
  platformFromEmail: string;
  supportEmail: string;
  /** ISO-8601 timestamp. */
  now: () => string;
  newId: () => string;
  /** Environment for the migration-only env fallback. Omit to disable env routes. */
  env?: EnvBag;
  /** Loads Gmail OAuth access for the company's gmail_send route when it is active. */
  gmailAccess?: (tenantId: string, connectionKey: string) => Promise<GmailAccess | null>;
  /** Loads every SMTP send mailbox's credentials for a company, keyed by smtp_send:<instanceId>. */
  smtpMailboxes?: (tenantId: string) => Promise<Record<string, Record<string, unknown>>>;
  /** Company display name, used when company senderName is blank. */
  resolveCompanyName?: (tenantId: string) => Promise<string | null>;
  /**
   * Display name for platform-only mail. Defaults to "Amekit Sales and Collect". A platform route's
   * stored From name takes precedence over it when one is saved.
   */
  platformDisplayName?: string;
};

/** Ledger patch. rfcMessageId is passed through so the store can persist it. */
type MessageStatusPatch = Parameters<MessageStore["updateMessageStatus"]>[2] & {
  rfcMessageId?: string;
};

type TransportPayload = Omit<Parameters<GatewayTransports["resend"]["send"]>[0], "credentials">;

type Recipients = { to: string[]; cc: string[]; bcc: string[] };

const PLATFORM_DISPLAY_NAME_DEFAULT = "Amekit Sales and Collect";

function cleanList(values: readonly string[] | undefined): string[] {
  return (values ?? []).map((value) => value.trim()).filter(Boolean);
}

function recipientsOf(input: SendEmailInput): Recipients {
  const to = cleanList(Array.isArray(input.to) ? input.to : [input.to]);
  return { to, cc: cleanList(input.cc), bcc: cleanList(input.bcc) };
}

function uniqueNormalized(recipients: Recipients): string[] {
  const all = [...recipients.to, ...recipients.cc, ...recipients.bcc].map((address) =>
    address.toLowerCase(),
  );
  return [...new Set(all)];
}

function isQuotaLane(lane: EmailLane): lane is QuotaLane {
  return (QUOTA_LANES as readonly string[]).includes(lane);
}

/**
 * Purposes that carry the company default CC and BCC: invoices and other customer-facing
 * documents. Test sends and anything not listed here never get them.
 */
export const COMPANY_DEFAULT_RECIPIENT_PURPOSES: ReadonlySet<string> = new Set([
  "document",
  "collection_invoice",
  "billing_reminder",
]);

/** Company send routes a manual send may name. Platform and managed routes are never on this list. */
const OVERRIDABLE_ROUTE_KEYS: ReadonlySet<string> = new Set(["resend_send", "smtp_send", "outlook_send", "gmail_send"]);
/** Whether a manual send may name this route: the fixed company routes or one SMTP mailbox. */
function isOverridableRoute(connectionKey: string): boolean {
  return OVERRIDABLE_ROUTE_KEYS.has(connectionKey) || isSmtpInstanceKey(connectionKey);
}

/**
 * Company refusals a platform route can get past: the sender domain is not verified, or the
 * company credentials are rejected. Transient failures, ambiguous outcomes and bad recipients do not retry.
 */
const PLATFORM_RETRY_CODES: ReadonlySet<EmailFailureCode> = new Set<EmailFailureCode>([
  "AUTH_REJECTED",
  "FROM_DOMAIN_UNVERIFIED",
  "FROM_DOMAIN_PERMISSION_DENIED",
  "SMTP_AUTH_FAILED",
  "EMAIL_PROVIDER_RATE_LIMITED",
]);

/**
 * Why a named route cannot carry a manual send, or null when it can. Checked before any send.
 * A route that exists but is not ready reports EMAIL_ROUTE_NOT_READY; every other refusal is
 * EMAIL_ROUTE_OVERRIDE_REJECTED.
 */
function routeOverrideRejection(
  input: SendEmailInput,
  companyTenant: string | null,
  companyStates: readonly ConnectionStateRow[],
  connectionKey: string,
): EmailFailureCode | null {
  if (input.lane !== "manual" || !companyTenant) return "EMAIL_ROUTE_OVERRIDE_REJECTED";
  if (!isOverridableRoute(connectionKey)) return "EMAIL_ROUTE_OVERRIDE_REJECTED";
  const row = companyStates.find(
    (candidate) => candidate.tenantId === companyTenant && candidate.connectionKey === connectionKey,
  );
  if (!row || !row.capabilities.includes("send")) return "EMAIL_ROUTE_OVERRIDE_REJECTED";
  if (row.health !== "ready") return "EMAIL_ROUTE_NOT_READY";
  return null;
}

function failure(
  code: EmailFailureCode,
  messageId: string | null,
  retryable: boolean,
): SendEmailResult {
  return { ok: false, messageId, code, message: EMAIL_FAILURE_MESSAGES[code], retryable };
}

/**
 * Starts a platform Resend send on the first account that is not known to be out of quota. The
 * accounts are the primary, then each fallback in order. Nothing changes when none or all are marked
 * (a stale mark must never stop mail), or when the store cannot be read.
 */
async function skipExhaustedAccounts(core: ResolvedRouteCore, deps: SendGatewayDeps): Promise<ResolvedRouteCore> {
  const credentials = core.credentials;
  if (
    !deps.resendExhaustion ||
    credentials.transport !== "resend" ||
    credentials.source !== "platform" ||
    !core.usedPlatformFallback ||
    !credentials.fallbacks?.length
  ) {
    return core;
  }
  let marks: Record<string, string>;
  try {
    marks = await deps.resendExhaustion.load();
  } catch {
    return core;
  }
  const nowMs = Date.parse(deps.now());
  const primary = { apiKeys: credentials.apiKeys };
  const chain = [primary, ...credentials.fallbacks];
  const alive = chain.filter(
    (account) => !((readMark(marks[fingerprintResendKey(account.apiKeys[0] ?? "")])?.untilMs ?? 0) > nowMs),
  );
  if (alive.length === 0 || alive.length === chain.length) return core;

  const [first, ...rest] = alive;
  const fallbacks = rest as NonNullable<typeof credentials.fallbacks>;
  if (first === primary) {
    return { ...core, credentials: { ...credentials, fallbacks } };
  }
  const account = first as NonNullable<typeof credentials.fallbacks>[number];
  return {
    ...core,
    credentials: { transport: "resend", apiKeys: account.apiKeys, source: "platform", fallbacks },
    platformFromEmail: account.fromEmail,
    platformFromName: account.fromName ?? null,
  };
}

function secretsOf(credentials: ResolvedSendCredentials): string[] {
  switch (credentials.transport) {
    case "resend":
      return credentials.apiKeys;
    case "smtp":
      return [credentials.password];
    case "gmail":
      return [credentials.accessToken];
  }
}

/** Runs a ledger or quota write after a send has already happened; drift must not fail the send. */
async function afterSend(write: () => Promise<unknown>): Promise<void> {
  try {
    await write();
  } catch {
    // Intentionally ignored: the provider already accepted the message.
  }
}

function replayOutcome(row: EmailMessageRow): SendEmailResult {
  switch (row.status) {
    case "queued":
      // A crash between "queued" and the settle step. Never resend automatically.
      return failure("EMAIL_SEND_OUTCOME_UNKNOWN", row.id, false);
    case "failed": {
      const code = asFailureCode(row.errorCode) ?? "EMAIL_TRANSPORT_FAILED";
      return failure(code, row.id, isRetryableFailureCode(code));
    }
    case "blocked": {
      const code = asFailureCode(row.errorCode) ?? "EMAIL_CONFIGURATION_REQUIRED";
      return failure(code, row.id, false);
    }
    default:
      return {
        ok: true,
        messageId: row.id,
        providerMessageId: row.providerMessageId,
        rfcMessageId: row.rfcMessageId,
        transport: row.provider as Transport,
        connectionKey: row.connectionKey,
        usedPlatformFallback: row.usedPlatformFallback,
        fromEmail: row.fromEmail,
      };
  }
}

async function dispatch(
  route: ResolvedRoute,
  payload: TransportPayload,
  transports: GatewayTransports,
): Promise<{ providerMessageId: string; rfcMessageId: string }> {
  const credentials = route.credentials;
  switch (credentials.transport) {
    case "resend":
      return transports.resend.send({ ...payload, credentials });
    case "smtp":
      return transports.smtp.send({ ...payload, credentials });
    case "gmail":
      return transports.gmail.send({ ...payload, credentials });
  }
}

type LedgerDraft = {
  id: string;
  tenantId: string;
  input: SendEmailInput;
  recipients: Recipients;
  now: string;
  status: EmailMessageStatus;
  connectionKey: string;
  provider: string;
  fromEmail: string;
  usedPlatformFallback: boolean;
  errorCode: string;
  errorMessage: string;
};

/** Lanes whose body is kept on the ledger. System mail (OTP, password, invitations) is never stored. */
function keepsBody(lane: EmailLane): boolean {
  return lane === "manual" || lane === "automation";
}

function ledgerRow(draft: LedgerDraft): EmailMessageRow {
  const { input, recipients } = draft;
  const keep = keepsBody(input.lane);
  return {
    id: draft.id,
    tenantId: draft.tenantId,
    direction: "outbound",
    lane: input.lane,
    purpose: input.purpose,
    connectionKey: draft.connectionKey,
    provider: draft.provider,
    status: draft.status,
    fromEmail: draft.fromEmail,
    toEmails: recipients.to,
    ccEmails: recipients.cc,
    bccEmails: recipients.bcc,
    subject: input.subject,
    providerMessageId: "",
    rfcMessageId: "",
    inReplyTo: "",
    referencesHeader: "",
    externalMessageId: "",
    idempotencyKey: input.idempotencyKey?.trim() ?? "",
    domainType: input.domain?.domainType ?? "",
    domainId: input.domain?.domainId ?? "",
    usedPlatformFallback: draft.usedPlatformFallback,
    errorCode: draft.errorCode,
    errorMessage: draft.errorMessage,
    sentByUserId: input.sentByUserId ?? "",
    sentAt: null,
    statusUpdatedAt: draft.now,
    createdAt: draft.now,
    bodyHtml: keep ? input.html : "",
    bodyText: keep ? (input.text ?? "") : "",
    attachments: keep
      ? (input.attachments ?? []).map((attachment) => ({
          filename: attachment.filename,
          contentType: attachment.contentType ?? "",
          size: Buffer.byteLength(attachment.contentBase64, "base64"),
        }))
      : [],
  };
}

/**
 * Send one message through the company's active route (or the platform route
 * for system mail). Returns a SendEmailResult; never throws for provider or policy failures.
 */
export async function sendEmail(input: SendEmailInput, deps: SendGatewayDeps): Promise<SendEmailResult> {
  const companyTenant =
    input.tenantId && input.tenantId !== PLATFORM_TENANT_ID ? input.tenantId : null;
  const ledgerTenant = companyTenant ?? PLATFORM_TENANT_ID;
  const messageId = deps.newId();
  // Company default CC and BCC are added inside the try block, once the company settings are read.
  let recipients: Recipients = recipientsOf(input);
  let droppedSuppressed: string[] = [];
  const idempotencyKey = input.idempotencyKey?.trim() ?? "";
  const now = deps.now();

  /** Quota reservation still held (not accepted, consumed or released). */
  let heldReservation: string | null = null;

  const releaseHeld = async (code: EmailFailureCode): Promise<void> => {
    if (!deps.quota || !companyTenant || !heldReservation) return;
    const reservationId = heldReservation;
    heldReservation = null;
    await afterSend(() => deps.quota!.release(companyTenant, reservationId, code));
  };

  const writeBlocked = async (
    code: EmailFailureCode,
    reason: string,
    connectionKey = "",
    provider = "",
  ): Promise<void> => {
    await afterSend(() =>
      deps.messages.insertMessage(
        ledgerRow({
          id: messageId,
          tenantId: ledgerTenant,
          input,
          recipients,
          now,
          status: "blocked",
          connectionKey,
          provider,
          fromEmail: "",
          usedPlatformFallback: false,
          errorCode: code,
          errorMessage: reason,
        }),
      ),
    );
  };

  try {
    // (a) Idempotent replay: return the stored outcome without sending.
    if (idempotencyKey) {
      const existing = await deps.messages.findByIdempotencyKey(ledgerTenant, idempotencyKey);
      if (existing) return replayOutcome(existing);
    }

    if (recipients.to.length === 0) {
      return failure("EMAIL_INVALID_RECIPIENT", null, false);
    }

    // Company settings, read once. Used for default CC and BCC here and for routing below.
    const companySettings: CompanyEmailSettingsRow | null = companyTenant
      ? await deps.settings.getCompanySettings(companyTenant)
      : null;

    // (b0) A message to several To addresses (a client with more than one email) is not stopped by
    // one bounced address: drop the suppressed ones and send to the rest. If every To address is
    // suppressed, nothing is dropped and the check below blocks the message as before.
    if (recipients.to.length > 1) {
      const flags = await Promise.all(
        recipients.to.map((address) => deps.suppression.isSuppressed(ledgerTenant, address.toLowerCase())),
      );
      const live = recipients.to.filter((_, index) => !flags[index]);
      if (live.length > 0 && live.length < recipients.to.length) {
        droppedSuppressed = recipients.to.filter((a) => !live.includes(a));
        recipients = { ...recipients, to: live };
      }
    }

    // (b) Suppression on every recipient the caller named.
    const named = uniqueNormalized(recipients);
    const namedFlags = await Promise.all(named.map((address) => deps.suppression.isSuppressed(ledgerTenant, address)));
    if (namedFlags.some(Boolean)) {
      await writeBlocked("EMAIL_SUPPRESSED", "Recipient is suppressed");
      return failure("EMAIL_SUPPRESSED", messageId, false);
    }

    // (b2) Company defaults (Settings → Email). Applied to every company send on the manual and
    // automation lanes for document purposes, so each flow gets the same CC and BCC. A default address that is
    // suppressed is dropped instead of blocking the send: the company's default list must not
    // stop every reminder because one internal address bounced.
    // A named-route send (send test) is a check of that route, so it carries no company defaults.
    if (
      companyTenant &&
      isQuotaLane(input.lane) &&
      input.routeConnectionKey === undefined &&
      COMPANY_DEFAULT_RECIPIENT_PURPOSES.has(input.purpose)
    ) {
      // An explicit CC (a dialog the user edited) is final: only the default BCC is added.
      const defaults =
        companySettings && input.ccMode === "explicit"
          ? { ...companySettings, defaultCc: [] as string[] }
          : companySettings;
      const merged = withCompanyRecipientDefaults(recipients, defaults);
      const dropped = new Set<string>();
      const addedFlags = await Promise.all(
        merged.added.map((address) => deps.suppression.isSuppressed(ledgerTenant, address)),
      );
      merged.added.forEach((address, index) => {
        if (addedFlags[index]) dropped.add(address.toLowerCase());
      });
      const keep = (list: string[]) => list.filter((address) => !dropped.has(address.toLowerCase()));
      recipients = { to: merged.recipients.to, cc: keep(merged.recipients.cc), bcc: keep(merged.recipients.bcc) };
    }
    const addresses = uniqueNormalized(recipients);

    // (c) Quota: manual and automation lanes only. system is never governed.
    if (companyTenant && deps.quota && isQuotaLane(input.lane)) {
      const decision = await deps.quota.reserve({
        tenantId: companyTenant,
        lane: input.lane,
        idempotencyKey: idempotencyKey || messageId,
        units: addresses.length,
      });
      if (decision.decision === "block") {
        await writeBlocked("EMAIL_QUOTA_BLOCKED", decision.reason);
        return failure("EMAIL_QUOTA_BLOCKED", messageId, false);
      }
      // "allow" and "would_block" (observe mode) both proceed and hold the reservation.
      heldReservation = decision.reservationId;
    }

    // (d) Route resolution.
    // These reads do not depend on each other, so they run together: each is a database round trip.
    const [
      companyStates,
      platformStates,
      companyResend,
      companySmtp,
      platformResend,
      platformSmtp,
      smtpMailboxes,
      resolvedCompanyName,
    ] = await Promise.all([
      companyTenant ? deps.connections.listConnectionStates(companyTenant) : Promise.resolve([] as ConnectionStateRow[]),
      input.lane === "system"
        ? deps.connections.listConnectionStates(PLATFORM_TENANT_ID)
        : Promise.resolve([] as ConnectionStateRow[]),
      companyTenant ? deps.providers.getCompanyProviderCredentials(companyTenant, "resend") : Promise.resolve(null),
      companyTenant ? deps.providers.getCompanyProviderCredentials(companyTenant, "smtp") : Promise.resolve(null),
      deps.providers.getPlatformProviderCredentials("resend"),
      deps.providers.getPlatformProviderCredentials("smtp"),
      companyTenant && deps.smtpMailboxes ? deps.smtpMailboxes(companyTenant) : Promise.resolve(undefined),
      companyTenant && deps.resolveCompanyName ? deps.resolveCompanyName(companyTenant) : Promise.resolve(null),
    ]);

    const companyProviders = companyTenant
      ? {
          resend: companyResend as CompanyProviderRow | null,
          smtp: companySmtp as CompanyProviderRow | null,
        }
      : {};
    const platformProviders = {
      resend: platformResend as PlatformProviderRow | null,
      smtp: platformSmtp as PlatformProviderRow | null,
    };

    const override = input.routeConnectionKey;
    const routeKeyForGmail = override ?? deriveActiveSendRoute(companyStates);
    let gmailAccess: Record<string, GmailAccess | undefined> | undefined;
    if (companyTenant && deps.gmailAccess && routeKeyForGmail === "gmail_send") {
      gmailAccess = {
        gmail_send: (await deps.gmailAccess(companyTenant, "gmail_send")) ?? undefined,
      };
    }

    const routeInput = {
      lane: input.lane,
      companySettings,
      companyProviders,
      platformProviders,
      connectionStates: [...companyStates, ...platformStates],
      gmailAccess,
      smtpMailboxes,
      env: deps.env ?? {},
      platformOnly: input.platformOnly === true,
      companyTenantId: companyTenant,
    };

    let core: ResolvedRouteCore | null;
    if (override !== undefined) {
      // Named route (send test): refused outright when it cannot carry mail. No fallback.
      const rejection = routeOverrideRejection(input, companyTenant, companyStates, override);
      if (rejection) {
        await releaseHeld(rejection);
        await writeBlocked(rejection, `Route ${override} cannot carry this send`, override);
        return failure(rejection, messageId, false);
      }
      core = companyTenant ? resolveRouteForConnection(routeInput, companyTenant, override) : null;
    } else {
      core = resolveRoute(routeInput);
    }

    if (!core) {
      await releaseHeld("EMAIL_ROUTE_NOT_READY");
      const code: EmailFailureCode =
        input.lane === "system" ? "EMAIL_CONFIGURATION_REQUIRED" : "EMAIL_ROUTE_NOT_READY";
      await writeBlocked(code, "No ready send route");
      return failure(code, messageId, false);
    }

    // A platform Resend account already known to be out of quota is skipped, not asked again on every send.
    const hasFallbackAccounts = core.credentials.transport === "resend" && (core.credentials.fallbacks?.length ?? 0) > 0;
    if (override === undefined) core = await skipExhaustedAccounts(core, deps);

    // (e) From, Reply-To and display name. A platform route's stored From name wins.
    const companyName = companyTenant
      ? resolvedCompanyName
      : (deps.platformDisplayName ?? PLATFORM_DISPLAY_NAME_DEFAULT);
    const toRoute = (candidate: ResolvedRouteCore): ResolvedRoute => {
      const identity = buildFromIdentity({
        companySettings,
        fromOverride: input.fromOverride,
        replyToOverride: input.replyToOverride,
        companyName,
        platformFromName: candidate.platformFromName ?? null,
        forcePlatformFrom: candidate.usedPlatformFallback,
        // A company Resend route sends from its own verified From, never the company sender email.
        // A Gmail route sends as the connected account, so the ledger must record that account.
        // Company SMTP and Outlook routes also send with their own From, when one is saved on the route.
        routeFromEmail: candidate.usedPlatformFallback
          ? undefined
          : candidate.credentials.transport === "gmail"
            ? candidate.credentials.accountEmail
            : ownRouteFromEmail(candidate.connectionKey, candidate.routeFromEmail),
        // Each company route owns its From name and Reply-To; blank ones fall back to the company settings.
        routeFromName: candidate.usedPlatformFallback ? null : (candidate.routeFromName ?? null),
        // A Gmail route has no Reply-To of its own: replies go to the connected account it sends from.
        routeReplyTo: candidate.usedPlatformFallback
          ? null
          : candidate.credentials.transport === "gmail"
            ? candidate.credentials.accountEmail
            : (candidate.routeReplyTo ?? null),
        platformFromEmail:
          candidate.platformFromEmail ??
          (candidate.credentials.transport === "resend" ? candidate.credentials.fromEmail : undefined) ??
          deps.platformFromEmail,
        supportEmail: deps.supportEmail,
        replyToSelf: candidate.usedPlatformFallback,
      });
      return {
        ...candidate,
        fromEmail: identity.from,
        replyTo: identity.replyTo,
        fromName: identity.fromName,
      };
    };

    let route: ResolvedRoute = toRoute(core);
    let attemptId = messageId;

    // (f)-(g) One attempt per route. System mail that the company route refuses (sender domain or
    // credentials) gets one more attempt on the platform route. The failed company attempt stays in the ledger.
    for (;;) {
      // (f) Ledger row in "queued" before the provider call.
      await deps.messages.insertMessage(
        ledgerRow({
          id: attemptId,
          tenantId: ledgerTenant,
          input,
          recipients,
          now,
          status: "queued",
          connectionKey: route.connectionKey,
          provider: route.transport,
          fromEmail: route.fromEmail,
          usedPlatformFallback: route.usedPlatformFallback,
          errorCode: "",
          errorMessage: "",
        }),
      );

      // (g) Transport call.
      const payload: TransportPayload = {
        from: formatFromHeader(route.fromName, route.fromEmail),
        replyTo: route.replyTo,
        to: recipients.to,
        cc: recipients.cc,
        bcc: recipients.bcc,
        subject: input.subject,
        html: input.html,
        text: input.text,
        attachments: input.attachments ?? [],
        headers: input.headers ?? {},
        idempotencyKey: idempotencyKey || attemptId,
      };

      let delivered: { providerMessageId: string; rfcMessageId: string };
      try {
        delivered = await dispatch(route, payload, deps.transports);
      } catch (error) {
        const ambiguous = isAmbiguousTransportError(error);
        const classified = classifyTransportError(error, route.transport, {
          secrets: secretsOf(route.credentials),
        });
        const code: EmailFailureCode = ambiguous ? "EMAIL_SEND_OUTCOME_UNKNOWN" : classified.code;
        const retryable = ambiguous ? false : classified.retryable;

        // The platform Resend account is out of quota, or Resend refused its key or domain: try the next backup account. Resend refused the
        // mail, so repeating it cannot duplicate it, even under an idempotency key. Only the platform's
        // own From is replaced, so a company route that merely inherits the platform key never fails over.
        const nextAccount =
          !ambiguous &&
          (code === "EMAIL_PROVIDER_RATE_LIMITED" || ACCOUNT_FAULT_CODES.has(code)) &&
          override === undefined &&
          route.usedPlatformFallback &&
          route.credentials.transport === "resend"
            ? route.credentials.fallbacks?.[0]
            : undefined;
        // Remember an account that is out of quota until it clears, so the next send skips it.
        const faultAt = ACCOUNT_FAULT_CODES.has(code)
          ? new Date(Date.parse(deps.now()) + ACCOUNT_FAULT_SKIP_MINUTES * 60_000).toISOString()
          : null;
        const resetAt = quotaResetAt(error, deps.now());
        const markValue = resetAt ?? (faultAt ? faultMark(faultAt) : null);
        if (
          markValue &&
          hasFallbackAccounts &&
          deps.resendExhaustion &&
          route.usedPlatformFallback &&
          route.credentials.transport === "resend" &&
          route.credentials.source === "platform"
        ) {
          const exhausted = deps.resendExhaustion;
          const fingerprint = fingerprintResendKey(route.credentials.apiKeys[0] ?? "");
          await afterSend(() => exhausted.mark(fingerprint, markValue));
        }
        await afterSend(() =>
          deps.messages.updateMessageStatus(ledgerTenant, attemptId, {
            status: "failed",
            // The idempotency key moves to the next attempt's row (one ledger row per key).
            ...(nextAccount ? { idempotencyKey: "" } : {}),
            errorCode: code,
            errorMessage: classified.message,
            statusUpdatedAt: deps.now(),
          }),
        );
        if (ambiguous) {
          // Keep the reservation: the provider may have accepted the message.
          heldReservation = null;
        } else if (!nextAccount) {
          await releaseHeld(code);
        }

        if (nextAccount && route.credentials.transport === "resend") {
          attemptId = deps.newId();
          route = toRoute({
            ...route,
            credentials: {
              transport: "resend",
              apiKeys: nextAccount.apiKeys,
              source: "platform",
              fallbacks: route.credentials.fallbacks?.slice(1),
            },
            platformFromEmail: nextAccount.fromEmail,
            platformFromName: nextAccount.fromName ?? null,
          });
          continue;
        }

        // System mail only, and only when the company route itself refused the send (sender domain
        // or credentials). Named-route and manual sends never leave the route they were given.
        const platformRetry =
          !ambiguous &&
          input.lane === "system" &&
          companyTenant !== null &&
          !idempotencyKey &&
          override === undefined &&
          !route.usedPlatformFallback &&
          PLATFORM_RETRY_CODES.has(code)
            ? resolveRoute({ ...routeInput, platformOnly: true })
            : null;
        if (platformRetry) {
          attemptId = deps.newId();
          route = toRoute(platformRetry);
          continue;
        }
        return { ok: false, messageId: attemptId, code, message: EMAIL_FAILURE_MESSAGES[code], retryable };
      }

      // Success: ledger to "sent", then accept and consume the quota reservation.
      const sentAt = deps.now();
      const patch: MessageStatusPatch = {
        status: "sent",
        providerMessageId: delivered.providerMessageId,
        rfcMessageId: delivered.rfcMessageId,
        sentAt,
        statusUpdatedAt: sentAt,
      };
      await afterSend(() => deps.messages.updateMessageStatus(ledgerTenant, attemptId, patch));

      if (companyTenant && deps.quota && heldReservation) {
        const reservationId = heldReservation;
        heldReservation = null;
        await afterSend(() =>
          deps.quota!.accept(companyTenant, reservationId, delivered.providerMessageId),
        );
        await afterSend(() => deps.quota!.consume(companyTenant, reservationId));
      }

      return {
        ok: true,
        messageId: attemptId,
        providerMessageId: delivered.providerMessageId,
        rfcMessageId: delivered.rfcMessageId,
        transport: route.transport,
        connectionKey: route.connectionKey,
        usedPlatformFallback: route.usedPlatformFallback,
        fromEmail: route.fromEmail,
        ...(droppedSuppressed.length > 0 ? { droppedSuppressed } : {}),
      };
    }
  } catch {
    // Unexpected store failure before the provider was called. Fail closed.
    await releaseHeld("EMAIL_TRANSPORT_FAILED");
    return failure("EMAIL_TRANSPORT_FAILED", null, true);
  }
}

