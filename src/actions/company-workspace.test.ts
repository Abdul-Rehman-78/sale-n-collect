import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { requirePermission } from "@/lib/permissions/require";

const m = vi.hoisted(() => ({
  keys: new Set<string>(), bypass: false, tenant: "tenant-a", rpc: vi.fn(), revalidate: vi.fn(),
  company: { findFirst: vi.fn(), update: vi.fn(), create: vi.fn() }, years: vi.fn(), setting: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }));
vi.mock("@/lib/db", () => ({ db: { company: m.company, financialYear: { findMany: m.years } } }));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServiceRole: () => ({ rpc: m.rpc }) }));
vi.mock("@/lib/company-context", () => ({ resolveCompanyForSession: vi.fn() }));
vi.mock("@/lib/tenant-scope", () => ({ requireTenantId: async () => m.tenant }));
vi.mock("@/lib/company-bank-details-store", () => ({ loadCompanyBankDetails: async () => "", loadCompanyBankAccounts: async () => [], saveCompanyBankDetails: async () => {} }));
vi.mock("@/lib/app-settings", () => ({
  COMPANY_LANDLINE_KEY: "company_landline",
  INVOICE_LOGO_KEY: "invoice_logo_url",
  SIDEBAR_LOGO_KEY: "company_sidebar_logo_url",
  getAppSetting: async () => "",
  setAppSetting: m.setting,
}));
vi.mock("@/lib/resolve-invoice-footer", () => ({
  resolveInvoiceFooter: vi.fn(async () => ({ address: "Lahore", phone: "0300", landline: "042", email: "", notes: "" })),
}));
const getMessageTemplateGrants = vi.fn(async (_tenantId: string) => [] as string[]);
vi.mock("@/lib/superadmin/message-template-grants", () => ({
  getMessageTemplateGrants: (tenantId: string) => getMessageTemplateGrants(tenantId),
}));
vi.mock("@/lib/superadmin/document-template-preview", () => ({
  buildCompanyDocumentMessagePreviews: vi.fn(async () => ({
    emailPreviewHtml: "<html></html>",
    emailPreviewSubject: "Subj",
  })),
}));
vi.mock("@/lib/permissions/session-guard", () => ({
  requireSessionPermissions: async () => ({
    user: { id: "user-a", role: "admin", tenantId: m.tenant },
    permissions: { keys: m.keys, isSuperadminBypass: m.bypass },
  }),
  guardPermission: (key: PermissionKey, permissions: Parameters<typeof requirePermission>[1]) => requirePermission(key, permissions),
}));
vi.mock("@/lib/whatsapp/company-connection", () => ({
  loadCompanyWhatsAppView: vi.fn(async () => ({
    canEdit: true,
    managementMode: "admin_managed",
    accountSource: "platform",
    wabaId: "",
    phoneNumberId: "",
    displayPhoneNumber: "",
    hasCredentials: false,
    health: "unknown",
    failureCode: "",
    failureMessage: "",
    lastVerifiedAt: "",
    updatedAt: "",
    platformDisplayPhoneNumber: null,
  })),
}));
import { loadCompanyWorkspace, saveCompanyFinancialYear, setCurrentCompanyFinancialYear } from "./company-workspace";
import { saveCompanySettings } from "./company-settings";

const company = { name: "Seller", ntn: "2248264", address: "Lahore", province: "Punjab" };
const year = { name: "FY 2027-28", startDate: "2027-07-01", endDate: "2028-06-30", makeCurrent: true };
beforeEach(() => {
  vi.resetAllMocks(); m.keys = new Set(); m.bypass = false; m.tenant = "tenant-a";
  m.company.findFirst.mockResolvedValue({ id: "company-a", tenantId: "tenant-a", ...company });
  m.years.mockResolvedValue([{ ...year, id: "fy-a", tenantId: "tenant-a", isCurrent: true }]);
  m.rpc.mockResolvedValue({ data: { id: "fy-a", ...year, tenantId: "tenant-a", isCurrent: true }, error: null });
});
describe("company workspace server boundaries", () => {
  it("allows documents-only access without exposing company fields or financial years", async () => {
    m.keys.add("settings.documents.view");
    expect(await loadCompanyWorkspace()).toMatchObject({
      company: null,
      years: [],
      messageTemplates: null,
      access: { documentsView: true, companyView: false, financialYearView: false },
    });
    expect(m.years).not.toHaveBeenCalled();
  });
  it("allows financial-year-only read access, but rejects a write without update permission", async () => {
    m.keys.add("settings.financial_year.view");
    expect(await loadCompanyWorkspace()).toMatchObject({ company: null, years: [expect.objectContaining({ id: "fy-a" })] });
    expect(await saveCompanyFinancialYear(year)).toMatchObject({ ok: false });
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("requires both view and update for company mutation", async () => {
    m.keys.add("settings.company.update");
    expect(await saveCompanySettings(company)).toMatchObject({ ok: false });
    expect(m.company.update).not.toHaveBeenCalled();
  });
  it("returns field errors and failed writes without acknowledging success", async () => {
    m.keys = new Set(["settings.company.view", "settings.company.update"]);
    expect(await saveCompanySettings({ ...company, name: "", email: "invalid" })).toMatchObject({ ok: false, fieldErrors: { name: expect.any(String), email: expect.any(String) } });
    m.company.update.mockRejectedValueOnce(new Error("Database unavailable"));
    expect(await saveCompanySettings(company)).toMatchObject({ ok: false, message: expect.stringContaining("changes are still here") });
    expect(m.revalidate).not.toHaveBeenCalled();
    expect(await saveCompanySettings(company)).toEqual({ ok: true });
  });
  it("derives the acting company for every financial-year RPC and rejects invalid dates before writing", async () => {
    m.bypass = true; m.tenant = "acting-company";
    expect(await saveCompanyFinancialYear({ ...year, startDate: "2027-02-30" })).toMatchObject({ ok: false, fieldErrors: { startDate: expect.any(String) } });
    expect(m.rpc).not.toHaveBeenCalled();
    expect(await saveCompanyFinancialYear(year)).toMatchObject({ ok: true, year: { id: "fy-a" } });
    expect(m.rpc).toHaveBeenCalledWith("save_company_financial_year", expect.objectContaining({ p_tenant_id: "acting-company", p_make_current: true }));
    await setCurrentCompanyFinancialYear("fy-a");
    expect(m.rpc).toHaveBeenCalledWith("set_current_company_financial_year", { p_tenant_id: "acting-company", p_id: "fy-a" });
  });
  it("loads message template previews for the session tenant when company view is allowed", async () => {
    m.keys = new Set(["settings.company.view"]);
    getMessageTemplateGrants.mockResolvedValueOnce(["document-followup"]);
    const data = await loadCompanyWorkspace();
    expect(getMessageTemplateGrants).toHaveBeenCalledWith("tenant-a");
    expect(data.bankAccounts).toEqual([]);
    expect(data.messageTemplates).toMatchObject({
      grants: ["document-followup"],
      emailPreviewHtml: expect.any(String),
    });
  });

  it("returns a structured selection failure without revalidating", async () => {
    m.bypass = true;
    m.rpc.mockResolvedValue({ data: null, error: { message: "Financial year not found in this company." } });
    expect(await setCurrentCompanyFinancialYear("foreign-year")).toMatchObject({ ok: false, message: expect.stringContaining("not found") });
    expect(m.revalidate).not.toHaveBeenCalled();
  });
});
