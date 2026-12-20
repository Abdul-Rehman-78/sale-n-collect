import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  permissions: vi.fn(),
  tenant: vi.fn(),
  settings: null as null | { managementMode: "admin_managed" | "superadmin_managed" },
  cancelPendingRoute: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: mocks.permissions,
}));

vi.mock("@/lib/tenant-scope", () => ({
  currentTenantId: mocks.tenant,
}));

vi.mock("@/lib/i18n/server", () => ({
  getServerT: async () => (key: string) => key,
}));

vi.mock("@/lib/email-center/store", () => ({
  createEmailCenterStores: () => ({
    settings: {
      getCompanySettings: async () => mocks.settings,
    },
  }),
  cancelPendingRoute: mocks.cancelPendingRoute,
}));

import { cancelInboundRouteRequestAction } from "./receiving-request";

const ADMIN = { id: "u-admin", email: "admin@acme.com", name: "Admin", role: "admin", tenantId: "acme-tenant" };
const SUPERADMIN = { id: "u-root", email: "root@salesandcollect.com", name: "Root", role: "superadmin", tenantId: "platform" };

function asUser(user: typeof ADMIN, keys: string[]) {
  mocks.permissions.mockResolvedValue({
    user,
    permissions: { keys: new Set(keys), isSuperadminBypass: false },
  });
  mocks.tenant.mockResolvedValue("acme-tenant");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.settings = null;
  mocks.cancelPendingRoute.mockResolvedValue({ ok: true });
});

describe("cancelInboundRouteRequestAction", () => {
  it("refuses a user without settings.email.settings and cancels nothing", async () => {
    asUser(ADMIN, ["settings.email.view"]);

    const result = await cancelInboundRouteRequestAction({ routeId: "route-1" });

    expect(result).toEqual({ ok: false, message: "emailOrg.common.noAccess" });
    expect(mocks.cancelPendingRoute).not.toHaveBeenCalled();
  });

  it("refuses a company admin when the company is managed by the superadmin", async () => {
    asUser(ADMIN, ["settings.email.settings"]);
    mocks.settings = { managementMode: "superadmin_managed" };

    const result = await cancelInboundRouteRequestAction({ routeId: "route-1" });

    expect(result).toEqual({ ok: false, message: "emailOrg.managed.copy" });
    expect(mocks.cancelPendingRoute).not.toHaveBeenCalled();
  });

  it("lets the superadmin cancel in a superadmin-managed company", async () => {
    asUser(SUPERADMIN, ["settings.email.settings"]);
    mocks.settings = { managementMode: "superadmin_managed" };

    const result = await cancelInboundRouteRequestAction({ routeId: "route-1" });

    expect(result).toEqual({ ok: true, message: "emailOrg.receiving.resend.cancelled" });
    expect(mocks.cancelPendingRoute).toHaveBeenCalledWith("acme-tenant", "route-1");
  });

  it("cancels the company's pending request for a permitted admin", async () => {
    asUser(ADMIN, ["settings.email.settings"]);

    const result = await cancelInboundRouteRequestAction({ routeId: " route-1 " });

    expect(result).toEqual({ ok: true, message: "emailOrg.receiving.resend.cancelled" });
    expect(mocks.cancelPendingRoute).toHaveBeenCalledWith("acme-tenant", "route-1");
  });

  it("explains that only a pending request can be cancelled", async () => {
    asUser(ADMIN, ["settings.email.settings"]);
    mocks.cancelPendingRoute.mockResolvedValue({ ok: false, reason: "not_pending" });

    expect(await cancelInboundRouteRequestAction({ routeId: "route-1" })).toEqual({
      ok: false,
      message: "emailOrg.receiving.resend.cancelNotPending",
    });
  });

  it("reports a request that no longer exists", async () => {
    asUser(ADMIN, ["settings.email.settings"]);
    mocks.cancelPendingRoute.mockResolvedValue({ ok: false, reason: "not_found" });

    expect(await cancelInboundRouteRequestAction({ routeId: "route-1" })).toEqual({
      ok: false,
      message: "emailOrg.receiving.resend.cancelNotFound",
    });
  });

  it("does not call the store for a blank route id", async () => {
    asUser(ADMIN, ["settings.email.settings"]);

    const result = await cancelInboundRouteRequestAction({ routeId: "   " });

    expect(result).toEqual({ ok: false, message: "emailOrg.receiving.resend.cancelNotPending" });
    expect(mocks.cancelPendingRoute).not.toHaveBeenCalled();
  });
});
