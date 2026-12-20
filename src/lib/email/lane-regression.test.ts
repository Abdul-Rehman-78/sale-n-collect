/**
 * End-to-end lane regression for the moved ERP flows. The real gateway runs behind
 * sendCompanyEmail with in-memory stores, quota and transport fakes. These checks cover
 * what callers cannot see on their own: quota is never reserved for system mail, manual
 * and automation mail never fall back to the platform route, and document mail carries
 * the company Reply-To rather than the From address.
 */
import { describe, expect, it, vi } from "vitest";
import type {
  CompanyEmailSettingsRow,
  ConnectionStateRow,
  EmailMessageRow,
  QuotaStore,
  SendEmailInput,
} from "@/lib/email-center/contracts";
import type { SendGatewayDeps } from "@/lib/email-center/engine/gateway";

const harness = vi.hoisted(() => ({
  deps: null as SendGatewayDeps | null,
}));

vi.mock("@/lib/email-center/send", async () => {
  const gateway = await vi.importActual<typeof import("@/lib/email-center/engine/gateway")>(
    "@/lib/email-center/engine/gateway",
  );
  return {
    sendCompanyEmail: (input: SendEmailInput) => gateway.sendEmail(input, harness.deps as SendGatewayDeps),
  };
});

import { sendSystemMail } from "./company-mail";
import { sendCompanyEmail } from "@/lib/email-center/send";

const ACME = "acme";
const PLATFORM = "platform";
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

