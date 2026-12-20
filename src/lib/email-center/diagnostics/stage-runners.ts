/**
 * One runner per verification stage. A runner reads what it needs, probes the
 * provider once, and returns an outcome. It never writes the row: run.ts does.
 */

import { companySmtpProviderFor, type ConnectionStateRow, type EmailFailureCode } from "@/lib/email-center/contracts";
import { readResendApiKeys, readSmtpCredentials } from "@/lib/email-center/engine/resolve-route";
import { isPublicMailDomain } from "@/lib/email-center/engine/from-identity";
import { extractBareEmail } from "@/lib/email-center/inbound/process-message";
import { buildImapClientConfig, parseImapPasswordCredentials, type ImapClientConfig } from "@/lib/email-center/mailbox/imap-sync";
import type { SmtpCredentials } from "@/lib/email-center/transports/smtp";
import type { DiagnosticDeps } from "./deps";
import { isSmtpInstanceKey } from "./stages";
import { saveConfirmedInboxAsSender } from "./confirmed-sender";
import { GMAIL_SELF_CHECK_WAITING_DETAIL } from "./self-check-rules";
import { classifyImapError, classifySmtpError, safeProbeDetail } from "./probes";
import { probeResendApiKey, probeResendDomainList, probeResendFromDomain } from "./resend-domain";
import {
  isImapMailboxKey,
  isPlatformConnectionKey,
  isPlatformTenant,
  type VerificationStageId,
} from "./stages";

export type StageOutcome =
  | { status: "passed"; detail: string; patch?: Partial<ConnectionStateRow> }
  | { status: "failed"; failureCode: EmailFailureCode; detail: string; copy?: string }
  | { status: "running"; detail: string };

export type StageContext = {
  tenantId: string;
  connectionKey: string;
  row: ConnectionStateRow;
  deps: DiagnosticDeps;
  nowMs: number;
};

const failed = (failureCode: EmailFailureCode, detail: string): StageOutcome => ({
  status: "failed",
  failureCode,
  detail,
});

/** A failure whose stage detail is also the copy the user sees (not the generic copy for the code). */
const failedWithCopy = (failureCode: EmailFailureCode, copy: string): StageOutcome => ({
  status: "failed",
  failureCode,
  detail: copy,
  copy,
});

const passed = (detail: string, patch?: Partial<ConnectionStateRow>): StageOutcome =>
  patch ? { status: "passed", detail, patch } : { status: "passed", detail };

/** Platform-owned routes read platform credentials: the platform tenant, managed sending, and platform keys. */
function usesPlatformCredentials(ctx: StageContext): boolean {
  return (
    isPlatformTenant(ctx.tenantId) ||
    ctx.connectionKey === "managed_send" ||
    isPlatformConnectionKey(ctx.connectionKey)
  );
}

/** Resend keys the gateway would use: company keys unless the company inherits platform defaults. */
async function resendApiKeysFor(ctx: StageContext): Promise<string[]> {
  const { providers } = ctx.deps;
  if (usesPlatformCredentials(ctx)) {
    const platform = await providers.getPlatformProviderCredentials("resend");
    return platform && platform.enabled ? readResendApiKeys(platform.credentials) : [];
  }
  const company = await providers.getCompanyProviderCredentials(ctx.tenantId, "resend");
  if (company && !company.enabled) return [];
  if (company && !company.usePlatformDefaults) return readResendApiKeys(company.credentials);
  const platform = await providers.getPlatformProviderCredentials("resend");
  return platform && platform.enabled ? readResendApiKeys(platform.credentials) : [];
}

/** SMTP credentials the gateway would use, with the same company-then-platform rule. */
async function smtpCredentialsFor(ctx: StageContext): Promise<SmtpCredentials | null> {
  const { providers } = ctx.deps;
  // A SMTP send mailbox has its own credentials and no platform fallback.
  if (isSmtpInstanceKey(ctx.connectionKey)) {
    const stored = await ctx.deps.smtpMailboxes.read(ctx.tenantId, ctx.connectionKey.slice("smtp_send:".length));
    return stored ? readSmtpCredentials(stored) : null;
  }
  if (usesPlatformCredentials(ctx)) {
    const platform = await providers.getPlatformProviderCredentials("smtp");
    return platform && platform.enabled ? readSmtpCredentials(platform.credentials) : null;
  }
  const company = await providers.getCompanyProviderCredentials(ctx.tenantId, companySmtpProviderFor(ctx.connectionKey));
  if (company && !company.enabled) return null;
  if (company && !company.usePlatformDefaults) return readSmtpCredentials(company.credentials);
  const platform = await providers.getPlatformProviderCredentials("smtp");
  if (platform && !platform.enabled) return null;
  return readSmtpCredentials(platform?.credentials);
}

