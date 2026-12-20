import { describe, expect, it, vi } from "vitest";
import {
  PLATFORM_TENANT_ID,
  type CompanyEmailSettingsRow,
  type ConnectionStateRow,
  type EmailMessageRow,
  type QuotaStore,
  type SendEmailInput,
} from "../contracts";
import { EMAIL_FAILURE_MESSAGES } from "../copy";
import { EmailTransportHttpError, quotaResetAt } from "./errors";
import { sendEmail, type GatewayTransports, type SendGatewayDeps } from "./gateway";

const ACME = "acme";
const PLATFORM_FROM = "hi@platform.test";
const SUPPORT = "support@platform.test";

const SETTINGS: CompanyEmailSettingsRow = {
  tenantId: ACME,
  managementMode: "admin_managed",
  allowGmailOAuth: false,
  allowReadyRouteSelection: true,
  senderName: "Acme Sales",
  senderEmail: "sales@acme.test",
  replyTo: "help@acme.test",
  defaultCc: [],
  defaultBcc: [],
  signature: "",
  bankDetails: "",
  syncLookbackMinutes: 60,
  syncKeywords: [],
  activeSendKey: "resend_send",
  updatedBy: "",
  updatedAt: "2026-11-07T00:00:00.000Z",
};

function state(
  tenantId: string,
  connectionKey: string,
  overrides: Partial<ConnectionStateRow> = {},
): ConnectionStateRow {
  return {
    tenantId,
    connectionKey,
    capabilities: ["send"],
    active: true,
    health: "ready",
    failureCode: "",
    failureMessage: "",
    credentialFingerprint: "",
    redactedIdentity: "",
    // A company Resend route sends from its own verified From, not the company sender email.
    outboundIdentityEmail: connectionKey === "resend_send" ? "sales@acme.test" : "",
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
    updatedAt: "2026-11-07T00:00:00.000Z",
    ...overrides,
  };
}

type QuotaDecision = Awaited<ReturnType<QuotaStore["reserve"]>>;

type HarnessOptions = {
  states?: ConnectionStateRow[];
  suppressed?: string[];
  settings?: Partial<CompanyEmailSettingsRow>;
  quotaDecision?: QuotaDecision | "no_store";
  seedRows?: EmailMessageRow[];
  resendSend?: (input: unknown) => Promise<unknown>;
  insertFails?: boolean;
  /** Stored platform Resend payload. Defaults to one API key and no From name. */
  platformResend?: Record<string, unknown>;
};

function makeHarness(options: HarnessOptions = {}) {
  const rows: EmailMessageRow[] = [...(options.seedRows ?? [])];
  const log: string[] = [];
  let idSeq = 0;

  const resendSend = vi.fn(
    options.resendSend ??
      (async () => ({ providerMessageId: "pm_1", rfcMessageId: "<rfc-1@resend.test>" })),
  );
  const transports: GatewayTransports = {
    resend: { transport: "resend", send: resendSend as GatewayTransports["resend"]["send"] },
    smtp: { transport: "smtp", send: vi.fn(async () => ({ providerMessageId: "smtp_1", rfcMessageId: "<s@x>" })) },
    gmail: { transport: "gmail", send: vi.fn(async () => ({ providerMessageId: "g_1", rfcMessageId: "<g@x>" })) },
  };

  const quota: QuotaStore | null =
    options.quotaDecision === "no_store"
      ? null
      : {
          reserve: vi.fn(async () => {
            log.push("reserve");
            return (options.quotaDecision ?? { decision: "allow", reservationId: "res_1" }) as QuotaDecision;
          }),
          accept: vi.fn(async () => {
            log.push("accept");
          }),
          consume: vi.fn(async () => {
            log.push("consume");
          }),
          release: vi.fn(async (_tenant: string, _id: string, code: string) => {
            log.push(`release:${code}`);
          }),
        };

  const deps: SendGatewayDeps = {
    settings: {
      getCompanySettings: vi.fn(async (tenantId: string) => (tenantId === ACME ? { ...SETTINGS, ...(options.settings ?? {}) } : null)),
      upsertCompanySettings: vi.fn(async () => {}),
    },
    providers: {
      getCompanyProviderCredentials: vi.fn(async (_tenant: string, provider: string) => {
        if (provider === "resend") {
          return {
            usePlatformDefaults: false,
            enabled: true,
            credentials: { apiKeys: ["re_company_key_0000000001"] },
          };
        }
        if (provider === "smtp") {
          return {
            usePlatformDefaults: false,
            enabled: true,
            credentials: { host: "smtp.acme.test", port: 587, username: "sales@acme.test", password: "smtp-pass-0001" },
          };
        }
        return null;
      }),
      getPlatformProviderCredentials: vi.fn(async (provider: string) =>
        provider === "resend"
          ? {
              enabled: true,
              credentials: options.platformResend ?? { apiKeys: ["re_platform_key_000000001"] },
            }
          : null,
      ),
    },
    connections: {
      getConnectionState: vi.fn(async () => null),
      listConnectionStates: vi.fn(async (tenantId: string) =>
        (options.states ?? [state(ACME, "resend_send"), state(PLATFORM_TENANT_ID, "platform_resend_send")]).filter(
          (row) => row.tenantId === tenantId,
        ),
      ),
      upsertConnectionState: vi.fn(async () => {}),
      activateSendRoute: vi.fn(async () => {}),
    },
    messages: {
      findByIdempotencyKey: vi.fn(
        async (tenantId: string, key: string) =>
          rows.find((row) => row.tenantId === tenantId && row.idempotencyKey === key) ?? null,
      ),
      insertMessage: vi.fn(async (row: EmailMessageRow) => {
        if (options.insertFails && row.status === "queued") throw new Error("db down");
        rows.push({ ...row });
      }),
      updateMessageStatus: vi.fn(async (tenantId: string, id: string, patch: Record<string, unknown>) => {
        const row = rows.find((candidate) => candidate.id === id && candidate.tenantId === tenantId);
        if (row) Object.assign(row, patch);
      }),
      listForDomain: vi.fn(async () => []),
    },
    suppression: {
      isSuppressed: vi.fn(async (_tenant: string, email: string) => (options.suppressed ?? []).includes(email)),
      add: vi.fn(async () => {}),
    },
    quota,
    transports,
    platformFromEmail: PLATFORM_FROM,
    supportEmail: SUPPORT,
    now: () => "2026-11-07T10:00:00.000Z",
    newId: () => `msg_${++idSeq}`,
    env: {},
  };

  return { deps, rows, log, resendSend, quota, transports };
}

