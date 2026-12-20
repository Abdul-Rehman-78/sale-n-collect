import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyEmailSettingsRow, ConnectionStateRow } from "@/lib/email-center/contracts";
import { EMAIL_FAILURE_MESSAGES } from "@/lib/email-center/copy";

const mocks = vi.hoisted(() => ({
  smtpCredentials: new Map<string, { credentials: Record<string, unknown> }>(),
  session: vi.fn(),
  permissions: vi.fn(),
  tenant: vi.fn(),
  states: [] as ConnectionStateRow[],
  settings: new Map<string, Record<string, unknown>>(),
  sendCompanyEmail: vi.fn(),
  sendPlatformTestEmail: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requireSession: mocks.session,
}));

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: mocks.permissions,
}));

vi.mock("@/lib/tenant-scope", () => ({
  currentTenantId: mocks.tenant,
}));

vi.mock("@/lib/email-center/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email-center/store")>();
  return {
    ...actual,
    createEmailCenterStores: () => ({
      settings: {
        getCompanySettings: async (tenantId: string) => {
          const found = mocks.settings.get(tenantId);
          return found ? ({ tenantId, ...found } as unknown as CompanyEmailSettingsRow) : null;
        },
      },
      connections: {
        listConnectionStates: async (tenantId: string) => mocks.states.filter((row) => row.tenantId === tenantId),
      },
      providers: {
        getCompanyProviderCredentials: async (tenantId: string, provider: string) =>
          mocks.smtpCredentials.get(`${tenantId}:${provider}`) ?? null,
      },
    }),
  };
});

vi.mock("@/lib/email-center/store/smtp-mailbox-store", () => ({
  listSmtpMailboxCredentials: async () => ({}),
}));

vi.mock("@/lib/email-center/send", () => ({
  sendCompanyEmail: mocks.sendCompanyEmail,
  createSendDeps: () => ({ platformFromEmail: "hi@platform.test" }),
}));

vi.mock("@/lib/email-center/connections/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email-center/connections/service")>();
  return {
    ...actual,
    sendTestEmail: mocks.sendPlatformTestEmail,
  };
});

import { listReadySendRoutes, sendTestEmailVia } from "./send-test";

const ADMIN = { id: "u-admin", email: "admin@acme.test", name: "Admin", role: "admin", tenantId: "acme" };
const SUPERADMIN = { id: "u-root", email: "root@salesandcollect.com", name: "Root", role: "superadmin", tenantId: "platform" };

function route(connectionKey: string, overrides: Partial<ConnectionStateRow> = {}): ConnectionStateRow {
  return {
    tenantId: "acme",
    connectionKey,
    health: "ready",
    active: false,
    capabilities: /_send$/.test(connectionKey) || connectionKey === "gmail_send" ? ["send"] : [],
    outboundIdentityEmail: "",
    outboundIdentityName: "",
    replyToEmail: "",
    ...overrides,
  } as unknown as ConnectionStateRow;
}

function asUser(user: typeof ADMIN, keys: string[], tenant: string | null) {
  mocks.session.mockResolvedValue(user);
  mocks.permissions.mockResolvedValue({
    user,
    permissions: { keys: new Set(keys), isSuperadminBypass: false },
  });
  mocks.tenant.mockResolvedValue(tenant);
}

const SEND_KEY = "settings.email.send";

const GATEWAY_OK = {
  ok: true,
  messageId: "m1",
  providerMessageId: "p1",
  rfcMessageId: "r1",
  transport: "resend",
  connectionKey: "resend_send",
  usedPlatformFallback: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.states = [];
  mocks.settings.clear();
  mocks.settings.set("acme", { senderEmail: "ops@acme.test", senderName: "", replyTo: "", managementMode: "admin_managed" });
  mocks.sendCompanyEmail.mockResolvedValue(GATEWAY_OK);
  mocks.sendPlatformTestEmail.mockResolvedValue({ status: "sent", messageId: "m1", providerMessageId: "p1", connectionKey: "platform_resend_send" });
});

