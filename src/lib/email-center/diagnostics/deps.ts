/**
 * Injection seam for verification, delivery codes and connection services.
 * Production code gets the real stores, gateway, fetch and probes; tests replace
 * any field with an in-memory fake. Nothing else in this folder reaches I/O.
 */

import { randomBytes, randomInt } from "node:crypto";
import {
  FAILURE_CODES,
  type CompanyEmailSettingsRow,
  type ConnectionStateStore,
  type EmailFailureCode,
  type InboundRouteStore,
  type ProviderStore,
  type SendEmailInput,
  type SendEmailResult,
  type SettingsStore,
} from "@/lib/email-center/contracts";
import {
  buildImapClientConfig,
  parseImapPasswordCredentials,
  type ImapClientConfig,
} from "@/lib/email-center/mailbox/imap-sync";
import { DIAGNOSTIC_CHALLENGE_SUBJECT_PREFIX } from "@/lib/email-center/inbound/challenge";
import {
  addMailbox,
  readMailboxCredentials,
  removeMailbox,
  updateMailbox,
} from "@/lib/email-center/store/imap-store";
import { cancelPendingResendRequests, createEmailCenterStores } from "@/lib/email-center/store";
import {
  saveCompanyProviderCredentials,
  savePlatformProviderCredentials,
} from "@/lib/email-center/store/provider-store";
import type { SmtpCredentials } from "@/lib/email-center/transports/smtp";
import { getGmailAccess } from "@/lib/email-center/oauth/access";
import { disconnectGmail } from "@/lib/email-center/oauth/connection-store";
import { getRegisteredGmailAccessLoader, type GmailAccessLoader } from "./gmail-access";
import { defaultImapCheck, defaultSmtpVerify } from "./probes";
import { isImapMailboxKey } from "./stages";
import {
  addSmtpMailbox,
  readSmtpMailbox,
  removeSmtpMailbox,
  updateSmtpMailbox,
  type AddSmtpMailboxResult,
  type SmtpMailboxCredentials,
  type SmtpMailboxWriteResult,
} from "@/lib/email-center/store/smtp-mailbox-store";
import { sendGmailMailboxSelfCheck, type MailboxSelfCheckSender } from "./self-check";

export type ProviderName = "resend" | "smtp" | "smtp_outlook" | "resend_receiving";

export type MailboxAddResult = { ok: true; instanceId: string } | { ok: false; reason: "limit_reached" };
export type MailboxWriteResult = { ok: true } | { ok: false; reason: "not_found" };

/** Mailbox credential storage for imap_mailbox:<instanceId> connections. */
export type MailboxCredentialStore = {
  read(tenantId: string, instanceId: string): Promise<Record<string, unknown> | null>;
  add(tenantId: string, credentials: Record<string, unknown>): Promise<MailboxAddResult>;
  update(tenantId: string, instanceId: string, credentials: Record<string, unknown>): Promise<MailboxWriteResult>;
  remove(tenantId: string, instanceId: string): Promise<MailboxWriteResult>;
};

/** Credentials of one SMTP send mailbox, each keyed by its own instance id. Nothing is shared between mailboxes. */
export type SmtpMailboxStore = {
  read(tenantId: string, instanceId: string): Promise<SmtpMailboxCredentials | null>;
  add(tenantId: string, instanceId: string, credentials: SmtpMailboxCredentials): Promise<AddSmtpMailboxResult>;
  update(tenantId: string, instanceId: string, credentials: SmtpMailboxCredentials): Promise<SmtpMailboxWriteResult>;
  remove(tenantId: string, instanceId: string): Promise<SmtpMailboxWriteResult>;
};

export type DiagnosticDeps = {
  states: ConnectionStateStore;
  settings: SettingsStore;
  providers: ProviderStore;
  /** Approved Resend Receiving channel per company. Decides which receiving credentials verify. */
  inboundRoutes: Pick<InboundRouteStore, "approvedResendChannelForTenant">;
  saveCompanyProvider(
    tenantId: string,
    provider: ProviderName,
    credentials: Record<string, unknown>,
    options: { usePlatformDefaults: boolean; enabled: boolean; updatedBy: string },
  ): Promise<void>;
  savePlatformProvider(
    provider: ProviderName,
    credentials: Record<string, unknown>,
    options: { enabled: boolean; updatedBy: string },
  ): Promise<void>;
  mailboxes: MailboxCredentialStore;
  /** SMTP send mailboxes, one credential record per smtp_send:<instanceId> route. */
  smtpMailboxes: SmtpMailboxStore;
  /** Deletes the company's pending Resend Receiving requests. Disconnect uses it; returns the count. */
  cancelPendingResendRequests(tenantId: string): Promise<number>;
  sendEmail(input: SendEmailInput): Promise<SendEmailResult>;
  fetch: typeof fetch;
  smtpVerify(credentials: SmtpCredentials): Promise<void>;
  imapCheck(config: ImapClientConfig): Promise<void>;
  gmailAccess: GmailAccessLoader | null;
  /** Sends the Gmail mailbox self-check challenge for a run. Optional: when absent the stage only waits. */
  mailboxSelfCheck?: MailboxSelfCheckSender;
  /** Runs one sync of an IMAP mailbox, so a check email that has arrived passes its stage. Optional for tests. */
  syncMailbox?: (tenantId: string, connectionKey: string) => Promise<void>;
  /** True when the IMAP check email for this run sits in the mailbox's junk or spam folder. Optional for tests. */
  findCheckMail?: (tenantId: string, connectionKey: string, token: string) => Promise<boolean>;
  /** Clears the company's Gmail grant and revokes it at Google (best-effort). Returns true when a grant existed. */
  disconnectGmailGrant(tenantId: string, actor: { userId: string; email: string }): Promise<boolean>;
  now(): number;
  newToken(): string;
  randomCode(): string;
  env: Record<string, string | undefined>;
};