const MANUAL: SendEmailInput = {
  tenantId: ACME,
  lane: "manual",
  purpose: "document",
  to: "buyer@example.test",
  subject: "Invoice SI-1",
  html: "<p>Invoice</p>",
  idempotencyKey: "idem-key-0001",
};

describe("sendEmail: success path", () => {
  it("sends through the company route, writes the ledger and accepts then consumes quota", async () => {
    const h = makeHarness();
    const result = await sendEmail(MANUAL, h.deps);

    expect(result).toEqual({
      ok: true,
      messageId: "msg_1",
      providerMessageId: "pm_1",
      rfcMessageId: "<rfc-1@resend.test>",
      transport: "resend",
      connectionKey: "resend_send",
      usedPlatformFallback: false,
      fromEmail: "sales@acme.test",
    });
    expect(h.resendSend).toHaveBeenCalledTimes(1);
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({
      from: "Acme Sales <sales@acme.test>",
      replyTo: "help@acme.test",
      to: ["buyer@example.test"],
      idempotencyKey: "idem-key-0001",
      credentials: { apiKeys: ["re_company_key_0000000001"], source: "company" },
    });
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0]).toMatchObject({
      status: "sent",
      providerMessageId: "pm_1",
      rfcMessageId: "<rfc-1@resend.test>",
      sentAt: "2026-11-07T10:00:00.000Z",
      fromEmail: "sales@acme.test",
    });
    expect(h.log).toEqual(["reserve", "accept", "consume"]);
  });

  it("does not touch quota on the system lane", async () => {
    const h = makeHarness();
    const result = await sendEmail({ ...MANUAL, lane: "system", purpose: "invitation" }, h.deps);
    expect(result.ok).toBe(true);
    expect(h.quota!.reserve).not.toHaveBeenCalled();
    expect(h.log).toEqual([]);
  });

  it("sends platform-only system mail without a tenant", async () => {
    const h = makeHarness({ states: [state(PLATFORM_TENANT_ID, "platform_resend_send")] });
    const result = await sendEmail(
      { lane: "system", purpose: "otp", to: "new@example.test", subject: "Code", html: "<p>1</p>" },
      h.deps,
    );
    expect(result).toMatchObject({ ok: true, usedPlatformFallback: true, connectionKey: "platform_resend_send" });
    expect(h.rows[0]).toMatchObject({ tenantId: PLATFORM_TENANT_ID, status: "sent" });
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({
      from: "Amekit Sales and Collect <hi@platform.test>",
      credentials: { apiKeys: ["re_platform_key_000000001"], source: "platform" },
    });
  });
});

describe("sendEmail: ledger body capture", () => {
  const WITH_BODY: SendEmailInput = {
    ...MANUAL,
    text: "Invoice text",
    attachments: [{ filename: "SI-1.pdf", contentBase64: "QUJDRA==", contentType: "application/pdf" }],
  };

  it("keeps the body and attachment metadata for manual mail", async () => {
    const h = makeHarness();
    await sendEmail(WITH_BODY, h.deps);
    expect(h.rows[0]).toMatchObject({
      bodyHtml: "<p>Invoice</p>",
      bodyText: "Invoice text",
      attachments: [{ filename: "SI-1.pdf", contentType: "application/pdf", size: 4 }],
    });
  });

  it("keeps the body for automation mail", async () => {
    const h = makeHarness();
    await sendEmail({ ...WITH_BODY, lane: "automation", idempotencyKey: "idem-key-0002" }, h.deps);
    expect(h.rows[0]?.bodyHtml).toBe("<p>Invoice</p>");
  });

  it("never stores the body of system mail", async () => {
    const h = makeHarness();
    await sendEmail({ ...WITH_BODY, lane: "system", purpose: "otp", html: "<p>Code 123456</p>" }, h.deps);
    expect(h.rows[0]).toMatchObject({ bodyHtml: "", bodyText: "", attachments: [] });
  });
});

describe("sendEmail: platform From name", () => {
  const PLATFORM_ONLY = [state(PLATFORM_TENANT_ID, "platform_resend_send")];
  const PLATFORM_KEYS = { apiKeys: ["re_platform_key_000000001"] };
  const SYSTEM: SendEmailInput = { lane: "system", purpose: "otp", to: "new@example.test", subject: "Code", html: "<p>1</p>" };

  it("uses the stored From name for platform-only system mail", async () => {
    const h = makeHarness({ states: PLATFORM_ONLY, platformResend: { ...PLATFORM_KEYS, fromName: "Ops Desk" } });
    const result = await sendEmail(SYSTEM, h.deps);
    expect(result).toMatchObject({ ok: true, usedPlatformFallback: true });
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({ from: "Ops Desk <hi@platform.test>" });
  });

  it("uses the stored From name on a company system fallback and keeps the company reply-to", async () => {
    const h = makeHarness({
      states: [state(ACME, "resend_send", { health: "degraded" }), state(PLATFORM_TENANT_ID, "platform_resend_send")],
      platformResend: { ...PLATFORM_KEYS, fromName: "Amekit Sales and Collect Support" },
    });
    const result = await sendEmail({ ...MANUAL, lane: "system", purpose: "invitation" }, h.deps);
    expect(result).toMatchObject({ ok: true, usedPlatformFallback: true });
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({
      from: "Amekit Sales and Collect Support <hi@platform.test>",
      replyTo: "help@acme.test",
    });
  });

  it("keeps the platform display name when the stored From name is blank", async () => {
    const h = makeHarness({ states: PLATFORM_ONLY, platformResend: { ...PLATFORM_KEYS, fromName: "   " } });
    await sendEmail(SYSTEM, h.deps);
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({ from: "Amekit Sales and Collect <hi@platform.test>" });
  });

  it("never applies a platform From name to company sends on the company route", async () => {
    const h = makeHarness({ platformResend: { ...PLATFORM_KEYS, fromName: "Ops Desk" } });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({ ok: true, usedPlatformFallback: false });
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({ from: "Acme Sales <sales@acme.test>" });
  });
});

