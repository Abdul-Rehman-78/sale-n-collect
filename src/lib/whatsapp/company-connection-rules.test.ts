import { describe, expect, it } from "vitest";
import {
  applyOwnAccountTest,
  applyPlatformSource,
  applyRemoveCompanyWhatsApp,
  assessCompanyWhatsAppWrite,
  canEditCompanyWhatsApp,
  emptyCompanyWhatsAppConnection,
  resolveSendingAccount,
  type CompanyWhatsAppConnection,
} from "./company-connection-rules";

const NOW = "2026-10-22T12:00:00.000Z";
const PLATFORM = { accessToken: "platform-token", phoneNumberId: "111" };

function row(overrides: Partial<CompanyWhatsAppConnection> = {}): CompanyWhatsAppConnection {
  return { ...emptyCompanyWhatsAppConnection("tenant-a", NOW), ...overrides };
}

describe("resolveSendingAccount", () => {
  it("uses the platform account when the company has no row", () => {
    expect(
      resolveSendingAccount({
        tenantId: "tenant-a",
        row: null,
        platformEnabled: true,
        platformCredentials: PLATFORM,
        decryptedToken: null,
        decryptFailed: false,
      }),
    ).toMatchObject({ status: "ready", source: "platform", accessToken: "platform-token" });
  });

  it("keeps using the platform account when own credentials are stored but not selected", () => {
    const account = resolveSendingAccount({
      tenantId: "tenant-a",
      row: row({
        accountSource: "platform",
        accessTokenEncrypted: "cipher",
        phoneNumberId: "999",
        health: "ready",
      }),
      platformEnabled: true,
      platformCredentials: PLATFORM,
      decryptedToken: "company-token",
      decryptFailed: false,
    });
    expect(account).toMatchObject({ status: "ready", source: "platform", accessToken: "platform-token" });
  });

  it("skips platform sends when the platform switch is off", () => {
    expect(
      resolveSendingAccount({
        tenantId: "tenant-a",
        row: null,
        platformEnabled: false,
        platformCredentials: PLATFORM,
        decryptedToken: null,
        decryptFailed: false,
      }),
    ).toEqual({ status: "skipped", reason: "disabled" });
  });

  it("sends on a ready company account even when the platform switch is off", () => {
    expect(
      resolveSendingAccount({
        tenantId: "tenant-a",
        row: row({
          accountSource: "own",
          health: "ready",
          phoneNumberId: "999",
          wabaId: "888",
          accessTokenEncrypted: "cipher",
        }),
        platformEnabled: false,
        platformCredentials: null,
        decryptedToken: "company-token",
        decryptFailed: false,
      }),
    ).toMatchObject({
      status: "ready",
      source: "own",
      accessToken: "company-token",
      phoneNumberId: "999",
      wabaId: "888",
    });
  });

  it("does not fall back to the platform token when the company account is failing or cannot be decrypted", () => {
    const failing = resolveSendingAccount({
      tenantId: "tenant-a",
      row: row({ accountSource: "own", health: "failing", phoneNumberId: "999", accessTokenEncrypted: "cipher" }),
      platformEnabled: true,
      platformCredentials: PLATFORM,
      decryptedToken: "company-token",
      decryptFailed: false,
    });
    const decrypt = resolveSendingAccount({
      tenantId: "tenant-a",
      row: row({ accountSource: "own", health: "ready", phoneNumberId: "999", accessTokenEncrypted: "cipher" }),
      platformEnabled: true,
      platformCredentials: PLATFORM,
      decryptedToken: null,
      decryptFailed: true,
    });
    expect(failing).toEqual({ status: "skipped", reason: "company_not_ready" });
    expect(decrypt).toEqual({ status: "skipped", reason: "company_not_ready" });
  });
});

