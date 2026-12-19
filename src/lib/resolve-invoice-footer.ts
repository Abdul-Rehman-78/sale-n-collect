import { COMPANY_LANDLINE_KEY, getAppSetting, INVOICE_FOOTER_KEY } from "@/lib/app-settings";
import type { InvoicePrintSettingValues } from "@/lib/invoice-print-setting-values";
import { parseInvoiceFooter, type InvoiceFooter } from "@/lib/print-format-editor";

type CompanyContact = { address?: string | null; email?: string | null; phone?: string | null } | null;

/** Footer for printed invoices: the saved Print Formats footer, or company details until one is saved. */
export async function resolveInvoiceFooter(
  company: CompanyContact,
  values?: Pick<InvoicePrintSettingValues, typeof INVOICE_FOOTER_KEY | typeof COMPANY_LANDLINE_KEY>,
): Promise<InvoiceFooter> {
  const [raw, landline] = values
    ? [values[INVOICE_FOOTER_KEY], values[COMPANY_LANDLINE_KEY]]
    : await Promise.all([getAppSetting(INVOICE_FOOTER_KEY), getAppSetting(COMPANY_LANDLINE_KEY)]);
  const defaults: InvoiceFooter = {
    address: (company?.address || "").trim(),
    email: (company?.email || "").trim(),
    phone: (company?.phone || "").trim(),
    landline: (landline || "").trim(),
    notes: "",
  };
  return parseInvoiceFooter(raw, defaults);
}