describe("sendEmail: idempotency", () => {
  it("replays the stored outcome without sending again", async () => {
    const h = makeHarness();
    const first = await sendEmail(MANUAL, h.deps);
    const second = await sendEmail(MANUAL, h.deps);
    expect(second).toEqual(first);
    expect(h.resendSend).toHaveBeenCalledTimes(1);
    expect(h.rows).toHaveLength(1);
  });

  it("does not resend a queued row left by an interrupted send", async () => {
    const queued: EmailMessageRow = {
      id: "old_1",
      tenantId: ACME,
      direction: "outbound",
      lane: "manual",
      purpose: "document",
      connectionKey: "resend_send",
      provider: "resend",
      status: "queued",
      fromEmail: "sales@acme.test",
      toEmails: ["buyer@example.test"],
      ccEmails: [],
      bccEmails: [],
      subject: "Invoice SI-1",
      providerMessageId: "",
      rfcMessageId: "",
      inReplyTo: "",
      referencesHeader: "",
      externalMessageId: "",
      idempotencyKey: "idem-key-0001",
      domainType: "",
      domainId: "",
      usedPlatformFallback: false,
      errorCode: "",
      errorMessage: "",
      sentByUserId: "",
      sentAt: null,
      statusUpdatedAt: "2026-11-07T09:00:00.000Z",
      createdAt: "2026-11-07T09:00:00.000Z",
    };
    const h = makeHarness({ seedRows: [queued] });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_SEND_OUTCOME_UNKNOWN", retryable: false });
    expect(h.resendSend).not.toHaveBeenCalled();
  });

  it("does not replay a key across tenants", async () => {
    const h = makeHarness();
    const first = await sendEmail(MANUAL, h.deps);
    // "other" has no route of its own, so it sends through Amekit-managed sending: a new send, not a replay.
    const other = await sendEmail({ ...MANUAL, tenantId: "other" }, h.deps);
    expect(other).toMatchObject({ ok: true, connectionKey: "managed_send" });
    expect(other.messageId).not.toBe(first.messageId);
    expect(h.resendSend).toHaveBeenCalledTimes(2);
  });
});

