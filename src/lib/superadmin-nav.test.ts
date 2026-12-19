import { describe, expect, it } from "vitest";
import { COMPANY_TABS, companyTabHref, parseCompanyTab } from "@/lib/superadmin-nav";

describe("parseCompanyTab", () => {
  it("defaults to details when tab is missing or empty", () => {
    expect(parseCompanyTab(null)).toBe("details");
    expect(parseCompanyTab(undefined)).toBe("details");
    expect(parseCompanyTab("")).toBe("details");
    expect(parseCompanyTab("   ")).toBe("details");
  });

  it("returns known tab ids", () => {
    expect(parseCompanyTab("access")).toBe("access");
    expect(parseCompanyTab("usage")).toBe("usage");
    expect(parseCompanyTab("templates")).toBe("templates");
    expect(parseCompanyTab("fbr")).toBe("fbr");
    expect(parseCompanyTab("ai")).toBe("ai");
    expect(parseCompanyTab("whatsapp")).toBe("whatsapp");
    expect(parseCompanyTab("email")).toBe("email");
    expect(parseCompanyTab("ACCESS")).toBe("access");
  });

  it("maps the old Users and Features tabs to Team & access", () => {
    expect(parseCompanyTab("users")).toBe("access");
    expect(parseCompanyTab("features")).toBe("access");
    expect(parseCompanyTab("modules")).toBe("access");
    expect(parseCompanyTab("USERS")).toBe("access");
  });

  it("falls back to details for removed or unknown values", () => {
    expect(parseCompanyTab("details")).toBe("details");
    expect(parseCompanyTab("invoices")).toBe("details");
    expect(parseCompanyTab("garbage")).toBe("details");
    expect(parseCompanyTab("settings")).toBe("details");
  });
});

describe("COMPANY_TABS", () => {
  it("excludes the removed Sale invoice tab", () => {
    expect(COMPANY_TABS.map((tab) => tab.id)).not.toContain("invoices");
  });
});

describe("companyTabHref", () => {
  it("omits query for details", () => {
    expect(companyTabHref("acme", "details")).toBe("/superadmin/companies/acme");
  });

  it("adds tab query for other tabs", () => {
    expect(companyTabHref("acme", "access")).toBe("/superadmin/companies/acme?tab=access");
    expect(companyTabHref("acme", "usage")).toBe("/superadmin/companies/acme?tab=usage");
    expect(companyTabHref("acme", "templates")).toBe("/superadmin/companies/acme?tab=templates");
    expect(companyTabHref("acme", "fbr")).toBe("/superadmin/companies/acme?tab=fbr");
    expect(companyTabHref("acme", "ai")).toBe("/superadmin/companies/acme?tab=ai");
    expect(companyTabHref("acme", "whatsapp")).toBe("/superadmin/companies/acme?tab=whatsapp");
    expect(companyTabHref("acme", "email")).toBe("/superadmin/companies/acme?tab=email");
  });
});