/**
 * Fails closed: a grant whose scopes are unknown is not proven to read or send mail.
 * gmail_mailbox needs the full mail scope; gmail_send also accepts the send-only scope.
 */
function gmailScopeOk(connectionKey: string, scopes: readonly string[] | undefined): boolean {
  if (!scopes) return false;
  const mailbox = scopes.some((scope) => scope.includes("mail.google.com"));
  if (connectionKey === "gmail_mailbox") return mailbox;
  return mailbox || scopes.some((scope) => scope.includes("gmail.send"));
}

async function runAuth(ctx: StageContext): Promise<StageOutcome> {
  const keys = await resendApiKeysFor(ctx);
  const [apiKey] = keys;
  if (!apiKey) return failed("EMAIL_CONFIGURATION_REQUIRED", "No Resend API key is saved.");
  const probe = await probeResendApiKey(ctx.deps.fetch, apiKey);
  return probe.status === "passed" ? passed(probe.detail) : failed(probe.failureCode, probe.detail);
}

/**
 * The From address the from_domain stage checks: the saved sender first, then the delivery
 * inbox that was just confirmed (salesflow chains from_domain after the code). Platform routes
 * keep the saved From on the state row or in EMAIL_FROM.
 */
async function fromEmailFor(ctx: StageContext): Promise<string> {
  const confirmedInbox = ctx.row.deliveryInboxEmail.trim().toLowerCase();
  if (isPlatformTenant(ctx.tenantId)) {
    const saved = (ctx.row.outboundIdentityEmail || extractBareEmail(ctx.deps.env.EMAIL_FROM ?? "")).trim().toLowerCase();
    return saved || confirmedInbox;
  }
  // A company Resend route is verified against its own From, the one saved on this route.
  // Only with none saved does the confirmed delivery inbox stand in (never the company sender email).
  if (ctx.connectionKey === "resend_send") {
    return ctx.row.outboundIdentityEmail.trim().toLowerCase() || confirmedInbox;
  }
  const settings = await ctx.deps.settings.getCompanySettings(ctx.tenantId);
  return settings?.senderEmail.trim().toLowerCase() || confirmedInbox;
}

async function runFromDomain(ctx: StageContext): Promise<StageOutcome> {
  const fromEmail = await fromEmailFor(ctx);
  if (!fromEmail) return failedWithCopy("FROM_DOMAIN_UNVERIFIED", "Outbound From address is not configured");
  if (isPublicMailDomain(fromEmail)) {
    return failed("FROM_DOMAIN_UNVERIFIED", "Public email providers cannot be the From domain.");
  }
  const keys = await resendApiKeysFor(ctx);
  const [apiKey] = keys;
  if (!apiKey) return failed("EMAIL_CONFIGURATION_REQUIRED", "No Resend API key is saved.");
  const probe = await probeResendFromDomain(ctx.deps.fetch, apiKey, fromEmail);
  if (probe.status === "failed") return failed(probe.failureCode, probe.detail);
  if (ctx.connectionKey === "resend_send" && !isPlatformTenant(ctx.tenantId)) {
    // Salesflow default: a passing check with no saved sender makes the confirmed inbox the sender.
    await saveConfirmedInboxAsSender(ctx.deps, ctx.tenantId, ctx.row.deliveryInboxEmail);
  }
  return passed(probe.detail, {
    outboundIdentityEmail: fromEmail,
    outboundIdentityVerifiedAt: new Date(ctx.nowMs).toISOString(),
  });
}

/** Copy shown when the From address is missing or not authorized for the SMTP mailbox (salesflow wording). */
const SMTP_FROM_NOT_AUTHORIZED = "Enter a From email authorized for your SMTP mailbox before verifying.";

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Company routes that send through SMTP credentials. Both carry the SMTP From rule. */
const SMTP_SEND_KEYS: ReadonlySet<string> = new Set(["smtp_send", "outlook_send"]);
/** An SMTP send mailbox (smtp_send:<instanceId>) carries the same From rule as the fixed SMTP routes. */
function carriesSmtpFromRule(connectionKey: string): boolean {
  return SMTP_SEND_KEYS.has(connectionKey) || isSmtpInstanceKey(connectionKey);
}

/**
 * Company SMTP routes send From the route's own saved From. That From must be the mailbox itself: the
 * SMTP login when the login is an email address. With no saved From, the login is the From.
 * Aliases cannot be proven from the server, so they are refused rather than guessed.
 */
async function authorizedSmtpFrom(ctx: StageContext, login: string): Promise<{ ok: true; from: string } | { ok: false; detail: string }> {
  const mailbox = login.trim().toLowerCase();
  const mailboxIsEmail = EMAIL_SHAPE.test(mailbox);
  // Each route owns its From (ConnectionStateRow.outboundIdentityEmail), never the company sender email.
  const saved = ctx.row.outboundIdentityEmail.trim().toLowerCase();
  const from = saved || (mailboxIsEmail ? mailbox : "");
  if (!from || !mailboxIsEmail || from !== mailbox) return { ok: false, detail: SMTP_FROM_NOT_AUTHORIZED };
  return { ok: true, from };
}

