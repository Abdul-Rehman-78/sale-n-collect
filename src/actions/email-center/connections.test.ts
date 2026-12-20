import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectionStateRow, CompanyEmailSettingsRow } from "@/lib/email-center/contracts";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  permissions: vi.fn(),
  tenant: vi.fn(),
  settings: new Map<string, { managementMode: "admin_managed" | "superadmin_managed" }>(),
  states: [] as ConnectionStateRow[],
  saveConnectionDraft: vi.fn(),
  sendTestEmail: vi.fn(),
  activateRoute: vi.fn(),
  startVerification: vi.fn(),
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
          if (!found) return null;
          return { tenantId, ...found } as unknown as CompanyEmailSettingsRow;
        },
        upsertCompanySettings: async () => undefined,
      },
      connections: {
        getConnectionState: async (tenantId: string, key: string) =>
          mocks.states.find((row) => row.tenantId === tenantId && row.connectionKey === key) ?? null,
        listConnectionStates: async (tenantId: string) => mocks.states.filter((row) => row.tenantId === tenantId),
      },
    }),
  };
});

vi.mock("@/lib/email-center/connections/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email-center/connections/service")>();
  return {
    ...actual,
    saveConnectionDraft: mocks.saveConnectionDraft,
    sendTestEmail: mocks.sendTestEmail,
    activateRoute: mocks.activateRoute,
  };
});

vi.mock("@/lib/email-center/diagnostics/run", () => ({
  startVerification: mocks.startVerification,
}));

import {
  activateRouteAction,
  saveConnectionDraftAction,
  sendTestEmailAction,
  verifyConnectionAction,
} from "./connections";

const ADMIN = { id: "u-admin", email: "admin@acme.com", name: "Admin", role: "admin", tenantId: "acme-tenant" };
const SUPERADMIN = { id: "u-root", email: "root@salesandcollect.com", name: "Root", role: "superadmin", tenantId: "platform" };

function permissionsWith(keys: string[], isSuperadminBypass = false) {
  return { keys: new Set(keys), isSuperadminBypass };
}

function asUser(user: typeof ADMIN, keys: string[], tenant: string | null) {
  mocks.session.mockResolvedValue(user);
  mocks.permissions.mockResolvedValue({ user, permissions: permissionsWith(keys) });
  mocks.tenant.mockResolvedValue(tenant);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.settings.clear();
  mocks.states = [];
  mocks.saveConnectionDraft.mockResolvedValue({ status: "saved", connection: { connectionKey: "resend_send" } });
  mocks.sendTestEmail.mockResolvedValue({ status: "sent", messageId: "m1", providerMessageId: "p1", connectionKey: "resend_send" });
  mocks.activateRoute.mockResolvedValue({ status: "activated", connection: { connectionKey: "resend_send" } });
  mocks.startVerification.mockResolvedValue({ status: "verified", connection: { connectionKey: "resend_send" } });
});