describe("listReadySendRoutes", () => {
  it("lists only ready send routes, active first, with the From each one would use", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [
      route("smtp_send"),
      route("resend_send", { active: true, outboundIdentityEmail: "ops@acme.test" }),
      route("gmail_send", { health: "needs_verification" }),
      route("gmail_mailbox"),
      route("imap_mailbox:box1"),
    ];

    const result = await listReadySendRoutes();

    expect(result).toEqual({
      ok: true,
      routes: [
        { connectionKey: "resend_send", health: "ready", active: true, from: "ops@acme.test" },
        { connectionKey: "smtp_send", health: "ready", active: false, from: "ops@acme.test" },
      ],
    });
  });

  it("uses the connected Gmail account as the From for gmail_send", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [route("gmail_send", { active: true, outboundIdentityEmail: "mail@acme.test" })];

    const result = await listReadySendRoutes();

    expect(result).toMatchObject({ ok: true, routes: [{ connectionKey: "gmail_send", from: "mail@acme.test" }] });
  });

  it("falls back to the platform From when the saved sender is a public mail domain", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.settings.set("acme", { senderEmail: "someone@gmail.com", senderName: "", replyTo: "", managementMode: "admin_managed" });
    mocks.states = [route("resend_send", { active: true })];

    const result = await listReadySendRoutes();

    expect(result).toMatchObject({ ok: true, routes: [{ from: "hi@platform.test" }] });
  });

  it("denies a company user without send permission", async () => {
    asUser(ADMIN, [], "acme");
    mocks.states = [route("resend_send", { active: true })];

    expect(await listReadySendRoutes()).toEqual({ ok: false, reason: "denied" });
  });

  it("refuses a company user who names another company", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");

    expect(await listReadySendRoutes({ tenantId: "other-co" })).toEqual({ ok: false, reason: "denied" });
  });

  it("lets superadmin name the company it is testing", async () => {
    asUser(SUPERADMIN, [], "platform");
    mocks.states = [route("resend_send", { tenantId: "acme-2", active: true, outboundIdentityEmail: "ops@acme-2.test" })];
    mocks.settings.set("acme-2", { senderEmail: "ops@acme-2.test", senderName: "", replyTo: "", managementMode: "admin_managed" });

    const result = await listReadySendRoutes({ tenantId: "acme-2" });

    expect(result).toMatchObject({ ok: true, routes: [{ connectionKey: "resend_send", from: "ops@acme-2.test" }] });
  });
});