function route(tenantId: string, connectionKey: string, overrides: Partial<ConnectionStateRow> = {}): ConnectionStateRow {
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

type Setup = {
  companyStates?: ConnectionStateRow[];
  companySettings?: CompanyEmailSettingsRow | null;
};

function installDeps(setup: Setup = {}) {
  const companyStates = setup.companyStates ?? [route(ACME, "resend_send")];
  const states = [...companyStates, route(PLATFORM, "platform_resend_send")];
  const rows: EmailMessageRow[] = [];
  const resendSend = vi.fn<(input: unknown) => Promise<{ providerMessageId: string; rfcMessageId: string }>>(
    async () => ({ providerMessageId: "pm_1", rfcMessageId: "<rfc@resend.test>" }),
  );
  const quota = {
    reserve: vi.fn(async () => ({ decision: "allow" as const, reservationId: "res_1" })),
    accept: vi.fn(async () => {}),
    consume: vi.fn(async () => {}),
    release: vi.fn(async () => {}),
  };
  const settingsRow = setup.companySettings === undefined ? SETTINGS : setup.companySettings;

  harness.deps = {
    settings: {
      getCompanySettings: vi.fn(async (tenantId: string) => (tenantId === ACME ? settingsRow : null)),
      upsertCompanySettings: vi.fn(async () => {}),
    },
    providers: {
      getCompanyProviderCredentials: vi.fn(async (_tenant: string, provider: string) =>
        provider === "resend"
          ? { usePlatformDefaults: false, enabled: true, credentials: { apiKeys: ["re_company_key_0000000001"] } }
          : null,
      ),
      getPlatformProviderCredentials: vi.fn(async (provider: string) =>
        provider === "resend"
          ? { enabled: true, credentials: { apiKeys: ["re_platform_key_000000001"] } }
          : null,
      ),
    },
    connections: {
      getConnectionState: vi.fn(async () => null),
      listConnectionStates: vi.fn(async (tenantId: string) => states.filter((row) => row.tenantId === tenantId)),
      upsertConnectionState: vi.fn(async () => {}),
      activateSendRoute: vi.fn(async () => {}),
    },
    messages: {
      findByIdempotencyKey: vi.fn(async (tenantId: string, key: string) =>
        rows.find((row) => row.tenantId === tenantId && row.idempotencyKey === key) ?? null,
      ),
      insertMessage: vi.fn(async (row: EmailMessageRow) => {
        rows.push(row);
      }),
      updateMessageStatus: vi.fn(async (_tenant: string, id: string, patch: Partial<EmailMessageRow>) => {
        const row = rows.find((candidate) => candidate.id === id);
        if (row) Object.assign(row, patch);
      }),
      listForDomain: vi.fn(async () => []),
    },
    suppression: {
      isSuppressed: vi.fn(async () => false),
      add: vi.fn(async () => {}),
    },
    quota: quota as unknown as QuotaStore,
    transports: {
      resend: { transport: "resend", send: resendSend as unknown as SendGatewayDeps["transports"]["resend"]["send"] },
      smtp: { transport: "smtp", send: vi.fn(async () => ({ providerMessageId: "s", rfcMessageId: "<s>" })) },
      gmail: { transport: "gmail", send: vi.fn(async () => ({ providerMessageId: "g", rfcMessageId: "<g>" })) },
    },
    platformFromEmail: PLATFORM_FROM,
    supportEmail: SUPPORT,
    now: () => "2026-11-07T10:00:00.000Z",
    newId: (() => {
      let seq = 0;
      return () => `msg-${++seq}`;
    })(),
    env: {},
    resolveCompanyName: vi.fn(async () => "Acme Traders"),
    platformDisplayName: "Amekit Sales and Collect",
  };

  return { quota, resendSend };
}

const MAIL = { subject: "Invoice SI-001", html: "<p>Hi</p>", text: "Hi", to: "buyer@example.com" };

describe("lane regression: system mail", () => {
  it("OTP mail never reserves quota and goes out on the platform route", async () => {
    const { quota, resendSend } = installDeps();

    const result = await sendSystemMail({ purpose: "signup_otp", ...MAIL });

    expect(result).toEqual({ sent: true });
    expect(quota.reserve).not.toHaveBeenCalled();
    expect(resendSend).toHaveBeenCalledTimes(1);
  });

  it("company system mail falls back to the platform route when the company has no ready route", async () => {
    const { quota, resendSend } = installDeps({ companyStates: [] });

    const result = await sendCompanyEmail({ tenantId: ACME, lane: "system", purpose: "invitation", ...MAIL });

    expect(result).toMatchObject({ ok: true, usedPlatformFallback: true });
    expect(quota.reserve).not.toHaveBeenCalled();
    expect(resendSend).toHaveBeenCalledTimes(1);
  });
});

describe("lane regression: manual and automation never fall back", () => {
  it.each(["manual", "automation"] as const)(
    "%s mail fails closed when the company route is not ready, and never uses the platform route",
    async (lane) => {
      const { quota, resendSend } = installDeps({
        companyStates: [route(ACME, "resend_send", { health: "needs_verification" })],
      });

      const result = await sendCompanyEmail({ tenantId: ACME, lane, purpose: "document", ...MAIL });

      expect(result).toMatchObject({ ok: false, code: "EMAIL_ROUTE_NOT_READY" });
      expect(resendSend).not.toHaveBeenCalled();
      expect(quota.reserve).toHaveBeenCalledTimes(1);
      expect(quota.release).toHaveBeenCalledTimes(1);
    },
  );

  it("manual mail with no company settings row also never falls back", async () => {
    const { resendSend } = installDeps({ companySettings: null });

    const result = await sendCompanyEmail({ tenantId: ACME, lane: "manual", purpose: "test", ...MAIL });

    expect(result).toMatchObject({ ok: false, code: "EMAIL_ROUTE_NOT_READY" });
    expect(resendSend).not.toHaveBeenCalled();
  });

  it("manual mail on a ready company route is quota-governed and consumed", async () => {
    const { quota, resendSend } = installDeps();

    const result = await sendCompanyEmail({ tenantId: ACME, lane: "manual", purpose: "document", ...MAIL });

    expect(result).toMatchObject({ ok: true, usedPlatformFallback: false, connectionKey: "resend_send" });
    expect(quota.reserve).toHaveBeenCalledTimes(1);
    expect(quota.consume).toHaveBeenCalledTimes(1);
    expect(resendSend).toHaveBeenCalledTimes(1);
  });
});

describe("lane regression: document Reply-To", () => {
  it("sets Reply-To to the company reply-to and never to the From address", async () => {
    const { resendSend } = installDeps();

    await sendCompanyEmail({ tenantId: ACME, lane: "manual", purpose: "document", ...MAIL });

    const payload = resendSend.mock.calls[0][0] as { from: string; replyTo: string };
    expect(payload.replyTo).toBe("help@acme.test");
    expect(payload.from).toContain("sales@acme.test");
    expect(payload.replyTo).not.toBe(payload.from);
  });
});
