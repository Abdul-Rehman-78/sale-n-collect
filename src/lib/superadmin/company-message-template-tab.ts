import "server-only";

import { db } from "@/lib/db";
import { COMPANY_LANDLINE_KEY, INVOICE_FOOTER_KEY, INVOICE_LOGO_KEY } from "@/lib/app-settings";
import type { CompanyMessageTemplatePreviews } from "@/lib/company-workspace";
import { parseInvoiceFooter } from "@/lib/print-format-editor";
import {
  COMPANY_PREVIEW_LOGO_SRC,
  buildCompanyDocumentMessagePreviews,
} from "@/lib/superadmin/document-template-preview";
import {
  MESSAGE_TEMPLATE_GRANT_IDS,
  getMessageTemplateGrants,
} from "@/lib/superadmin/message-template-grants";
import { runUnscoped } from "@/lib/tenant-scope";

/**
 * Superadmin company Templates tab: grants plus read-only previews for that tenant.
 * `previewAllTemplates` builds every template's preview, granted or not, so the superadmin can
 * look at a template before granting it. The returned `grants` are always the real grants.
 */
export async function loadSuperadminCompanyMessageTemplateTab(
  tenantId: string,
  options?: { previewAllTemplates?: boolean },
): Promise<{ companyName: string; previews: CompanyMessageTemplatePreviews }> {
  return runUnscoped(() => loadSuperadminCompanyMessageTemplateTabInner(tenantId, options));
}

async function loadSuperadminCompanyMessageTemplateTabInner(
  tenantId: string,
  options?: { previewAllTemplates?: boolean },
): Promise<{ companyName: string; previews: CompanyMessageTemplatePreviews }> {
  const company = await db.company.findFirst({ where: { tenantId } });
  const companyName = company?.name?.trim() || "Company";
  const grants = await getMessageTemplateGrants(tenantId);

  const settingRows = await db.appSetting.findMany({
    where: {
      tenantId,
      key: { in: [COMPANY_LANDLINE_KEY, INVOICE_LOGO_KEY, INVOICE_FOOTER_KEY] },
    },
  });
  const byKey = new Map(settingRows.map((row) => [row.key, row.value]));
  const landline = (byKey.get(COMPANY_LANDLINE_KEY) ?? "").trim();
  const logoDataUrl = byKey.get(INVOICE_LOGO_KEY) ?? null;
  const footerResolved = parseInvoiceFooter(byKey.get(INVOICE_FOOTER_KEY) ?? null, {
    address: (company?.address || "").trim(),
    email: (company?.email || "").trim(),
    phone: (company?.phone || "").trim(),
    landline,
    notes: "",
  });

  const logo = logoDataUrl?.trim() || "";
  const built = await buildCompanyDocumentMessagePreviews(
    {
      name: companyName,
      ntn: company?.ntn || "",
      strn: company?.strn || "",
      address: footerResolved.address,
      province: company?.province || "",
      phone: footerResolved.phone,
      landline: footerResolved.landline,
    },
    options?.previewAllTemplates ? [...MESSAGE_TEMPLATE_GRANT_IDS] : grants,
    logo ? { companyLogoSrc: COMPANY_PREVIEW_LOGO_SRC } : undefined,
  );

  return {
    companyName,
    previews: { grants, companyLogoSrc: logo || null, ...built },
  };
}