describe("sendTestEmailVia", () => {
  it("refuses a route that is not ready and does not send", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [route("resend_send", { active: true, health: "needs_verification" })];

    expect(await sendTestEmailVia({ connectionKey: "resend_send", to: "bob@example.test" })).toEqual({
      ok: false,
      reason: "route_not_ready",
    });
    expect(mocks.sendCompanyEmail).not.toHaveBeenCalled();
  });

  it.each(["gmail_mailbox", "imap_mailbox:box1", "resend_receiving", "not_a_route"])(
    "refuses %s because it is not a send route",
    async (connectionKey) => {
      asUser(ADMIN, [SEND_KEY], "acme");
      mocks.states = [route("resend_send", { active: true }), route(connectionKey)];

      expect(await sendTestEmailVia({ connectionKey, to: "bob@example.test" })).toEqual({
        ok: false,
        reason: "route_not_send",
      });
      expect(mocks.sendCompanyEmail).not.toHaveBeenCalled();
    },
  );

  it("sends through a ready route that is not the active route, naming it to the gateway", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [route("resend_send", { active: true }), route("smtp_send")];
    mocks.sendCompanyEmail.mockResolvedValue({ ...GATEWAY_OK, connectionKey: "smtp_send" });

    const result = await sendTestEmailVia({ connectionKey: "smtp_send", to: "bob@example.test" });

    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({ lane: "manual", routeConnectionKey: "smtp_send" }),
    );
    expect(result).toEqual({ ok: true, connectionKey: "smtp_send", from: "ops@acme.test", to: "bob@example.test" });
  });

  it("returns the gateway's refusal of a named route as send_failed, with its copy", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [route("resend_send", { active: true }), route("smtp_send")];
    mocks.sendCompanyEmail.mockResolvedValue({
      ok: false,
      messageId: null,
      code: "EMAIL_ROUTE_OVERRIDE_REJECTED",
      message: EMAIL_FAILURE_MESSAGES.EMAIL_ROUTE_OVERRIDE_REJECTED,
      retryable: false,
    });

    expect(await sendTestEmailVia({ connectionKey: "smtp_send", to: "bob@example.test" })).toEqual({
      ok: false,
      reason: "send_failed",
      message: EMAIL_FAILURE_MESSAGES.EMAIL_ROUTE_OVERRIDE_REJECTED,
    });
  });

  it("rejects an invalid recipient before it reads routes", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [route("resend_send", { active: true })];

    expect(await sendTestEmailVia({ connectionKey: "resend_send", to: "not-an-email" })).toEqual({
      ok: false,
      reason: "invalid_email",
    });
    expect(mocks.sendCompanyEmail).not.toHaveBeenCalled();
  });

  it("sends through the manual lane on the chosen active route and names the From", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [route("resend_send", { active: true, outboundIdentityEmail: "ops@acme.test" })];

    const result = await sendTestEmailVia({ connectionKey: "resend_send", to: "bob@example.test" });

    expect(mocks.sendCompanyEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: "acme",
        lane: "manual",
        purpose: "send_test",
        to: "bob@example.test",
        sentByUserId: "u-admin",
      }),
    );
    expect(result).toEqual({ ok: true, connectionKey: "resend_send", from: "ops@acme.test", to: "bob@example.test" });
  });

  it("returns the mapped failure copy, not the raw provider error", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [route("resend_send", { active: true })];
    mocks.sendCompanyEmail.mockResolvedValue({
      ok: false,
      messageId: null,
      code: "EMAIL_TRANSPORT_FAILED",
      message: "raw provider text with secret-token",
      retryable: true,
    });

    const result = await sendTestEmailVia({ connectionKey: "resend_send", to: "bob@example.test" });

    expect(result).toEqual({
      ok: false,
      reason: "send_failed",
      message: EMAIL_FAILURE_MESSAGES.EMAIL_TRANSPORT_FAILED,
    });
    expect(JSON.stringify(result)).not.toContain("secret-token");
  });

  it("does not report success when the gateway reports a different route", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [route("resend_send", { active: true })];
    mocks.sendCompanyEmail.mockResolvedValue({ ...GATEWAY_OK, connectionKey: "smtp_send" });

    const result = await sendTestEmailVia({ connectionKey: "resend_send", to: "bob@example.test" });

    expect(result).toMatchObject({ ok: false, reason: "send_failed" });
  });

  it("refuses a company user who names another company", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.states = [route("resend_send", { active: true })];

    expect(await sendTestEmailVia({ tenantId: "other-co", connectionKey: "resend_send", to: "bob@example.test" })).toEqual({
      ok: false,
      reason: "denied",
    });
    expect(mocks.sendCompanyEmail).not.toHaveBeenCalled();
  });

  it("platform: keeps the existing system path for the active platform route", async () => {
    asUser(SUPERADMIN, [], "platform");
    mocks.states = [route("platform_resend_send", { tenantId: "platform", active: true })];

    const result = await sendTestEmailVia({ tenantId: "platform", connectionKey: "platform_resend_send", to: "bob@example.test" });

    expect(mocks.sendPlatformTestEmail).toHaveBeenCalledWith(
      "platform",
      "platform_resend_send",
      "bob@example.test",
      { userId: "u-root", email: "root@salesandcollect.com" },
    );
    expect(mocks.sendCompanyEmail).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, connectionKey: "platform_resend_send", from: "hi@platform.test", to: "bob@example.test" });
  });

  it("platform: a failed system send is reported as send_failed with the service message", async () => {
    asUser(SUPERADMIN, [], "platform");
    mocks.states = [route("platform_resend_send", { tenantId: "platform", active: true })];
    mocks.sendPlatformTestEmail.mockResolvedValue({ status: "failed", code: "CONNECTION_NOT_READY", message: "Not ready." });

    expect(await sendTestEmailVia({ tenantId: "platform", connectionKey: "platform_resend_send", to: "bob@example.test" })).toEqual({
      ok: false,
      reason: "send_failed",
      message: "Not ready.",
    });
  });

  it("platform: a company user cannot target the platform", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");

    expect(await sendTestEmailVia({ tenantId: "platform", connectionKey: "platform_resend_send", to: "bob@example.test" })).toEqual({
      ok: false,
      reason: "denied",
    });
    expect(mocks.sendPlatformTestEmail).not.toHaveBeenCalled();
  });

  it("names the saved SMTP mailbox provider for an SMTP route", async () => {
    asUser(ADMIN, [SEND_KEY], "acme");
    mocks.smtpCredentials.set("acme:smtp", { credentials: { host: "smtp.hostinger.com", port: 465, username: "info@salesandcollect.com" } });
    mocks.states = [route("smtp_send", { active: true, outboundIdentityEmail: "info@salesandcollect.com" })];

    const result = await listReadySendRoutes();

    expect(result).toMatchObject({ ok: true, routes: [{ connectionKey: "smtp_send", smtpHost: "smtp.hostinger.com", from: "info@salesandcollect.com" }] });
    mocks.smtpCredentials.clear();
  });
});
