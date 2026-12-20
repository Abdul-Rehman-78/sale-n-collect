import { describe, expect, it } from "vitest";
import type { CompanyEmailSettingsRow } from "@/lib/email-center/contracts";
import {
  accessPolicyFromSettings,
  defaultCompanySettingsRow,
  exceptionsVisible,
  normalizeAccessPolicy,
  withAccessPolicy,
} from "./access-rules";

const stored: CompanyEmailSettingsRow = {
  tenantId: "acme",
  managementMode: "superadmin_managed",
  allowGmailOAuth: true,
  allowReadyRouteSelection: false,
  senderName: "Acme",
  senderEmail: "billing@acme.test",
  replyTo: "",
  defaultCc: [],
  defaultBcc: [],
  signature: "",
  bankDetails: "",
  syncLookbackMinutes: 10080,
  syncKeywords: [],
  activeSendKey: "resend_send",
  updatedBy: "root@salesandcollect.com",
  updatedAt: "2026-11-01T00:00:00.000Z",
};

describe("normalizeAccessPolicy", () => {
  it("clears both exceptions when switching to admin-managed", () => {
    const result = normalizeAccessPolicy(
      { managementMode: "admin_managed", allowGmailOAuth: true, allowReadyRouteSelection: true },
      { allowGmailOAuth: true, allowReadyRouteSelection: true },
    );
    expect(result).toEqual({
      ok: true,
      value: { managementMode: "admin_managed", allowGmailOAuth: false, allowReadyRouteSelection: false },
    });
  });

  it("keeps requested exceptions in superadmin-managed mode", () => {
    const result = normalizeAccessPolicy({
      managementMode: "superadmin_managed",
      allowGmailOAuth: true,
      allowReadyRouteSelection: false,
    });
    expect(result).toEqual({
      ok: true,
      value: { managementMode: "superadmin_managed", allowGmailOAuth: true, allowReadyRouteSelection: false },
    });
  });

  it("keeps current exceptions when the mode is switched without them", () => {
    const result = normalizeAccessPolicy(
      { managementMode: "superadmin_managed" },
      { allowGmailOAuth: true, allowReadyRouteSelection: false },
    );
    expect(result.ok && result.value).toEqual({
      managementMode: "superadmin_managed",
      allowGmailOAuth: true,
      allowReadyRouteSelection: false,
    });
  });

  it("refuses an unknown mode", () => {
    expect(normalizeAccessPolicy({ managementMode: "anyone" })).toEqual({ ok: false, error: "invalid_mode" });
    expect(normalizeAccessPolicy({ managementMode: undefined })).toEqual({ ok: false, error: "invalid_mode" });
  });

  it("shows exceptions only in superadmin mode", () => {
    expect(exceptionsVisible("superadmin_managed")).toBe(true);
    expect(exceptionsVisible("admin_managed")).toBe(false);
  });
});

describe("accessPolicyFromSettings", () => {
  it("shows the stored management mode, not a default", () => {
    expect(accessPolicyFromSettings(stored)).toEqual({
      managementMode: "superadmin_managed",
      allowGmailOAuth: true,
      allowReadyRouteSelection: false,
    });
  });

  it("reads a missing settings row as admin-managed with no exceptions", () => {
    expect(accessPolicyFromSettings(null)).toEqual({
      managementMode: "admin_managed",
      allowGmailOAuth: false,
      allowReadyRouteSelection: false,
    });
  });
});

describe("settings row writes", () => {
  it("changes only the access fields and the audit fields", () => {
    const next = withAccessPolicy(
      stored,
      { managementMode: "admin_managed", allowGmailOAuth: false, allowReadyRouteSelection: false },
      "root@salesandcollect.com",
      "2026-11-07T10:00:00.000Z",
    );
    expect(next.managementMode).toBe("admin_managed");
    expect(next.allowGmailOAuth).toBe(false);
    expect(next.senderEmail).toBe("billing@acme.test");
    expect(next.activeSendKey).toBe("resend_send");
    expect(next.updatedAt).toBe("2026-11-07T10:00:00.000Z");
  });

  it("creates a default row with empty sender identity", () => {
    const row = defaultCompanySettingsRow("acme", "root@salesandcollect.com", "2026-11-07T10:00:00.000Z", {
      managementMode: "admin_managed",
      allowGmailOAuth: false,
      allowReadyRouteSelection: false,
    });
    expect(row.senderEmail).toBe("");
    expect(row.managementMode).toBe("admin_managed");
    expect(row.syncLookbackMinutes).toBe(10080);
  });
});
