/**
 * In-memory DiagnosticDeps for the connection tests. No network, no database.
 * Every store is a Map; the clock and the random source are controlled by the test.
 */

import type {
  CompanyEmailSettingsRow,
  ConnectionStateRow,
  SendEmailInput,
  SendEmailResult,
} from "@/lib/email-center/contracts";
import { EmailStoreError } from "@/lib/email-center/store";
import type { DiagnosticDeps, MailboxCredentialStore, SmtpMailboxStore } from "./deps";

export const T0 = Date.parse("2026-11-07T10:00:00.000Z");

export type FakeProviderRow = { usePlatformDefaults: boolean; enabled: boolean; credentials: Record<string, unknown> };

export type FakeWorld = {
  deps: DiagnosticDeps;
  clock: { ms: number };
  states: Map<string, ConnectionStateRow>;
  settings: Map<string, CompanyEmailSettingsRow>;
  companyProviders: Map<string, FakeProviderRow>;
  platformProviders: Map<string, { enabled: boolean; credentials: Record<string, unknown> }>;
  mailboxes: Map<string, Record<string, unknown>>;
  /** SMTP send mailboxes keyed by tenant and instance id. */
  smtpMailboxes: Map<string, Record<string, unknown>>;
  sent: SendEmailInput[];
  savedProviders: Array<{ scope: "company" | "platform"; tenantId: string; provider: string; credentials: Record<string, unknown>; enabled: boolean }>;
  codes: string[];
  setSendResult(result: SendEmailResult): void;
  setFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): void;
  fetchCalls: Array<{ url: string; method: string; body?: string }>;
  /** Tenant ids passed to disconnectGmailGrant, in call order. */
  gmailDisconnects: string[];
  /** Approved Resend Receiving channel per tenant. Unset means no approved channel. */
  approvedResendChannels: Map<string, "resend_org" | "resend_shared">;
  /** Tenant ids whose pending Resend Receiving requests were cancelled, in call order. */
  pendingResendCancels: string[];
};

export const TEST_SECRET = "test-diagnostic-secret";

export function rowKey(tenantId: string, connectionKey: string): string {
  return `${tenantId}|${connectionKey}`;
}

export function settingsRow(tenantId: string, senderEmail = ""): CompanyEmailSettingsRow {
  return {
    tenantId,
    managementMode: "admin_managed",
    allowGmailOAuth: true,
    allowReadyRouteSelection: true,
    senderName: "",
    senderEmail,
    replyTo: "",
    defaultCc: [],
    defaultBcc: [],
    signature: "",
    bankDetails: "",
    syncLookbackMinutes: 10080,
    syncKeywords: [],
    activeSendKey: "",
    updatedBy: "",
    updatedAt: new Date(T0).toISOString(),
  };
}

export function stateRow(partial: Partial<ConnectionStateRow> & Pick<ConnectionStateRow, "tenantId" | "connectionKey">): ConnectionStateRow {
  return {
    capabilities: ["send"],
    active: false,
    health: "needs_verification",
    failureCode: "",
    failureMessage: "",
    credentialFingerprint: "fp",
    redactedIdentity: "",
    outboundIdentityEmail: "",
    outboundIdentityName: "",
    replyToEmail: "",
    outboundIdentityVerifiedAt: null,
    deliveryInboxEmail: "",
    currentDiagnosticToken: null,
    diagnosticStartedAt: null,
    diagnosticExpiresAt: null,
    deliveryCodeHash: "",
    deliveryCodeExpiresAt: null,
    diagnosticStages: [],
    lastVerifiedAt: null,
    updatedByEmail: "",
    updatedAt: new Date(T0).toISOString(),
    ...partial,
  };
}

