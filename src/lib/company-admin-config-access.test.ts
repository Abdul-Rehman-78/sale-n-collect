import { describe, expect, it } from "vitest";
import {
  canChangeCompanyAi,
  DEFAULT_COMPANY_ADMIN_AI_ACCESS,
  normalizeAiAccessInput,
  ownerForAi,
  ownerForMode,
} from "@/lib/company-admin-config-access";

describe("normalizeAiAccessInput", () => {
  it("accepts a boolean switch", () => {
    expect(normalizeAiAccessInput({ allowAdminManagement: false })).toEqual({
      ok: true,
      value: { allowAdminManagement: false },
    });
  });

  it("rejects anything that is not a boolean", () => {
    expect(normalizeAiAccessInput({ allowAdminManagement: "yes" }).ok).toBe(false);
    expect(normalizeAiAccessInput(null).ok).toBe(false);
  });
});

describe("canChangeCompanyAi", () => {
  it("lets the superadmin change AI whatever the company setting", () => {
    expect(canChangeCompanyAi("superadmin", { allowAdminManagement: false })).toBe(true);
  });

  it("lets company admins and staff change AI only when the platform has not locked it", () => {
    const open = { allowAdminManagement: true };
    const locked = { allowAdminManagement: false };
    expect(canChangeCompanyAi("admin", open)).toBe(true);
    expect(canChangeCompanyAi("staff", open)).toBe(true);
    expect(canChangeCompanyAi("admin", locked)).toBe(false);
    expect(canChangeCompanyAi("staff", locked)).toBe(false);
  });

  it("refuses an unknown role", () => {
    expect(canChangeCompanyAi(undefined, DEFAULT_COMPANY_ADMIN_AI_ACCESS)).toBe(false);
  });
});

describe("owner labels", () => {
  it("names the platform when the platform manages the area", () => {
    expect(ownerForMode("superadmin_managed")).toBe("platform");
    expect(ownerForMode("admin_managed")).toBe("company");
    expect(ownerForAi({ allowAdminManagement: false })).toBe("platform");
    expect(ownerForAi({ allowAdminManagement: true })).toBe("company");
  });
});
