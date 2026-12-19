import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  existing: {
    id: "r1",
    tenantId: "tenant-1",
    status: "pending",
    deletedAt: null as string | null,
  },
  updatedData: null as Record<string, unknown> | null,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({
    user: { id: "admin-1", name: "Admin", role: "admin" },
    permissions: {},
  }),
  guardPermission: () => undefined,
  isPermissionDenied: () => false,
}));
vi.mock("@/lib/tenant-scope", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tenant-scope")>()),
  requireTenantId: async () => "tenant-1",
}));
vi.mock("@/lib/db", () => ({
  db: {
    receivable: {
      findFirst: async () => state.existing,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        state.updatedData = data;
        return { ...state.existing, ...data };
      },
    },
    receivableStatusHistory: {
      create: async () => ({ id: "hist-1" }),
    },
  },
}));

import { saveReceivableMissingDetails } from "./collections";

beforeEach(() => {
  state.updatedData = null;
});

describe("saveReceivableMissingDetails", () => {
  it.each([
    ["+971 50 123 4567", "+971501234567"],
    ["0044 7911 123456", "+447911123456"],
    ["+1 (236) 881-2555", "+12368812555"],
    ["056 123 4567", "+966561234567"],
    ["0300 1234567", "+923001234567"],
  ])("accepts international WhatsApp number %s and saves %s", async (input, expected) => {
    const result = await saveReceivableMissingDetails({ id: "r1", contactPhone: input });
    expect(result.ok).toBe(true);
    expect(state.updatedData?.contactPhone).toBe(expected);
  });

  it("rejects an invalid phone without restricting to Pakistan-only copy", async () => {
    const result = await saveReceivableMissingDetails({ id: "r1", contactPhone: "0211111111" });
    expect(result.ok).toBe(false);
    expect(result.message).not.toMatch(/Pakistan mobile/i);
    expect(state.updatedData).toBeNull();
  });
});