describe("authorization guards", () => {
  it("denies an unauthenticated caller without touching the connection service", async () => {
    mocks.session.mockResolvedValue(ADMIN);
    mocks.permissions.mockRejectedValue(new Error("Unauthorized"));

    const result = await saveConnectionDraftAction({ connectionKey: "resend_send", resendApiKeys: { action: "keep" } });

    expect(result).toMatchObject({ ok: false, status: "denied", code: "UNAUTHENTICATED" });
    expect(mocks.saveConnectionDraft).not.toHaveBeenCalled();
  });

  it("denies staff who lack settings.email.settings", async () => {
    asUser(ADMIN, ["settings.email.send"], "acme-tenant");

    const result = await saveConnectionDraftAction({ connectionKey: "resend_send", resendApiKeys: { action: "keep" } });

    expect(result).toMatchObject({ ok: false, status: "denied", code: "NOT_PERMITTED" });
    expect(mocks.saveConnectionDraft).not.toHaveBeenCalled();
  });

  it("lets a permitted admin save into their own company and reports success", async () => {
    asUser(ADMIN, ["settings.email.settings"], "acme-tenant");

    const result = await saveConnectionDraftAction({
      connectionKey: "resend_send",
      resendApiKeys: { action: "replace", value: ["re_k"] },
    });

    expect(result).toMatchObject({ ok: true, status: "saved" });
    expect(mocks.saveConnectionDraft).toHaveBeenCalledWith(
      "acme-tenant",
      "resend_send",
      expect.objectContaining({ resendApiKeys: { action: "replace", value: ["re_k"] } }),
      { userId: "u-admin", email: "admin@acme.com" },
    );
  });

  it("refuses a company user who names another company", async () => {
    asUser(ADMIN, ["settings.email.settings"], "acme-tenant");

    const result = await verifyConnectionAction({ tenantId: "other-tenant", connectionKey: "resend_send" });

    expect(result).toMatchObject({ ok: false, status: "denied", code: "NOT_PERMITTED" });
    expect(mocks.startVerification).not.toHaveBeenCalled();
  });

  it("refuses org-admin writes in a superadmin-managed company but still allows a test send", async () => {
    asUser(ADMIN, ["settings.email.settings", "settings.email.send"], "acme-tenant");
    mocks.settings.set("acme-tenant", { managementMode: "superadmin_managed" });

    const verify = await verifyConnectionAction({ connectionKey: "resend_send" });
    expect(verify).toMatchObject({ ok: false, status: "denied", code: "MANAGED_BY_PLATFORM" });
    expect(verify.message).toMatch(/superadmin/);
    expect(mocks.startVerification).not.toHaveBeenCalled();

    const send = await sendTestEmailAction({ connectionKey: "resend_send", to: "owner@acme.com" });
    expect(send).toMatchObject({ ok: true, status: "sent" });
  });

  it("lets a superadmin name a company explicitly and bypasses company permission keys", async () => {
    mocks.session.mockResolvedValue(SUPERADMIN);
    mocks.permissions.mockResolvedValue({ user: SUPERADMIN, permissions: permissionsWith([], false) });
    mocks.tenant.mockResolvedValue(null);
    mocks.settings.set("beta-tenant", { managementMode: "superadmin_managed" });

    const result = await activateRouteAction({ tenantId: "beta-tenant", connectionKey: "resend_send" });

    expect(result).toMatchObject({ ok: true, status: "activated" });
    expect(mocks.activateRoute).toHaveBeenCalledWith(
      "beta-tenant",
      "resend_send",
      { userId: "u-root", email: "root@salesandcollect.com" },
      { replaceActive: false },
    );
  });

  it("denies a superadmin who names no company", async () => {
    mocks.session.mockResolvedValue(SUPERADMIN);
    mocks.permissions.mockResolvedValue({ user: SUPERADMIN, permissions: permissionsWith([], false) });
    mocks.tenant.mockResolvedValue(null);

    const result = await activateRouteAction({ connectionKey: "resend_send" });

    expect(result).toMatchObject({ ok: false, status: "denied", code: "NO_COMPANY" });
  });
});

describe("result shape", () => {
  it("reports a failed verification as not ok with the plain message", async () => {
    asUser(ADMIN, ["settings.email.settings"], "acme-tenant");
    mocks.startVerification.mockResolvedValue({
      status: "failed",
      connection: { connectionKey: "resend_send" },
      failedStage: "auth",
      failureCode: "AUTH_REJECTED",
      message: "Sign-in was rejected. Check the email connection and try again.",
    });

    const result = await verifyConnectionAction({ connectionKey: "resend_send" });

    expect(result).toMatchObject({ ok: false, status: "failed", failureCode: "AUTH_REJECTED" });
    expect(result.message).toMatch(/rejected/);
  });

  it("sends a test through the active route when no connection key is given", async () => {
    asUser(ADMIN, ["settings.email.send"], "acme-tenant");
    mocks.states = [
      {
        tenantId: "acme-tenant",
        connectionKey: "smtp_send",
        capabilities: ["send"],
        active: true,
        health: "ready",
      } as unknown as ConnectionStateRow,
    ];

    const result = await sendTestEmailAction({ to: "owner@acme.com" });

    expect(result).toMatchObject({ ok: true, status: "sent" });
    expect(mocks.sendTestEmail).toHaveBeenCalledWith("acme-tenant", "smtp_send", "owner@acme.com", expect.anything());
  });

  it("reports no active route as a failed test without sending", async () => {
    asUser(ADMIN, ["settings.email.send"], "acme-tenant");

    const result = await sendTestEmailAction({ to: "owner@acme.com" });

    expect(result).toMatchObject({ ok: false, status: "route_mismatch", activeKey: null });
    expect(mocks.sendTestEmail).not.toHaveBeenCalled();
  });

  it("passes replaceActive through only when the caller sets it", async () => {
    asUser(ADMIN, ["settings.email.settings"], "acme-tenant");
    await activateRouteAction({ connectionKey: "resend_send", replaceActive: true });
    expect(mocks.activateRoute).toHaveBeenCalledWith(
      "acme-tenant",
      "resend_send",
      { userId: "u-admin", email: "admin@acme.com" },
      { replaceActive: true },
    );
  });
});