describe("sendEmail: suppression and recipients", () => {
  it("blocks the whole message when any recipient is suppressed", async () => {
    const h = makeHarness({ suppressed: ["blocked@example.test"] });
    const result = await sendEmail(
      { ...MANUAL, to: ["ok@example.test"], cc: ["blocked@example.test"] },
      h.deps,
    );
    expect(result).toMatchObject({ ok: false, code: "EMAIL_SUPPRESSED", retryable: false });
    expect(h.resendSend).not.toHaveBeenCalled();
    expect(h.quota!.reserve).not.toHaveBeenCalled();
    expect(h.rows[0]).toMatchObject({ status: "blocked", errorCode: "EMAIL_SUPPRESSED" });
  });

  it("sends to the other To addresses when only some are suppressed", async () => {
    const h = makeHarness({ suppressed: ["blocked@example.test"] });
    const result = await sendEmail({ ...MANUAL, to: ["ok@example.test", "Blocked@Example.test", "two@example.test"] }, h.deps);
    expect(result).toMatchObject({ ok: true });
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({ to: ["ok@example.test", "two@example.test"] });
  });

  it("still blocks when every To address is suppressed", async () => {
    const h = makeHarness({ suppressed: ["a@example.test", "b@example.test"] });
    const result = await sendEmail({ ...MANUAL, to: ["a@example.test", "b@example.test"] }, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_SUPPRESSED" });
    expect(h.resendSend).not.toHaveBeenCalled();
  });

  it("matches suppressed addresses case-insensitively", async () => {
    const h = makeHarness({ suppressed: ["blocked@example.test"] });
    const result = await sendEmail({ ...MANUAL, to: "Blocked@Example.test" }, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_SUPPRESSED" });
  });

  it("rejects a message with no recipients", async () => {
    const h = makeHarness();
    const result = await sendEmail({ ...MANUAL, to: [] }, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_INVALID_RECIPIENT", messageId: null });
  });
});

describe("sendEmail: company defaults (CC, BCC)", () => {
  const WITH_DEFAULTS = {
    defaultCc: ["accounts@acme.test", "buyer@example.test"],
    defaultBcc: ["audit@acme.test", "accounts@acme.test"],
  };

  it("adds the company default CC and BCC once, skipping the party's own address", async () => {
    const h = makeHarness({ settings: WITH_DEFAULTS });
    await sendEmail({ ...MANUAL, cc: ["boss@acme.test", "ACCOUNTS@acme.test"] }, h.deps);

    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({
      to: ["buyer@example.test"],
      cc: ["boss@acme.test", "ACCOUNTS@acme.test"],
      bcc: ["audit@acme.test"],
    });
  });

  it("applies the defaults on the automation lane as well", async () => {
    const h = makeHarness({ settings: WITH_DEFAULTS });
    await sendEmail({ ...MANUAL, lane: "automation" }, h.deps);
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({ bcc: ["audit@acme.test"] });
  });

  it("never applies defaults to system mail", async () => {
    const h = makeHarness({ settings: WITH_DEFAULTS });
    await sendEmail({ ...MANUAL, lane: "system", tenantId: undefined, purpose: "otp" }, h.deps);
    const call = h.resendSend.mock.calls[0]![0] as { cc?: string[]; bcc?: string[] };
    expect(call.cc ?? []).toEqual([]);
    expect(call.bcc ?? []).toEqual([]);
  });

  it("drops a suppressed default address without blocking the send", async () => {
    const h = makeHarness({ settings: WITH_DEFAULTS, suppressed: ["audit@acme.test"] });
    const result = await sendEmail(MANUAL, h.deps);

    expect(result).toMatchObject({ ok: true });
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({ cc: ["accounts@acme.test"], bcc: [] });
  });

  it("still blocks when a typed recipient is suppressed", async () => {
    const h = makeHarness({ settings: WITH_DEFAULTS, suppressed: ["boss@acme.test"] });
    const result = await sendEmail({ ...MANUAL, cc: ["boss@acme.test"] }, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_SUPPRESSED" });
  });

  it("keeps the CC the caller chose when ccMode is explicit, and still adds the default BCC", async () => {
    const h = makeHarness({ settings: WITH_DEFAULTS });
    await sendEmail({ ...MANUAL, cc: ["boss@acme.test"], ccMode: "explicit" }, h.deps);
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({ cc: ["boss@acme.test"], bcc: ["audit@acme.test", "accounts@acme.test"] });
  });

  it("sends no CC when an explicit send removed every default", async () => {
    const h = makeHarness({ settings: WITH_DEFAULTS });
    await sendEmail({ ...MANUAL, ccMode: "explicit" }, h.deps);
    const call = h.resendSend.mock.calls[0]![0] as { cc?: string[] };
    expect(call.cc ?? []).toEqual([]);
  });

  it("does not apply defaults to purposes that are not documents, such as a test email", async () => {
    const h = makeHarness({ settings: WITH_DEFAULTS });
    await sendEmail({ ...MANUAL, purpose: "test" }, h.deps);
    const call = h.resendSend.mock.calls[0]![0] as { cc?: string[]; bcc?: string[] };
    expect(call.cc ?? []).toEqual([]);
    expect(call.bcc ?? []).toEqual([]);
  });

  it("does not apply defaults to a named-route send test", async () => {
    const h = makeHarness({ settings: WITH_DEFAULTS });
    await sendEmail({ ...MANUAL, routeConnectionKey: "resend_send" }, h.deps);
    const call = h.resendSend.mock.calls[0]![0] as { cc?: string[]; bcc?: string[] };
    expect(call.cc ?? []).toEqual([]);
    expect(call.bcc ?? []).toEqual([]);
  });
});

describe("sendEmail: quota", () => {
  it("blocks with EMAIL_QUOTA_BLOCKED and does not send", async () => {
    const h = makeHarness({ quotaDecision: { decision: "block", reservationId: null, reason: "daily cap" } });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_QUOTA_BLOCKED", retryable: false });
    expect(h.resendSend).not.toHaveBeenCalled();
    expect(h.rows[0]).toMatchObject({ status: "blocked", errorCode: "EMAIL_QUOTA_BLOCKED" });
  });

  it("proceeds in observe mode on would_block and still settles the reservation", async () => {
    const h = makeHarness({ quotaDecision: { decision: "would_block", reservationId: "res_obs" } });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result.ok).toBe(true);
    expect(h.log).toEqual(["reserve", "accept", "consume"]);
    expect(h.quota!.accept).toHaveBeenCalledWith(ACME, "res_obs", "pm_1");
  });

  it("works without a quota store", async () => {
    const h = makeHarness({ quotaDecision: "no_store" });
    expect((await sendEmail(MANUAL, h.deps)).ok).toBe(true);
  });
});

describe("sendEmail: routing", () => {
  it("returns EMAIL_ROUTE_NOT_READY for manual when the company route is degraded, and releases quota", async () => {
    const h = makeHarness({
      states: [
        state(ACME, "resend_send", { health: "degraded" }),
        state(PLATFORM_TENANT_ID, "platform_resend_send"),
      ],
    });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_ROUTE_NOT_READY", retryable: false });
    expect(h.resendSend).not.toHaveBeenCalled();
    expect(h.log).toEqual(["reserve", "release:EMAIL_ROUTE_NOT_READY"]);
  });

  it("never falls back to the platform route for automation", async () => {
    const h = makeHarness({
      states: [
        state(ACME, "resend_send", { health: "blocked" }),
        state(PLATFORM_TENANT_ID, "platform_resend_send"),
      ],
    });
    const result = await sendEmail({ ...MANUAL, lane: "automation" }, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_ROUTE_NOT_READY" });
    expect(h.resendSend).not.toHaveBeenCalled();
  });

  it("falls back to the platform route for system mail and keeps company reply-to", async () => {
    const h = makeHarness({
      states: [
        state(ACME, "resend_send", { health: "degraded" }),
        state(PLATFORM_TENANT_ID, "platform_resend_send"),
      ],
    });
    const result = await sendEmail({ ...MANUAL, lane: "system", purpose: "invitation" }, h.deps);
    expect(result).toMatchObject({
      ok: true,
      connectionKey: "platform_resend_send",
      usedPlatformFallback: true,
    });
    expect(h.resendSend.mock.calls[0]![0]).toMatchObject({
      from: "Acme Sales <hi@platform.test>",
      replyTo: "help@acme.test",
      credentials: { apiKeys: ["re_platform_key_000000001"] },
    });
    expect(h.rows[0]).toMatchObject({ usedPlatformFallback: true, fromEmail: "hi@platform.test" });
  });

  it("returns EMAIL_CONFIGURATION_REQUIRED when system mail has no route at all", async () => {
    const h = makeHarness({ states: [state(ACME, "resend_send", { health: "blocked" })] });
    const result = await sendEmail({ ...MANUAL, lane: "system" }, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_CONFIGURATION_REQUIRED" });
  });
});

describe("sendEmail: transport failures", () => {
  it("marks a definite failure, releases quota and reports a retryable code on 503", async () => {
    const h = makeHarness({
      resendSend: async () => {
        throw new EmailTransportHttpError({ httpStatus: 503, message: "upstream down" });
      },
    });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_TRANSPORT_FAILED", retryable: true });
    expect(h.rows[0]).toMatchObject({ status: "failed", errorCode: "EMAIL_TRANSPORT_FAILED" });
    expect(h.log).toEqual(["reserve", "release:EMAIL_TRANSPORT_FAILED"]);
  });

  it("keeps the reservation and returns EMAIL_SEND_OUTCOME_UNKNOWN on a timeout", async () => {
    const h = makeHarness({
      resendSend: async () => {
        throw new EmailTransportHttpError({ httpStatus: 408, message: "Resend request timed out" });
      },
    });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({
      ok: false,
      code: "EMAIL_SEND_OUTCOME_UNKNOWN",
      retryable: false,
    });
    expect(h.quota!.release).not.toHaveBeenCalled();
    expect(h.quota!.accept).not.toHaveBeenCalled();
    expect(h.log).toEqual(["reserve"]);
    expect(h.rows[0]).toMatchObject({ status: "failed", errorCode: "EMAIL_SEND_OUTCOME_UNKNOWN" });
  });

  it("maps 429 to a retryable rate-limit failure", async () => {
    const h = makeHarness({
      resendSend: async () => {
        throw new EmailTransportHttpError({ httpStatus: 429, message: "slow down", retryAfterMs: 1000 });
      },
    });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_PROVIDER_RATE_LIMITED", retryable: true });
  });

  it("maps 422 to a non-retryable invalid recipient failure", async () => {
    const h = makeHarness({
      resendSend: async () => {
        throw new EmailTransportHttpError({ httpStatus: 422, message: "bad to" });
      },
    });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_INVALID_RECIPIENT", retryable: false });
  });

  it("never leaks provider text or keys into the user message", async () => {
    const h = makeHarness({
      resendSend: async () => {
        throw new EmailTransportHttpError({ httpStatus: 401, message: "key re_company_key_0000000001 rejected" });
      },
    });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).not.toContain("re_company");
      expect(result.message).toBe(EMAIL_FAILURE_MESSAGES.AUTH_REJECTED);
    }
    expect(h.rows[0]!.errorMessage).not.toContain("re_company_key_0000000001");
  });

  it("classifies non-Error throws without throwing from the gateway", async () => {
    const h = makeHarness({
      resendSend: async () => {
        throw "weird";
      },
    });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_TRANSPORT_FAILED", retryable: true });
  });

  it("returns a retryable failure without sending when the ledger write fails", async () => {
    const h = makeHarness({ insertFails: true });
    const result = await sendEmail(MANUAL, h.deps);
    expect(result).toMatchObject({ ok: false, code: "EMAIL_TRANSPORT_FAILED", retryable: true, messageId: null });
    expect(h.resendSend).not.toHaveBeenCalled();
    expect(h.log).toEqual(["reserve", "release:EMAIL_TRANSPORT_FAILED"]);
  });
});

describe("sendEmail: Gmail route records the connected account as From", () => {
  it("writes the Gmail account, not the company sender, to the ledger and the result", async () => {
    const h = makeHarness({
      states: [state(ACME, "resend_send"), state(ACME, "gmail_send", { outboundIdentityEmail: "" })],
    });
    h.deps.gmailAccess = vi.fn(async () => ({ accountEmail: "owner@gmail.com", accessToken: "ya29.token" }));

    const result = await sendEmail({ ...MANUAL, routeConnectionKey: "gmail_send" }, h.deps);

    expect(result).toMatchObject({ ok: true, connectionKey: "gmail_send", fromEmail: "owner@gmail.com" });
    expect(h.rows.find((row) => row.connectionKey === "gmail_send")?.fromEmail).toBe("owner@gmail.com");
    expect(h.rows.some((row) => row.fromEmail === SETTINGS.senderEmail)).toBe(false);
  });

  it("uses the connected Gmail account as the Reply-To, not the company Reply-To", async () => {
    const h = makeHarness({
      states: [state(ACME, "resend_send"), state(ACME, "gmail_send", { outboundIdentityEmail: "" })],
    });
    h.deps.gmailAccess = vi.fn(async () => ({ accountEmail: "owner@gmail.com", accessToken: "ya29.token" }));

    const result = await sendEmail({ ...MANUAL, routeConnectionKey: "gmail_send" }, h.deps);

    expect(result).toMatchObject({ ok: true, connectionKey: "gmail_send", fromEmail: "owner@gmail.com" });
    const sent = vi.mocked(h.transports.gmail.send).mock.calls.at(-1)?.[0] as { replyTo?: string } | undefined;
    expect(sent?.replyTo).toBe("owner@gmail.com");
  });
});

describe("sendEmail: named route override (send test)", () => {
  const ACTIVE_RESEND = state(ACME, "resend_send", { active: true });
  const READY_SMTP = state(ACME, "smtp_send", { active: false });
  const PLATFORM = state(PLATFORM_TENANT_ID, "platform_resend_send");

  it("sends through a ready route that is not active, when it is named", async () => {
    const h = makeHarness({ states: [ACTIVE_RESEND, READY_SMTP, PLATFORM] });

    const result = await sendEmail({ ...MANUAL, routeConnectionKey: "smtp_send" }, h.deps);

    expect(result).toMatchObject({ ok: true, connectionKey: "smtp_send", transport: "smtp", usedPlatformFallback: false });
    expect(h.transports.smtp.send).toHaveBeenCalledTimes(1);
    expect(h.resendSend).not.toHaveBeenCalled();
    expect(h.log).toEqual(["reserve", "accept", "consume"]);
  });

  it("keeps the active route when no override is named", async () => {
    const h = makeHarness({ states: [ACTIVE_RESEND, READY_SMTP, PLATFORM] });

    expect(await sendEmail(MANUAL, h.deps)).toMatchObject({ ok: true, connectionKey: "resend_send" });
    expect(h.transports.smtp.send).not.toHaveBeenCalled();
  });

  it("refuses a named route that is not ready, with no fallback to the active route", async () => {
    const h = makeHarness({
      states: [ACTIVE_RESEND, state(ACME, "smtp_send", { health: "degraded" }), PLATFORM],
    });

    const result = await sendEmail({ ...MANUAL, routeConnectionKey: "smtp_send" }, h.deps);

    expect(result).toMatchObject({ ok: false, code: "EMAIL_ROUTE_NOT_READY", retryable: false });
    expect(h.transports.smtp.send).not.toHaveBeenCalled();
    expect(h.resendSend).not.toHaveBeenCalled();
    expect(h.log).toEqual(["reserve", "release:EMAIL_ROUTE_NOT_READY"]);
  });

  it("refuses a named route that belongs to another tenant", async () => {
    const h = makeHarness({ states: [ACTIVE_RESEND, READY_SMTP, PLATFORM] });
    h.deps.connections.listConnectionStates = vi.fn(async () => [ACTIVE_RESEND, state("globex", "smtp_send", { active: false })]);

    const result = await sendEmail({ ...MANUAL, routeConnectionKey: "smtp_send" }, h.deps);

    expect(result).toMatchObject({ ok: false, code: "EMAIL_ROUTE_OVERRIDE_REJECTED" });
    expect(h.transports.smtp.send).not.toHaveBeenCalled();
    expect(h.resendSend).not.toHaveBeenCalled();
    expect(h.log).toEqual(["reserve", "release:EMAIL_ROUTE_OVERRIDE_REJECTED"]);
  });

  it.each(["platform_resend_send", "platform_smtp_send", "managed_send", "env_resend", "imap_mailbox:box1"])(
    "refuses %s as a named route, even when the company has it ready",
    async (connectionKey) => {
      const h = makeHarness({
        states: [ACTIVE_RESEND, state(ACME, connectionKey, { active: false }), PLATFORM],
      });

      const result = await sendEmail({ ...MANUAL, routeConnectionKey: connectionKey }, h.deps);

      expect(result).toMatchObject({ ok: false, code: "EMAIL_ROUTE_OVERRIDE_REJECTED" });
      expect(h.resendSend).not.toHaveBeenCalled();
      expect(h.transports.smtp.send).not.toHaveBeenCalled();
    },
  );

  it("refuses a named route on any lane other than manual", async () => {
    const h = makeHarness({ states: [ACTIVE_RESEND, READY_SMTP, PLATFORM] });

    const result = await sendEmail({ ...MANUAL, lane: "automation", routeConnectionKey: "smtp_send" }, h.deps);

    expect(result).toMatchObject({ ok: false, code: "EMAIL_ROUTE_OVERRIDE_REJECTED" });
    expect(h.transports.smtp.send).not.toHaveBeenCalled();
  });

  it("does not fall back to the active route when the named route fails in transport", async () => {
    const h = makeHarness({ states: [ACTIVE_RESEND, READY_SMTP, PLATFORM] });
    vi.mocked(h.transports.smtp.send).mockRejectedValueOnce(new Error("connect ECONNREFUSED"));

    const result = await sendEmail({ ...MANUAL, routeConnectionKey: "smtp_send" }, h.deps);

    expect(result).toMatchObject({ ok: false });
    expect(h.transports.smtp.send).toHaveBeenCalledTimes(1);
    expect(h.resendSend).not.toHaveBeenCalled();
  });
});

describe("sendEmail: system mail retries a refused company route on the platform route", () => {
  const SYSTEM_INVITE: SendEmailInput = {
    tenantId: ACME,
    lane: "system",
    purpose: "invitation",
    to: "new@example.test",
    subject: "Invite",
    html: "<p>Join</p>",
  };
  const DOMAIN_UNVERIFIED = "The salesandcollect.com domain is not verified. Please, add and verify your domain on https://resend.com/domains";
  const PLATFORM = state(PLATFORM_TENANT_ID, "platform_resend_send");

  /** Company key is refused for an unverified From domain; the platform key sends. */
  function refuseCompanyKey() {
    return async (input: unknown) => {
      const credentials = (input as { credentials: { source: string } }).credentials;
      if (credentials.source === "company") {
        throw new EmailTransportHttpError({ httpStatus: 403, message: DOMAIN_UNVERIFIED });
      }
      return { providerMessageId: "pm_platform", rfcMessageId: "<platform@resend.test>" };
    };
  }

  it("delivers through the platform route and keeps the failed company attempt in the ledger", async () => {
    const h = makeHarness({ resendSend: refuseCompanyKey(), states: [state(ACME, "resend_send"), PLATFORM] });

    const result = await sendEmail(SYSTEM_INVITE, h.deps);

    expect(result).toMatchObject({
      ok: true,
      providerMessageId: "pm_platform",
      connectionKey: "platform_resend_send",
      usedPlatformFallback: true,
    });
    expect(h.resendSend).toHaveBeenCalledTimes(2);
    expect(h.resendSend.mock.calls[1]![0]).toMatchObject({
      replyTo: "help@acme.test",
      credentials: { source: "platform" },
    });
    expect((h.resendSend.mock.calls[1]![0] as { from: string }).from).toContain("hi@platform.test");
    expect(h.rows).toHaveLength(2);
    expect(h.rows[0]).toMatchObject({
      status: "failed",
      connectionKey: "resend_send",
      errorCode: "FROM_DOMAIN_UNVERIFIED",
      usedPlatformFallback: false,
    });
    expect(h.rows[1]).toMatchObject({ status: "sent", connectionKey: "platform_resend_send", usedPlatformFallback: true });
  });

  it("does not retry manual mail, which keeps the company route's failure", async () => {
    const h = makeHarness({ resendSend: refuseCompanyKey(), states: [state(ACME, "resend_send"), PLATFORM] });

    const result = await sendEmail({ ...MANUAL, lane: "manual", idempotencyKey: "" }, h.deps);

    expect(result).toMatchObject({ ok: false, code: "FROM_DOMAIN_UNVERIFIED" });
    expect(h.resendSend).toHaveBeenCalledTimes(1);
  });

  it("reports the company failure when no platform route can send", async () => {
    const h = makeHarness({ resendSend: refuseCompanyKey(), states: [state(ACME, "resend_send")] });

    const result = await sendEmail(SYSTEM_INVITE, h.deps);

    expect(result).toMatchObject({ ok: false, code: "FROM_DOMAIN_UNVERIFIED", retryable: false });
    expect(h.resendSend).toHaveBeenCalledTimes(1);
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0]).toMatchObject({ status: "failed", errorCode: "FROM_DOMAIN_UNVERIFIED" });
  });

  it("does not retry a transient company failure on the platform route", async () => {
    const h = makeHarness({
      resendSend: async () => {
        throw new EmailTransportHttpError({ httpStatus: 503, message: "unavailable" });
      },
      states: [state(ACME, "resend_send"), PLATFORM],
    });

    const result = await sendEmail(SYSTEM_INVITE, h.deps);

    expect(result).toMatchObject({ ok: false, code: "EMAIL_TRANSPORT_FAILED", retryable: true });
    expect(h.resendSend).toHaveBeenCalledTimes(1);
  });
});

describe("platform Resend fallback accounts", () => {
  const FALLBACKS = [
    { apiKeys: ["re_fallback_one_00000001"], fromEmail: "support@one.test", fromName: "One Desk" },
    { apiKeys: ["re_fallback_two_00000002"], fromEmail: "support@two.test" },
    { apiKeys: ["re_fallback_three_0000003"], fromEmail: "support@three.test" },
  ];
  const PLATFORM_RESEND = { apiKeys: ["re_platform_key_000000001"], fallbacks: FALLBACKS };
  // "other" has no route of its own, so it sends on Amekit-managed sending.
  const MANAGED: SendEmailInput = { ...MANUAL, tenantId: "other" };

  const quotaExhausted = () =>
    new EmailTransportHttpError({
      httpStatus: 429,
      message: "Daily quota exceeded",
      providerType: "daily_quota_exceeded",
    });
  const keyOf = (input: unknown) => (input as { credentials: { apiKeys: string[] } }).credentials.apiKeys[0];
  const fromOf = (input: unknown) => (input as { from: string }).from;

  /** Rejects with a quota 429 for every key except those listed. */
  function acceptOnly(...accepted: string[]) {
    return async (input: unknown) => {
      if (accepted.includes(keyOf(input)!)) return { providerMessageId: "pm_ok", rfcMessageId: "<ok@resend.test>" };
      throw quotaExhausted();
    };
  }

  it("moves to the first fallback account when the platform account is out of quota", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: acceptOnly("re_fallback_one_00000001") });

    const result = await sendEmail(MANAGED, h.deps);

    expect(result).toMatchObject({ ok: true, connectionKey: "managed_send", usedPlatformFallback: true, fromEmail: "support@one.test" });
    expect(h.resendSend).toHaveBeenCalledTimes(2);
    expect(keyOf(h.resendSend.mock.calls[0]![0])).toBe("re_platform_key_000000001");
    expect(fromOf(h.resendSend.mock.calls[0]![0])).toContain(PLATFORM_FROM);
    expect(fromOf(h.resendSend.mock.calls[1]![0])).toContain("support@one.test");
    expect(fromOf(h.resendSend.mock.calls[1]![0])).toContain("One Desk");
  });

  it("walks through every fallback account in order", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: acceptOnly("re_fallback_three_0000003") });

    const result = await sendEmail(MANAGED, h.deps);

    expect(result).toMatchObject({ ok: true, fromEmail: "support@three.test" });
    expect(h.resendSend.mock.calls.map(([input]) => keyOf(input))).toEqual([
      "re_platform_key_000000001",
      "re_fallback_one_00000001",
      "re_fallback_two_00000002",
      "re_fallback_three_0000003",
    ]);
    expect(h.rows.map((row) => row.status)).toEqual(["failed", "failed", "failed", "sent"]);
  });

  it("fails with the rate-limit code when every account is out of quota", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: acceptOnly() });

    const result = await sendEmail(MANAGED, h.deps);

    expect(result).toMatchObject({ ok: false, code: "EMAIL_PROVIDER_RATE_LIMITED" });
    expect(h.resendSend).toHaveBeenCalledTimes(4);
    expect(h.log.filter((entry) => entry.startsWith("release:"))).toEqual(["release:EMAIL_PROVIDER_RATE_LIMITED"]);
  });

  it("keeps the quota reservation across attempts and consumes it once", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: acceptOnly("re_fallback_two_00000002") });

    await sendEmail(MANAGED, h.deps);

    expect(h.log).toEqual(["reserve", "accept", "consume"]);
  });

  it("hands the idempotency key to the successful attempt's ledger row", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: acceptOnly("re_fallback_one_00000001") });

    const result = await sendEmail(MANAGED, h.deps);
    const replay = await sendEmail(MANAGED, h.deps);

    expect(h.rows.map((row) => row.idempotencyKey)).toEqual(["", MANAGED.idempotencyKey]);
    expect(replay).toMatchObject({ ok: true, messageId: result.messageId });
    expect(h.resendSend).toHaveBeenCalledTimes(2);
  });

  it("does not move to a fallback for failures that are not about the account", async () => {
    for (const httpStatus of [400, 503]) {
      const h = makeHarness({
        platformResend: PLATFORM_RESEND,
        resendSend: async () => {
          throw new EmailTransportHttpError({ httpStatus, message: "nope" });
        },
      });

      const result = await sendEmail(MANAGED, h.deps);

      expect(result.ok).toBe(false);
      expect(h.resendSend).toHaveBeenCalledTimes(1);
    }
  });

  it("never gives a company's own Resend route a fallback account", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: acceptOnly() });

    const result = await sendEmail({ ...MANUAL, idempotencyKey: "" }, h.deps);

    expect(result).toMatchObject({ ok: false, code: "EMAIL_PROVIDER_RATE_LIMITED" });
    expect(h.resendSend).toHaveBeenCalledTimes(1);
  });

  it("is unchanged when no fallback account is saved", async () => {
    const h = makeHarness({ resendSend: acceptOnly() });

    const result = await sendEmail(MANAGED, h.deps);

    expect(result).toMatchObject({ ok: false, code: "EMAIL_PROVIDER_RATE_LIMITED" });
    expect(h.resendSend).toHaveBeenCalledTimes(1);
  });
});