export function createFakeWorld(): FakeWorld {
  const clock = { ms: T0 };
  const states = new Map<string, ConnectionStateRow>();
  const settings = new Map<string, CompanyEmailSettingsRow>();
  const companyProviders = new Map<string, FakeProviderRow>();
  const platformProviders = new Map<string, { enabled: boolean; credentials: Record<string, unknown> }>();
  const mailboxes = new Map<string, Record<string, unknown>>();
  const sent: SendEmailInput[] = [];
  const savedProviders: FakeWorld["savedProviders"] = [];
  const codes: string[] = [];
  const fetchCalls: FakeWorld["fetchCalls"] = [];
  const gmailDisconnects: string[] = [];
  const approvedResendChannels = new Map<string, "resend_org" | "resend_shared">();
  const pendingResendCancels: string[] = [];
  let fetchHandler: (url: string, init?: RequestInit) => Response | Promise<Response> = () => new Response("{}", { status: 500 });
  let sendResult: SendEmailResult | null = null;
  let tokenSeq = 0;

  const mailboxStore: MailboxCredentialStore = {
    read: async (tenantId, instanceId) => mailboxes.get(rowKey(tenantId, instanceId)) ?? null,
    add: async (tenantId, credentials) => {
      const instanceId = `box${mailboxes.size + 1}`;
      mailboxes.set(rowKey(tenantId, instanceId), credentials);
      return { ok: true, instanceId };
    },
    update: async (tenantId, instanceId, credentials) => {
      const key = rowKey(tenantId, instanceId);
      if (!mailboxes.has(key)) return { ok: false, reason: "not_found" };
      mailboxes.set(key, credentials);
      return { ok: true };
    },
    remove: async (tenantId, instanceId) => {
      const key = rowKey(tenantId, instanceId);
      if (!mailboxes.has(key)) return { ok: false, reason: "not_found" };
      mailboxes.delete(key);
      return { ok: true };
    },
  };

  const smtpMailboxes = new Map<string, Record<string, unknown>>();
  const smtpMailboxStore: SmtpMailboxStore = {
    read: async (tenantId, instanceId) => smtpMailboxes.get(rowKey(tenantId, instanceId)) ?? null,
    add: async (tenantId, instanceId, credentials) => {
      const key = rowKey(tenantId, instanceId);
      if (smtpMailboxes.has(key)) return { ok: false, reason: "exists" };
      smtpMailboxes.set(key, credentials);
      return { ok: true };
    },
    update: async (tenantId, instanceId, credentials) => {
      const key = rowKey(tenantId, instanceId);
      if (!smtpMailboxes.has(key)) return { ok: false, reason: "not_found" };
      smtpMailboxes.set(key, credentials);
      return { ok: true };
    },
    remove: async (tenantId, instanceId) => {
      const key = rowKey(tenantId, instanceId);
      if (!smtpMailboxes.has(key)) return { ok: false, reason: "not_found" };
      smtpMailboxes.delete(key);
      return { ok: true };
    },
  };

  const deps: DiagnosticDeps = {
    inboundRoutes: {
      approvedResendChannelForTenant: async (tenantId) => approvedResendChannels.get(tenantId) ?? null,
    },
    states: {
      getConnectionState: async (tenantId, connectionKey) => states.get(rowKey(tenantId, connectionKey)) ?? null,
      listConnectionStates: async (tenantId) =>
        [...states.values()].filter((row) => row.tenantId === tenantId).map((row) => ({ ...row })),
      upsertConnectionState: async (row) => {
        states.set(rowKey(row.tenantId, row.connectionKey), { ...row });
      },
      activateSendRoute: async (tenantId, connectionKey) => {
        const target = states.get(rowKey(tenantId, connectionKey));
        if (!target) throw new EmailStoreError("not found", "P0002");
        if (target.health !== "ready") throw new EmailStoreError("not ready", "55000");
        for (const row of states.values()) {
          if (row.tenantId !== tenantId || !row.capabilities.includes("send")) continue;
          row.active = row.connectionKey === connectionKey;
        }
      },
    },
    settings: {
      getCompanySettings: async (tenantId) => settings.get(tenantId) ?? null,
      upsertCompanySettings: async (row) => {
        settings.set(row.tenantId, { ...row });
      },
    },
    providers: {
      getCompanyProviderCredentials: async (tenantId, provider) => {
        const row = companyProviders.get(rowKey(tenantId, provider));
        return row ? { usePlatformDefaults: row.usePlatformDefaults, enabled: row.enabled, credentials: row.credentials } : null;
      },
      getPlatformProviderCredentials: async (provider) => {
        const row = platformProviders.get(provider);
        return row ? { enabled: row.enabled, credentials: row.credentials } : null;
      },
    },
    saveCompanyProvider: async (tenantId, provider, credentials, options) => {
      companyProviders.set(rowKey(tenantId, provider), {
        usePlatformDefaults: options.usePlatformDefaults,
        enabled: options.enabled,
        credentials,
      });
      savedProviders.push({ scope: "company", tenantId, provider, credentials, enabled: options.enabled });
    },
    savePlatformProvider: async (provider, credentials, options) => {
      platformProviders.set(provider, { enabled: options.enabled, credentials });
      savedProviders.push({ scope: "platform", tenantId: "platform", provider, credentials, enabled: options.enabled });
    },
    mailboxes: mailboxStore,
    smtpMailboxes: smtpMailboxStore,
    sendEmail: async (input) => {
      sent.push(input);
      if (sendResult) return sendResult;
      return {
        ok: true,
        messageId: `msg-${sent.length}`,
        providerMessageId: `prov-${sent.length}`,
        rfcMessageId: `rfc-${sent.length}`,
        transport: "resend",
        connectionKey: "resend_send",
        usedPlatformFallback: false,
      };
    },
    fetch: async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      fetchCalls.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : undefined });
      return fetchHandler(url, init);
    },
    smtpVerify: async () => undefined,
    imapCheck: async () => undefined,
    gmailAccess: null,
    disconnectGmailGrant: async (tenantId) => {
      gmailDisconnects.push(tenantId);
      return true;
    },
    cancelPendingResendRequests: async (tenantId) => {
      pendingResendCancels.push(tenantId);
      return 0;
    },
    now: () => clock.ms,
    newToken: () => `tok-${++tokenSeq}`,
    randomCode: () => codes.shift() ?? "000000",
    env: { EMAIL_DIAGNOSTIC_HMAC_SECRET: TEST_SECRET, EMAIL_FROM: "Amekit Sales and Collect <hi@platform.test>" },
  };

  return {
    deps,
    clock,
    states,
    settings,
    companyProviders,
    platformProviders,
    mailboxes,
    smtpMailboxes,
    sent,
    savedProviders,
    codes,
    setSendResult: (result) => {
      sendResult = result;
    },
    setFetch: (handler) => {
      fetchHandler = handler;
    },
    fetchCalls,
    gmailDisconnects,
    approvedResendChannels,
    pendingResendCancels,
  };
}

/** JSON response helper for fetch mocks. */
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
