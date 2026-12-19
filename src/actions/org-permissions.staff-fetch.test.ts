import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  requireSuperadmin: vi.fn(),
  findUnique: vi.fn(),
  getOrgPolicyMap: vi.fn(),
  getStaffAssignmentMap: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requireSession: mocks.requireSession,
  requireSuperadmin: mocks.requireSuperadmin,
  requireAdmin: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    appUser: {
      findUnique: mocks.findUnique,
    },
  },
}));

vi.mock("@/lib/org-permission-store", () => ({
  getOrgPolicyMap: mocks.getOrgPolicyMap,
  getStaffAssignmentMap: mocks.getStaffAssignmentMap,
  setAllOrgPolicies: vi.fn(),
  setOrgPolicies: vi.fn(),
  setStaffAssignments: vi.fn(),
}));

vi.mock("@/lib/tenant-scope", () => ({
  runUnscoped: async (fn: () => Promise<unknown>) => fn(),
}));

import { getStaffPermissionsForCompany } from "@/actions/org-permissions";

describe("getStaffPermissionsForCompany", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrgPolicyMap.mockResolvedValue({ "settings.users.view": true });
    mocks.getStaffAssignmentMap.mockResolvedValue({ "settings.users.view": true });
  });

  it("returns not found when target user belongs to another tenant", async () => {
    mocks.requireSession.mockResolvedValue({
      id: "admin-1",
      role: "admin",
      tenantId: "tenant-a",
    });
    mocks.findUnique.mockResolvedValue({
      id: "user-2",
      name: "Staff",
      email: "staff@example.com",
      role: "staff",
      tenantId: "tenant-b",
    });

    const result = await getStaffPermissionsForCompany("tenant-a", "user-2");

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe("User not found.");
    }
  });

  it("loads assignments when tenant matches for company admin", async () => {
    mocks.requireSession.mockResolvedValue({
      id: "admin-1",
      role: "admin",
      tenantId: "tenant-a",
    });
    mocks.findUnique.mockResolvedValue({
      id: "user-2",
      name: "Staff",
      email: "staff@example.com",
      role: "staff",
      tenantId: "tenant-a",
    });

    const result = await getStaffPermissionsForCompany("tenant-a", "user-2");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.user.id).toBe("user-2");
      expect(result.assignments).toEqual({ "settings.users.view": true });
    }
  });
});