describe("own account test", () => {
  it("keeps the platform source and records the failure when the first test fails", () => {
    const next = applyOwnAccountTest(row(), {
      wabaId: "888888",
      phoneNumberId: "999999",
      displayPhoneNumber: "03001111111",
      accessTokenEncrypted: "cipher",
      credentialFingerprint: "fp",
      test: { ok: false, code: "190", message: "WhatsApp message could not be sent." },
      now: NOW,
      userId: "admin-1",
    });
    expect(next.accountSource).toBe("platform");
    expect(next.accessTokenEncrypted).toBe("cipher");
    expect(next.failureMessage).toBe("WhatsApp message could not be sent.");
    expect(next.health).toBe("unknown");
  });

  it("selects the company account only after a successful test", () => {
    const next = applyOwnAccountTest(row(), {
      wabaId: "888888",
      phoneNumberId: "999999",
      displayPhoneNumber: "03001111111",
      accessTokenEncrypted: "cipher",
      credentialFingerprint: "fp",
      test: { ok: true, displayPhoneNumber: "+92 300 1111111" },
      now: NOW,
      userId: "admin-1",
    });
    expect(next.accountSource).toBe("own");
    expect(next.health).toBe("ready");
    expect(next.displayPhoneNumber).toBe("+92 300 1111111");
    expect(next.failureMessage).toBe("");
  });

  it("stops company sends after a later failed test without switching back to the platform account", () => {
    const next = applyOwnAccountTest(row({ accountSource: "own", health: "ready" }), {
      wabaId: "888888",
      phoneNumberId: "999999",
      displayPhoneNumber: "+92 300 1111111",
      accessTokenEncrypted: "cipher",
      credentialFingerprint: "fp",
      test: { ok: false, code: "190", message: "WhatsApp message could not be sent." },
      now: NOW,
      userId: "admin-1",
    });
    expect(next.accountSource).toBe("own");
    expect(next.health).toBe("failing");
  });
});

describe("platform switch and remove", () => {
  it("keeps the stored token when switching back to the platform account", () => {
    const next = applyPlatformSource(
      row({
        accountSource: "own",
        accessTokenEncrypted: "cipher",
        health: "ready",
        phoneNumberId: "999",
        displayPhoneNumber: "+92 300 1111111",
      }),
      NOW,
      "admin-1",
    );
    expect(next.accountSource).toBe("platform");
    expect(next.accessTokenEncrypted).toBe("cipher");
    expect(next.displayPhoneNumber).toBe("+92 300 1111111");
    expect(next.health).toBe("unknown");
  });

  it("clears company credentials and returns to the platform account", () => {
    const next = applyRemoveCompanyWhatsApp(
      row({ accountSource: "own", accessTokenEncrypted: "cipher", wabaId: "1", phoneNumberId: "2", displayPhoneNumber: "3" }),
      NOW,
      "admin-1",
    );
    expect(next).toMatchObject({
      accountSource: "platform",
      accessTokenEncrypted: "",
      wabaId: "",
      phoneNumberId: "",
      displayPhoneNumber: "",
      health: "unknown",
    });
  });
});

describe("assessCompanyWhatsAppWrite", () => {
  it("lets a company admin edit only while they manage the account", () => {
    expect(canEditCompanyWhatsApp("admin", "admin_managed")).toBe(true);
    expect(canEditCompanyWhatsApp("staff", "admin_managed")).toBe(false);
    expect(canEditCompanyWhatsApp("superadmin", "superadmin_managed")).toBe(true);
    expect(
      assessCompanyWhatsAppWrite({
        role: "staff",
        sessionTenantId: "tenant-a",
        targetTenantId: "tenant-a",
        managementMode: "admin_managed",
      }),
    ).toMatchObject({ ok: false });
    expect(
      assessCompanyWhatsAppWrite({
        role: "admin",
        sessionTenantId: "tenant-a",
        targetTenantId: "tenant-a",
        managementMode: "superadmin_managed",
      }).ok,
    ).toBe(false);
    expect(
      assessCompanyWhatsAppWrite({
        role: "admin",
        sessionTenantId: "tenant-a",
        targetTenantId: "tenant-a",
        managementMode: "admin_managed",
      }),
    ).toEqual({ ok: true });
    expect(
      assessCompanyWhatsAppWrite({
        role: "superadmin",
        sessionTenantId: "platform",
        targetTenantId: "tenant-a",
        managementMode: "superadmin_managed",
      }),
    ).toEqual({ ok: true });
  });
});
