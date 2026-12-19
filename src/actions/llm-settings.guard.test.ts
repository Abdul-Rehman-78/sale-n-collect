import { describe, expect, it, vi, beforeEach } from "vitest";

const requireSuperadmin = vi.fn();
const getCompanyLlmTestScope = vi.fn();
const listLlmTestHistory = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  requireSuperadmin: (...args: unknown[]) => requireSuperadmin(...args),
}));

vi.mock("@/lib/llm/admin/app-llm-settings", () => ({
  getAppLlmSettingsView: vi.fn(async () => ({ effectiveScope: "app" })),
  patchAppLlmSettings: vi.fn(),
  testAppLlmProviderConnection: vi.fn(),
}));

vi.mock("@/lib/llm/admin/company-llm-settings", () => ({
  getCompanyLlmSettingsView: vi.fn(),
  getCompanyLlmTestScope: (...args: unknown[]) => getCompanyLlmTestScope(...args),
  patchCompanyLlmSettings: vi.fn(),
  testCompanyLlmProviderConnection: vi.fn(),
}));

vi.mock("@/lib/llm/admin/llm-test-history", () => ({
  clearLlmTestHistory: vi.fn(),
  listLlmTestHistory: (...args: unknown[]) => listLlmTestHistory(...args),
}));

vi.mock("@/lib/tenant-scope", () => ({
  runUnscoped: async (fn: () => Promise<unknown>) => fn(),
}));

import { getAppLlmSettingsView, getCompanyLlmTestHistory } from "@/actions/llm-settings";

describe("llm settings actions guard", () => {
  beforeEach(() => {
    requireSuperadmin.mockReset();
    getCompanyLlmTestScope.mockReset();
    listLlmTestHistory.mockReset();
  });

  it("requires superadmin before loading app settings", async () => {
    requireSuperadmin.mockRejectedValue(new Error("forbidden"));
    await expect(getAppLlmSettingsView()).rejects.toThrow("forbidden");
    expect(requireSuperadmin).toHaveBeenCalledTimes(1);
  });

  it("loads settings when superadmin session is present", async () => {
    requireSuperadmin.mockResolvedValue({ id: "admin-1", role: "superadmin" });
    const view = await getAppLlmSettingsView();
    expect(view).toEqual({ effectiveScope: "app" });
  });

  it("reads platform test history for a company inheriting platform defaults", async () => {
    const platformHistory = { available: true, latest: { groq: { summary: "pass" } }, recent: [] };
    requireSuperadmin.mockResolvedValue({ id: "admin-1", role: "superadmin" });
    getCompanyLlmTestScope.mockResolvedValue("platform");
    listLlmTestHistory.mockResolvedValue(platformHistory);

    const history = await getCompanyLlmTestHistory("acme-tenant");
    expect(getCompanyLlmTestScope).toHaveBeenCalledWith("acme-tenant");
    expect(listLlmTestHistory).toHaveBeenCalledWith("platform");
    expect(history).toEqual(platformHistory);
  });

  it("reads tenant test history when company overrides are enabled", async () => {
    const companyHistory = { available: true, latest: {}, recent: [] };
    requireSuperadmin.mockResolvedValue({ id: "admin-1", role: "superadmin" });
    getCompanyLlmTestScope.mockResolvedValue("acme-tenant");
    listLlmTestHistory.mockResolvedValue(companyHistory);

    const history = await getCompanyLlmTestHistory("acme-tenant");
    expect(listLlmTestHistory).toHaveBeenCalledWith("acme-tenant");
    expect(history).toEqual(companyHistory);
  });
});