export type DiagnosticDepsOverrides = Partial<DiagnosticDeps>;

const FAILURE_CODE_SET: ReadonlySet<string> = new Set<string>(FAILURE_CODES);

/** Narrows a string to a failure code, or returns the fallback when it is not one. */
export function asFailureCodeOr(value: string, fallback: EmailFailureCode): EmailFailureCode {
  return FAILURE_CODE_SET.has(value) ? (value as EmailFailureCode) : fallback;
}


/** Production wiring. Stores and the gateway load lazily, so importing this module has no side effects. */
export function createDiagnosticDeps(overrides: DiagnosticDepsOverrides = {}): DiagnosticDeps {
  const stores = createEmailCenterStores();
  const base: DiagnosticDeps = {
    states: stores.connections,
    settings: stores.settings,
    providers: stores.providers,
    inboundRoutes: stores.inboundRoutes,
    saveCompanyProvider: (tenantId, provider, credentials, options) =>
      saveCompanyProviderCredentials(tenantId, provider, credentials, options),
    savePlatformProvider: (provider, credentials, options) =>
      savePlatformProviderCredentials(provider, credentials, options),
    mailboxes: {
      read: (tenantId, instanceId) => readMailboxCredentials(tenantId, instanceId),
      add: (tenantId, credentials) => addMailbox(tenantId, credentials),
      update: (tenantId, instanceId, credentials) => updateMailbox(tenantId, instanceId, credentials),
      remove: (tenantId, instanceId) => removeMailbox(tenantId, instanceId),
    },
    smtpMailboxes: {
      read: (tenantId, instanceId) => readSmtpMailbox(tenantId, instanceId),
      add: (tenantId, instanceId, credentials) => addSmtpMailbox(tenantId, instanceId, credentials),
      update: (tenantId, instanceId, credentials) => updateSmtpMailbox(tenantId, instanceId, credentials),
      remove: (tenantId, instanceId) => removeSmtpMailbox(tenantId, instanceId),
    },
    sendEmail: async (input) => {
      const { sendCompanyEmail } = await import("@/lib/email-center/send");
      return sendCompanyEmail(input);
    },
    cancelPendingResendRequests: (tenantId) => cancelPendingResendRequests(tenantId),
    fetch: (input, init) => fetch(input, init),
    smtpVerify: defaultSmtpVerify,
    imapCheck: defaultImapCheck,
    // The verify path never depends on import order: the registered loader wins when one
    // exists, otherwise the Gmail access module is used directly.
    gmailAccess: getRegisteredGmailAccessLoader() ?? getGmailAccess,
    mailboxSelfCheck: sendGmailMailboxSelfCheck,
    syncMailbox: async (tenantId, connectionKey) => {
      const { syncMailboxRoute } = await import("@/lib/email-center/mailbox/tick-sync");
      await syncMailboxRoute({ tenantId, connectionKey });
    },
    findCheckMail: async (tenantId, connectionKey, token) => {
      if (!isImapMailboxKey(connectionKey)) return false;
      // The stored mailbox login is read here, and the IMAP client is used read-only.
      const instanceId = connectionKey.slice("imap_mailbox:".length);
      const credentials = parseImapPasswordCredentials(await readMailboxCredentials(tenantId, instanceId));
      if (!credentials) return false;
      const { findSubjectInJunk } = await import("@/lib/email-center/mailbox/junk-check");
      return findSubjectInJunk(buildImapClientConfig(credentials), `${DIAGNOSTIC_CHALLENGE_SUBJECT_PREFIX} ${token}`);
    },
    disconnectGmailGrant: (tenantId, actor) => disconnectGmail(tenantId, actor),
    now: () => Date.now(),
    newToken: () => randomBytes(24).toString("hex"),
    randomCode: () => String(randomInt(0, 1_000_000)).padStart(6, "0"),
    env: process.env,
  };
  return { ...base, ...overrides };
}

/** Settings row used when a company has none yet. Matches the store's read defaults. */
export function defaultSettingsRow(tenantId: string, nowIso: string): CompanyEmailSettingsRow {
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
    updatedAt: nowIso,
  };
}
