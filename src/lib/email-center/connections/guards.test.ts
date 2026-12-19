import { describe, expect, it } from "vitest";
import { writeRefusal, type EmailWriteContext } from "./guards";

const base: EmailWriteContext = {
  tenantId: "acme-tenant",
  isSuperadminBypass: false,
  hasPermission: true,
  managementMode: "admin_managed",
  checkManagement: true,
};

describe("writeRefusal", () => {
  it("allows an admin with the permission in an admin-managed company", () => {
    expect(writeRefusal(base)).toBeNull();
  });

  it("refuses when no company is selected", () => {
    expect(writeRefusal({ ...base, tenantId: null })).toMatchObject({ code: "NO_COMPANY" });
  });

  it("refuses when the permission is missing", () => {
    expect(writeRefusal({ ...base, hasPermission: false })).toMatchObject({ code: "NOT_PERMITTED" });
  });

  it("refuses org-admin writes in a superadmin-managed company", () => {
    const refusal = writeRefusal({ ...base, managementMode: "superadmin_managed" });
    expect(refusal).toMatchObject({ code: "MANAGED_BY_PLATFORM" });
    expect(refusal?.message).toMatch(/superadmin/);
  });

  it("lets a superadmin acting in a superadmin-managed company write", () => {
    expect(writeRefusal({ ...base, managementMode: "superadmin_managed", isSuperadminBypass: true })).toBeNull();
  });

  it("skips the management rule for sends, which are not configuration writes", () => {
    expect(writeRefusal({ ...base, managementMode: "superadmin_managed", checkManagement: false })).toBeNull();
  });
});
