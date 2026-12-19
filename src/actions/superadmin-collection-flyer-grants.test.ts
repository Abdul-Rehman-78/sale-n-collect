import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSuperadmin: vi.fn(),
  requireSession: vi.fn(),
  currentTenantId: vi.fn(),
  runUnscoped: vi.fn(async (fn: () => unknown) => fn()),
  getCollectionFlyerGrant: vi.fn(),
  setCollectionFlyerGrant: vi.fn(),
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

vi.mock("@/lib/superadmin/collection-flyer-grants", () => ({
  getCollectionFlyerGrant: (...args: unknown[]) => mocks.getCollectionFlyerGrant(...args),
  setCollectionFlyerGrant: (...args: unknown[]) => mocks.setCollectionFlyerGrant(...args),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  getCompanyCollectionFlyerGrant,
  setSuperadminCollectionFlyerGrant,
} from "./superadmin-collection-flyer-grants";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSuperadmin.mockResolvedValue({ id: "super-1", role: "superadmin" });
  mocks.requireSession.mockResolvedValue({ id: "user-1", role: "admin", tenantId: "tenant-a" });
});

describe("setSuperadminCollectionFlyerGrant", () => {
  it("saves for tenant A while acting cookie would be tenant B", async () => {
    mocks.currentTenantId.mockResolvedValue("tenant-b");
    mocks.setCollectionFlyerGrant.mockResolvedValue("mab-consultancy");

    const result = await setSuperadminCollectionFlyerGrant("tenant-a", "mab-consultancy");

    expect(result).toEqual({ ok: true, flyerId: "mab-consultancy" });
    expect(mocks.setCollectionFlyerGrant).toHaveBeenCalledWith("tenant-a", "mab-consultancy");
    expect(mocks.runUnscoped).toHaveBeenCalled();
  });

  it("clears the flyer with no acting company in session", async () => {
    mocks.currentTenantId.mockResolvedValue(null);
    mocks.setCollectionFlyerGrant.mockResolvedValue(null);

    const result = await setSuperadminCollectionFlyerGrant("tenant-a", null);

    expect(result).toEqual({ ok: true, flyerId: null });
    expect(mocks.setCollectionFlyerGrant).toHaveBeenCalledWith("tenant-a", null);
  });

  it("rejects company admins", async () => {
    mocks.requireSuperadmin.mockRejectedValue(new Error("NEXT_REDIRECT"));

    await expect(setSuperadminCollectionFlyerGrant("tenant-a", null)).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.setCollectionFlyerGrant).not.toHaveBeenCalled();
  });

  it("rejects the platform tenant", async () => {
    const result = await setSuperadminCollectionFlyerGrant("platform", "mab-consultancy");
    expect(result).toEqual({ ok: false, message: "Company is required." });
    expect(mocks.setCollectionFlyerGrant).not.toHaveBeenCalled();
  });
});

describe("getCompanyCollectionFlyerGrant", () => {
  it("uses session tenant only", async () => {
    mocks.currentTenantId.mockResolvedValue("tenant-a");
    mocks.getCollectionFlyerGrant.mockImplementation(async (tenantId: string) =>
      tenantId === "tenant-a" ? "mab-consultancy" : null,
    );

    const result = await getCompanyCollectionFlyerGrant();

    expect(result).toEqual({ ok: true, flyerId: "mab-consultancy" });
    expect(mocks.getCollectionFlyerGrant).toHaveBeenCalledTimes(1);
    expect(mocks.getCollectionFlyerGrant).toHaveBeenCalledWith("tenant-a");
  });
});
