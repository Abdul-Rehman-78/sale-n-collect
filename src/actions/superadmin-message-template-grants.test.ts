import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSuperadmin: vi.fn(),
  requireSession: vi.fn(),
  currentTenantId: vi.fn(),
  runUnscoped: vi.fn(async (fn: () => unknown) => fn()),
  getMessageTemplateGrants: vi.fn(),
  setMessageTemplateGrants: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requireSuperadmin: () => mocks.requireSuperadmin(),
  requireSession: () => mocks.requireSession(),
}));

vi.mock("@/lib/tenant-scope", () => ({
  currentTenantId: () => mocks.currentTenantId(),
  runUnscoped: (fn: () => unknown) => mocks.runUnscoped(fn),
  PLATFORM_TENANT: "platform",
}));

vi.mock("@/lib/superadmin/message-template-grants", () => ({
  getMessageTemplateGrants: (...args: unknown[]) => mocks.getMessageTemplateGrants(...args),
  setMessageTemplateGrants: (...args: unknown[]) => mocks.setMessageTemplateGrants(...args),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  getCompanyMessageTemplateGrants,
  setSuperadminMessageTemplateGrants,
} from "./superadmin-message-template-grants";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSuperadmin.mockResolvedValue({ id: "super-1", role: "superadmin" });
  mocks.requireSession.mockResolvedValue({ id: "user-1", role: "admin", tenantId: "tenant-a" });
});

describe("setSuperadminMessageTemplateGrants", () => {
  it("saves for tenant A while acting cookie would be tenant B", async () => {
    mocks.currentTenantId.mockResolvedValue("tenant-b");
    mocks.setMessageTemplateGrants.mockResolvedValue(["document-followup"]);

    const result = await setSuperadminMessageTemplateGrants("tenant-a", ["document-followup"]);

    expect(result).toEqual({ ok: true, grants: ["document-followup"] });
    expect(mocks.setMessageTemplateGrants).toHaveBeenCalledWith("tenant-a", ["document-followup"]);
    expect(mocks.runUnscoped).toHaveBeenCalled();
  });

  it("works with no acting company in session", async () => {
    mocks.currentTenantId.mockResolvedValue(null);
    mocks.setMessageTemplateGrants.mockResolvedValue([]);

    const result = await setSuperadminMessageTemplateGrants("tenant-a", []);

    expect(result).toEqual({ ok: true, grants: [] });
    expect(mocks.setMessageTemplateGrants).toHaveBeenCalledWith("tenant-a", []);
  });

  it("rejects company admins", async () => {
    mocks.requireSuperadmin.mockRejectedValue(new Error("NEXT_REDIRECT"));

    await expect(setSuperadminMessageTemplateGrants("tenant-a", [])).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.setMessageTemplateGrants).not.toHaveBeenCalled();
  });
});

describe("getCompanyMessageTemplateGrants", () => {
  it("uses session tenant only and ignores stored grants for other tenants", async () => {
    mocks.currentTenantId.mockResolvedValue("tenant-a");
    mocks.getMessageTemplateGrants.mockImplementation(async (tenantId: string) =>
      tenantId === "tenant-a" ? ["document-followup"] : ["document-whatsapp"],
    );

    const result = await getCompanyMessageTemplateGrants();

    expect(result).toEqual({ ok: true, grants: ["document-followup"] });
    expect(mocks.getMessageTemplateGrants).toHaveBeenCalledTimes(1);
    expect(mocks.getMessageTemplateGrants).toHaveBeenCalledWith("tenant-a");
  });

  it("does not accept a client tenant id parameter", async () => {
    mocks.currentTenantId.mockResolvedValue("tenant-session");
    mocks.getMessageTemplateGrants.mockResolvedValue([]);

    await getCompanyMessageTemplateGrants();

    expect(mocks.getMessageTemplateGrants).toHaveBeenCalledWith("tenant-session");
  });
});