async function runSmtpAuth(ctx: StageContext): Promise<StageOutcome> {
  const credentials = await smtpCredentialsFor(ctx);
  if (!credentials) return failed("EMAIL_CONFIGURATION_REQUIRED", "SMTP host, username and password are not saved.");
  const fromRuleApplies = !isPlatformTenant(ctx.tenantId) && carriesSmtpFromRule(ctx.connectionKey);
  let patch: Partial<ConnectionStateRow> | undefined;
  if (fromRuleApplies) {
    const authorized = await authorizedSmtpFrom(ctx, credentials.username);
    if (!authorized.ok) return failedWithCopy("FROM_DOMAIN_UNVERIFIED", authorized.detail);
    patch = { outboundIdentityEmail: authorized.from, outboundIdentityVerifiedAt: new Date(ctx.nowMs).toISOString() };
  }
  try {
    await ctx.deps.smtpVerify(credentials);
    return passed("SMTP sign-in verified.", patch);
  } catch (err) {
    return failed(classifySmtpError(err), safeProbeDetail(err, [credentials.password]));
  }
}

async function runGmailScope(ctx: StageContext): Promise<StageOutcome> {
  const loader = ctx.deps.gmailAccess;
  if (!loader) return failed("EMAIL_CONFIGURATION_REQUIRED", "Gmail access is not available on the server.");
  let access: Awaited<ReturnType<typeof loader>>;
  try {
    access = await loader(ctx.tenantId, ctx.connectionKey);
  } catch (err) {
    return failed("AUTH_REJECTED", safeProbeDetail(err));
  }
  if (!access || !access.accessToken) return failed("AUTH_REJECTED", "Connect the Google account first.");
  if (!gmailScopeOk(ctx.connectionKey, access.scopes)) {
    return failed("SCOPE_MISSING", "The Google account is missing the mail permission.");
  }
  return passed("Google account permissions verified.");
}

async function imapConfigFor(
  ctx: StageContext,
): Promise<{ config: ImapClientConfig; oauth: boolean; secrets: string[]; address: string } | { failure: StageOutcome }> {
  if (ctx.connectionKey === "gmail_mailbox") {
    const loader = ctx.deps.gmailAccess;
    const access = loader ? await loader(ctx.tenantId, ctx.connectionKey).catch(() => null) : null;
    if (!access?.accessToken || !access.accountEmail) {
      return { failure: failed("AUTH_REJECTED", "Connect the Google account first.") };
    }
    return {
      config: buildImapClientConfig({ accountEmail: access.accountEmail, accessToken: access.accessToken }),
      oauth: true,
      secrets: [access.accessToken],
      address: access.accountEmail,
    };
  }
  if (isImapMailboxKey(ctx.connectionKey)) {
    const instanceId = ctx.connectionKey.slice("imap_mailbox:".length);
    const credentials = parseImapPasswordCredentials(await ctx.deps.mailboxes.read(ctx.tenantId, instanceId));
    if (!credentials) {
      return { failure: failed("EMAIL_CONFIGURATION_REQUIRED", "IMAP host, username and password are not saved.") };
    }
    return {
      config: buildImapClientConfig(credentials),
      oauth: false,
      secrets: [credentials.password],
      address: credentials.username,
    };
  }
  return { failure: failed("EMAIL_CONFIGURATION_REQUIRED", "This connection has no mailbox to read.") };
}

async function runImapRead(ctx: StageContext): Promise<StageOutcome> {
  const resolved = await imapConfigFor(ctx);
  if ("failure" in resolved) return resolved.failure;
  try {
    await ctx.deps.imapCheck(resolved.config);
    return passed("Mailbox sign-in verified.");
  } catch (err) {
    return failed(classifyImapError(err, resolved.oauth), safeProbeDetail(err, resolved.secrets));
  }
}

function challengeSubject(token: string | null): string {
  return `[Amekit Sales and Collect Email Diagnostic] ${token ?? ""}`.trim();
}

async function runImapChallenge(ctx: StageContext): Promise<StageOutcome> {
  // Gmail mailbox: the run sends its own self-sent challenge, then waits for it to arrive.
  const { mailboxSelfCheck } = ctx.deps;
  if (ctx.connectionKey === "gmail_mailbox" && mailboxSelfCheck && ctx.row.currentDiagnosticToken) {
    const sent = await mailboxSelfCheck(ctx.tenantId, ctx.row.currentDiagnosticToken, ctx.deps.gmailAccess);
    if (!sent.ok) return failed(sent.failureCode, sent.detail);
    return { status: "running", detail: GMAIL_SELF_CHECK_WAITING_DETAIL };
  }
  if (isImapMailboxKey(ctx.connectionKey) && ctx.row.currentDiagnosticToken) {
    return sendImapCheckEmail(ctx, ctx.row.currentDiagnosticToken);
  }
  return { status: "running", detail: "Waiting for the mailbox check." };
}

