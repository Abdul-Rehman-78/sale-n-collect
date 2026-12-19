"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireTenantId } from "@/lib/tenant-scope";
import { COMPANY_LANDLINE_KEY, INVOICE_LOGO_KEY, SIDEBAR_LOGO_KEY, getAppSetting } from "@/lib/app-settings";
import { resolveInvoiceFooter } from "@/lib/resolve-invoice-footer";
import { buildCompanyDocumentMessagePreviews } from "@/lib/superadmin/document-template-preview";
import { getMessageTemplateGrants } from "@/lib/superadmin/message-template-grants";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { requireSessionPermissions, guardPermission } from "@/lib/permissions/session-guard";
import { hasPermission } from "@/lib/permissions/require";
import type { PermissionKey } from "@/lib/permissions/catalog";
import { canViewPath } from "@/lib/permissions/routes";
import type { CompanyWorkspaceData } from "@/lib/company-workspace";
import { loadCompanyWhatsAppView } from "@/lib/whatsapp/company-connection";
import { loadCompanyBankAccounts, loadCompanyBankDetails } from "@/lib/company-bank-details-store";
import { parseSalesFeed, SALES_FEED_KEY } from "@/lib/collections/sales-feed";
import { validateFinancialYear, type FinancialYearInput, type FinancialYearFieldErrors } from "@/lib/financial-years";
import { isSuperadmin } from "@/lib/auth/roles";
import { getCompanyStorageSummary } from "@/lib/storage-quota/server";
import type { FinancialYear } from "@/types/database";

export async function loadCompanyWorkspace(): Promise<CompanyWorkspaceData> {
  const { user, permissions } = await requireSessionPermissions();
  if (!canViewPath("/settings/company", permissions)) throw new Error("You do not have access to this workspace.");
  const can = (key: string) => hasPermission(key as PermissionKey, permissions);
  const storageView = user.role === "admin" || isSuperadmin(user.role);
  const access = {
    companyView: can("settings.company.view"), companyUpdate: can("settings.company.view") && can("settings.company.update"),
    financialYearView: can("settings.financial_year.view"), financialYearUpdate: can("settings.financial_year.view") && can("settings.financial_year.update"),
    documentsView: can("settings.documents.view"), printFormatsView: can("settings.print_formats.view"), fbrView: can("settings.fbr.view"),
    collectionsView: can("collections.settings.view"), collectionsUpdate: can("collections.settings.view") && can("collections.settings.update"),
    storageView,
  };
  const tenantId = await requireTenantId("Company");
  const company = await db.company.findFirst({ where: { tenantId } });
  const [years, landline, sidebarLogo, logoDataUrl, invoiceFooter, templateGrants, whatsapp, bankDetails, bankAccounts, storage] = await Promise.all([
    access.financialYearView ? db.financialYear.findMany({ where: { tenantId }, orderBy: { startDate: "desc" } }) : Promise.resolve([]),
    getAppSetting(COMPANY_LANDLINE_KEY),
    access.companyView ? getAppSetting(SIDEBAR_LOGO_KEY) : Promise.resolve(null),
    access.companyView ? getAppSetting(INVOICE_LOGO_KEY) : Promise.resolve(null),
    access.companyView && company ? resolveInvoiceFooter(company) : Promise.resolve(null),
    access.companyView ? getMessageTemplateGrants(tenantId) : Promise.resolve([]),
    access.companyView ? loadCompanyWhatsAppView(tenantId, user.role) : Promise.resolve(null),
    access.companyView ? loadCompanyBankDetails(tenantId) : Promise.resolve(""),
    access.companyView ? loadCompanyBankAccounts(tenantId) : Promise.resolve([]),
    storageView ? getCompanyStorageSummary(tenantId).catch(() => null) : Promise.resolve(null),
  ]);

  let messageTemplates: CompanyWorkspaceData["messageTemplates"] = null;
  if (access.companyView && company) {
    const footerResolved = invoiceFooter ?? { address: company.address || "", phone: company.phone || "", landline: landline || "", email: "", notes: "" };
    const previews = await buildCompanyDocumentMessagePreviews(
      {
        name: company.name || "",
        ntn: company.ntn || "",
        strn: company.strn || "",
        address: footerResolved.address,
        province: company.province || "",
        phone: footerResolved.phone,
        landline: footerResolved.landline,
        logoDataUrl,
      },
      templateGrants,
    );
    messageTemplates = { grants: templateGrants, ...previews };
  }

  const collectionsFeed = access.collectionsView ? parseSalesFeed(await getAppSetting(SALES_FEED_KEY)) : null;

  return {
    tenantId,
    collectionsFeed,
    companyName: company?.name || "My Company",
    logoUrl: sidebarLogo?.trim() || null,
    company: access.companyView ? {
      name: company?.name || "", ntn: company?.ntn || "", strn: company?.strn || "", address: company?.address || "",
      province: company?.province || "", phone: company?.phone || "", landline: landline || "", email: company?.email || "", bankDetails, posId: company?.posId || "",
    } : null,
    bankAccounts,
    years, access,
    messageTemplates,
    whatsapp,
    storage,
  };
}

export type FinancialYearActionResult = { ok: true; year: FinancialYear } | { ok: false; message: string; fieldErrors?: FinancialYearFieldErrors };

async function financialYearWritePermission() {
  const { permissions } = await requireSessionPermissions();
  guardPermission("settings.financial_year.view" as PermissionKey, permissions);
  guardPermission("settings.financial_year.update" as PermissionKey, permissions);
  return requireTenantId("FinancialYear");
}

function financialYearError(error: unknown) {
  const message = error instanceof Error ? error.message : "Financial year could not be saved.";
  if (/schema cache|function.*not.*exist/i.test(message)) return "Financial-year setup is not available yet. Apply the company workspace migration and try again.";
  return message;
}

export async function saveCompanyFinancialYear(input: FinancialYearInput): Promise<FinancialYearActionResult> {
  try {
    const tenantId = await financialYearWritePermission();
    const validation = validateFinancialYear(input);
    if (!validation.ok) return validation;
    const { data, error } = await getSupabaseServiceRole().rpc("save_company_financial_year", {
      p_tenant_id: tenantId, p_id: input.id || null, p_name: input.name.trim(),
      p_start_date: input.startDate, p_end_date: input.endDate, p_make_current: input.makeCurrent === true,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/settings/company");
    revalidatePath("/reports", "layout");
    return { ok: true, year: data as FinancialYear };
  } catch (error) {
    return { ok: false, message: financialYearError(error) };
  }
}

export async function setCurrentCompanyFinancialYear(id: string): Promise<FinancialYearActionResult> {
  try {
    const tenantId = await financialYearWritePermission();
    if (!id?.trim()) return { ok: false, message: "Select a financial year." };
    const { data, error } = await getSupabaseServiceRole().rpc("set_current_company_financial_year", { p_tenant_id: tenantId, p_id: id });
    if (error) throw new Error(error.message);
    revalidatePath("/settings/company");
    return { ok: true, year: data as FinancialYear };
  } catch (error) {
    return { ok: false, message: financialYearError(error) };
  }
}