describe("remembering a platform Resend account that is out of quota", () => {
  const PRIMARY = "re_platform_key_000000001";
  const FB1 = "re_fallback_one_00000001";
  const FB2 = "re_fallback_two_00000002";
  const PLATFORM_RESEND = {
    apiKeys: [PRIMARY],
    fallbacks: [
      { apiKeys: [FB1], fromEmail: "support@one.test" },
      { apiKeys: [FB2], fromEmail: "support@two.test" },
    ],
  };
  const MANAGED: SendEmailInput = { ...MANUAL, tenantId: "other", idempotencyKey: "" };
  const keyOf = (input: unknown) => (input as { credentials: { apiKeys: string[] } }).credentials.apiKeys[0];
  const fromOf = (input: unknown) => (input as { from: string }).from;

  const outOfQuota = (...exhausted: string[]) => async (input: unknown) => {
    if (exhausted.includes(keyOf(input)!)) {
      throw new EmailTransportHttpError({ httpStatus: 429, message: "Daily quota exceeded", providerType: "daily_quota_exceeded" });
    }
    return { providerMessageId: "pm_ok", rfcMessageId: "<ok@resend.test>" };
  };

  function withMemory(h: ReturnType<typeof makeHarness>, marks: Record<string, string> = {}) {
    const store = {
      marks,
      load: vi.fn(async () => ({ ...store.marks })),
      mark: vi.fn(async (fingerprint: string, until: string) => {
        store.marks[fingerprint] = until;
      }),
      unmark: vi.fn(async (fingerprint: string) => {
        delete store.marks[fingerprint];
      }),
    };
    h.deps.resendExhaustion = store;
    return store;
  }

  it("asks the exhausted primary once, then starts later sends on the next account", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: outOfQuota(PRIMARY) });
    const memory = withMemory(h);

    await sendEmail(MANAGED, h.deps);
    expect(h.resendSend.mock.calls.map(([input]) => keyOf(input))).toEqual([PRIMARY, FB1]);
    expect(memory.mark).toHaveBeenCalledTimes(1);

    h.resendSend.mockClear();
    const second = await sendEmail(MANAGED, h.deps);

    expect(second).toMatchObject({ ok: true, fromEmail: "support@one.test" });
    expect(h.resendSend.mock.calls.map(([input]) => keyOf(input))).toEqual([FB1]);
    expect(fromOf(h.resendSend.mock.calls[0]![0])).toContain("support@one.test");
  });

  it("moves to the next account when Resend refuses the key, and skips the bad one afterwards", async () => {
    const h = makeHarness({
      platformResend: PLATFORM_RESEND,
      resendSend: async (input: unknown) => {
        if (keyOf(input) === PRIMARY) throw new EmailTransportHttpError({ httpStatus: 401, message: "API key is invalid" });
        return { providerMessageId: "pm_ok", rfcMessageId: "<ok@resend.test>" };
      },
    });
    const memory = withMemory(h);

    const first = await sendEmail(MANAGED, h.deps);
    expect(first).toMatchObject({ ok: true, fromEmail: "support@one.test" });
    expect(h.resendSend.mock.calls.map(([input]) => keyOf(input))).toEqual([PRIMARY, FB1]);
    expect(memory.mark).toHaveBeenCalledTimes(1);
    expect(Object.values(memory.marks)[0]).toMatch(/^fault\|/);

    h.resendSend.mockClear();
    await sendEmail(MANAGED, h.deps);
    expect(h.resendSend.mock.calls.map(([input]) => keyOf(input))).toEqual([FB1]);
  });

  it("moves to the next account when the sending domain is not verified there", async () => {
    const h = makeHarness({
      platformResend: PLATFORM_RESEND,
      resendSend: async (input: unknown) => {
        if (keyOf(input) === PRIMARY) {
          throw new EmailTransportHttpError({ httpStatus: 403, message: "The salesandcollect.com domain is not verified" });
        }
        return { providerMessageId: "pm_ok", rfcMessageId: "<ok@resend.test>" };
      },
    });

    const result = await sendEmail(MANAGED, h.deps);

    expect(result).toMatchObject({ ok: true, fromEmail: "support@one.test" });
  });

  it("asks a refused account again after the skip time", async () => {
    const h = makeHarness({
      platformResend: PLATFORM_RESEND,
      resendSend: async (input: unknown) => {
        if (keyOf(input) === PRIMARY) throw new EmailTransportHttpError({ httpStatus: 401, message: "API key is invalid" });
        return { providerMessageId: "pm_ok", rfcMessageId: "<ok@resend.test>" };
      },
    });
    withMemory(h);
    await sendEmail(MANAGED, h.deps);

    h.deps.now = () => new Date(Date.parse("2026-11-07T10:00:00.000Z") + 31 * 60_000).toISOString();
    h.resendSend.mockClear();
    await sendEmail(MANAGED, h.deps);

    expect(h.resendSend.mock.calls.map(([input]) => keyOf(input))[0]).toBe(PRIMARY);
  });

  it("skips every marked account and keeps the rest of the order", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: outOfQuota(PRIMARY, FB1) });
    withMemory(h);

    await sendEmail(MANAGED, h.deps);
    h.resendSend.mockClear();
    await sendEmail(MANAGED, h.deps);

    expect(h.resendSend.mock.calls.map(([input]) => keyOf(input))).toEqual([FB2]);
  });

  it("tries the primary again once the quota day has rolled over", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: outOfQuota(PRIMARY) });
    withMemory(h);
    await sendEmail(MANAGED, h.deps);

    h.deps.now = () => "2026-11-08T00:00:01.000Z";
    h.resendSend.mockClear();
    h.resendSend.mockImplementation(async () => ({ providerMessageId: "pm_ok", rfcMessageId: "<ok@resend.test>" }));
    await sendEmail(MANAGED, h.deps);

    expect(h.resendSend.mock.calls.map(([input]) => keyOf(input))).toEqual([PRIMARY]);
  });

  it("ignores the marks when every account is marked, so mail is never blocked by a stale mark", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND });
    const until = "2026-11-08T00:00:00.000Z";
    const { fingerprintResendKey } = await import("../transports/resend");
    withMemory(h, {
      [fingerprintResendKey(PRIMARY)]: until,
      [fingerprintResendKey(FB1)]: until,
      [fingerprintResendKey(FB2)]: until,
    });

    await sendEmail(MANAGED, h.deps);

    expect(h.resendSend.mock.calls.map(([input]) => keyOf(input))).toEqual([PRIMARY]);
  });

  it("does not mark an account for a plain rate limit, only for an exhausted quota", async () => {
    const h = makeHarness({
      platformResend: PLATFORM_RESEND,
      resendSend: async (input: unknown) => {
        if (keyOf(input) === PRIMARY) throw new EmailTransportHttpError({ httpStatus: 429, message: "slow down" });
        return { providerMessageId: "pm_ok", rfcMessageId: "<ok@resend.test>" };
      },
    });
    const memory = withMemory(h);

    await sendEmail(MANAGED, h.deps);

    expect(memory.mark).not.toHaveBeenCalled();
  });

  it("still sends when the memory cannot be read or written", async () => {
    const h = makeHarness({ platformResend: PLATFORM_RESEND, resendSend: outOfQuota(PRIMARY) });
    h.deps.resendExhaustion = {
      load: vi.fn(async () => {
        throw new Error("db down");
      }),
      mark: vi.fn(async () => {
        throw new Error("db down");
      }),
      unmark: vi.fn(async () => {
        throw new Error("db down");
      }),
    };

    const result = await sendEmail(MANAGED, h.deps);

    expect(result).toMatchObject({ ok: true, fromEmail: "support@one.test" });
  });

  it("does not touch the memory when no fallback account is saved", async () => {
    const h = makeHarness({ resendSend: outOfQuota(PRIMARY) });
    const memory = withMemory(h);

    await sendEmail(MANAGED, h.deps);

    expect(memory.load).not.toHaveBeenCalled();
    expect(memory.mark).not.toHaveBeenCalled();
  });
});

describe("quotaResetAt", () => {
  const quota = { httpStatus: 429, providerType: "daily_quota_exceeded" };

  it("returns the next 00:00 UTC for a quota error", () => {
    expect(quotaResetAt(quota, "2026-11-07T23:59:59.000Z")).toBe("2026-11-08T00:00:00.000Z");
    expect(quotaResetAt({ ...quota, providerType: "monthly_quota_exceeded" }, "2026-12-31T10:00:00.000Z")).toBe("2027-01-01T00:00:00.000Z");
  });

  it("returns null for anything that is not a quota error", () => {
    expect(quotaResetAt({ httpStatus: 429 }, "2026-11-07T10:00:00.000Z")).toBeNull();
    expect(quotaResetAt({ httpStatus: 503, providerType: "daily_quota_exceeded" }, "2026-11-07T10:00:00.000Z")).toBeNull();
    expect(quotaResetAt(null, "2026-11-07T10:00:00.000Z")).toBeNull();
  });
});