const CHECK_EMAIL_HTML =
  "<p>This is a Amekit Sales and Collect mailbox check. It has no code and needs no reply.</p>";
const CHECK_EMAIL_TEXT = "This is a Amekit Sales and Collect mailbox check. It has no code and needs no reply.";

/**
 * IMAP check: the platform mails one check to the mailbox itself, from the platform sender.
 * Each later verify reads the mailbox (see resumeRun), so the check passes once it lands.
 */
async function sendImapCheckEmail(ctx: StageContext, token: string): Promise<StageOutcome> {
  const resolved = await imapConfigFor(ctx);
  if ("failure" in resolved) return resolved.failure;
  const address = resolved.address.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    return failed("CONNECTION_NOT_READY", "The mailbox login must be an email address to receive the check.");
  }
  const sent = await ctx.deps.sendEmail({
    tenantId: ctx.tenantId,
    lane: "system",
    platformOnly: true,
    purpose: "mailbox_check",
    to: address,
    subject: challengeSubject(token),
    html: CHECK_EMAIL_HTML,
    text: CHECK_EMAIL_TEXT,
  });
  if (!sent.ok) return failed(sent.code, sent.message);
  return { status: "running", detail: `Sent a check email to ${address}. Waiting for it to arrive.` };
}

/**
 * A shared Resend Receiving route receives through the platform endpoint, which verifies with
 * the platform receiving key and secret. The company does not hold those, so the company
 * credential check is skipped for it. An org route keeps the company check.
 */
async function usesSharedReceiving(ctx: StageContext): Promise<boolean> {
  if (usesPlatformCredentials(ctx)) return false;
  try {
    return (await ctx.deps.inboundRoutes.approvedResendChannelForTenant(ctx.tenantId)) === "resend_shared";
  } catch {
    // A failed route read must not invent a shared route: the company check then runs.
    return false;
  }
}

async function runReceivingCredential(ctx: StageContext): Promise<StageOutcome> {
  const { providers } = ctx.deps;
  const receiving = usesPlatformCredentials(ctx) || (await usesSharedReceiving(ctx))
    ? await providers.getPlatformProviderCredentials("resend_receiving")
    : await providers.getCompanyProviderCredentials(ctx.tenantId, "resend_receiving");
  const raw = (receiving?.credentials ?? {}) as { apiKeys?: unknown; apiKey?: unknown; webhookSecret?: unknown };
  const listedKey = Array.isArray(raw.apiKeys) ? raw.apiKeys.find((key): key is string => typeof key === "string") : undefined;
  const apiKey = (listedKey ?? (typeof raw.apiKey === "string" ? raw.apiKey : "")).trim();
  const webhookSecret = typeof raw.webhookSecret === "string" ? raw.webhookSecret.trim() : "";
  if (!apiKey) return failed("RECEIVING_CREDENTIAL_MISSING", "Save the Resend Receiving API key first.");
  if (!webhookSecret) return failed("WEBHOOK_SECRET_INVALID", "Save the Resend Receiving webhook secret first.");
  const probe = await probeResendDomainList(ctx.deps.fetch, apiKey);
  return probe.status === "passed" ? passed(probe.detail) : failed(probe.failureCode, probe.detail);
}

async function runWebhookObservation(ctx: StageContext): Promise<StageOutcome> {
  return {
    status: "running",
    detail: `Send an email to the receiving address with the subject "${challengeSubject(ctx.row.currentDiagnosticToken)}". The check finishes when the webhook arrives.`,
  };
}

/** Runs one stage. delivery_confirmation is handled by run.ts because it needs the delivery code service. */
export async function runStage(stageId: VerificationStageId, ctx: StageContext): Promise<StageOutcome> {
  switch (stageId) {
    case "auth":
      return runAuth(ctx);
    case "from_domain":
      return runFromDomain(ctx);
    case "smtp_auth":
      return runSmtpAuth(ctx);
    case "gmail_scope":
      return runGmailScope(ctx);
    case "imap_read":
      return runImapRead(ctx);
    case "imap_challenge":
      return runImapChallenge(ctx);
    case "receiving_credential":
      return runReceivingCredential(ctx);
    case "webhook_observation":
      return runWebhookObservation(ctx);
    case "delivery_confirmation":
      return { status: "running", detail: "Enter the six-digit code sent to the delivery inbox." };
  }
}
