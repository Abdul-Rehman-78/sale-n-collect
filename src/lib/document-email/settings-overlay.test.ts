import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAppSetting: vi.fn(),
  loadCompanyMailDefaults: vi.fn(),
  loadCompanyBankDetails: vi.fn(),
}));

vi.mock("@/lib/app-settings", () => ({
  getAppSetting: (...args: unknown[]) => mocks.getAppSetting(...args),
  setAppSetting: vi.fn(),
}));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: async () => "tenant-a" }));
vi.mock("@/lib/company-bank-details-store", () => ({
  loadCompanyBankDetails: (...args: unknown[]) => mocks.loadCompanyBankDetails(...args),
}));
vi.mock("@/lib/email-center/company-defaults", () => ({
  loadCompanyMailDefaults: (...args: unknown[]) => mocks.loadCompanyMailDefaults(...args),
}));
vi.mock("@/lib/email-center/store", () => ({ createEmailCenterStores: () => ({ settings: { getCompanySettings: vi.fn(), upsertCompanySettings: vi.fn() } }) }));
vi.mock("@/lib/security/llm-secrets-crypto", () => ({ encryptLlmSecret: vi.fn(), decryptLlmSecret: vi.fn() }));

import { loadTenantEmailSettings } from "./settings-store";

const LEGACY = JSON.stringify({
  senderName: "Old Name", senderEmail: "old@acme.test", replyTo: "legacy@acme.test",
  defaultCc: "legacy-cc@acme.test", defaultBcc: "", signature: "Legacy sig", bankDetails: "IBAN 1", useResendApi: true,
});

describe("document email settings read the control center for sender fields", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAppSetting.mockResolvedValue(LEGACY);
    mocks.loadCompanyBankDetails.mockResolvedValue("");
  });

  it("takes CC, BCC, reply-to, signature and sender name from the company settings row", async () => {
    mocks.loadCompanyMailDefaults.mockResolvedValue({
      senderName: "New Name", replyTo: "reply@acme.test", defaultCc: ["a@acme.test", "b@acme.test"], defaultBcc: ["c@acme.test"], signature: "New sig", bankDetails: "New bank",
    });

    const settings = await loadTenantEmailSettings();

    expect(settings.defaultCc).toBe("a@acme.test, b@acme.test");
    expect(settings.defaultBcc).toBe("c@acme.test");
    expect(settings.replyTo).toBe("reply@acme.test");
    expect(settings.signature).toBe("New sig");
    expect(settings.senderName).toBe("New Name");
    expect(settings.bankDetails).toBe("New bank");
  });

  it("prefers My Company bank details over CompanyEmailSettings and legacy defaults", async () => {
    mocks.loadCompanyBankDetails.mockResolvedValue("MCB Islamic Bank Limited\nAccount Number: 0123456789");
    mocks.loadCompanyMailDefaults.mockResolvedValue({
      senderName: "New Name", replyTo: "reply@acme.test", defaultCc: [], defaultBcc: [], signature: "", bankDetails: "Old email bank",
    });

    const settings = await loadTenantEmailSettings();

    expect(settings.bankDetails).toBe("MCB Islamic Bank Limited\nAccount Number: 0123456789");
  });

  it("keeps the legacy values when the company has never saved the control center", async () => {
    mocks.loadCompanyMailDefaults.mockResolvedValue(null);

    const settings = await loadTenantEmailSettings();

    expect(settings.defaultCc).toBe("legacy-cc@acme.test");
    expect(settings.signature).toBe("Legacy sig");
  });
});
