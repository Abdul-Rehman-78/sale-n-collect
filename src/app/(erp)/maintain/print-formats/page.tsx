import { resolveCompanyForSession } from "@/lib/company-context";
import { resolveInvoiceFooter } from "@/lib/resolve-invoice-footer";
import { resolveGlobalInvoicePrintDefaults } from "@/lib/resolve-invoice-print-settings";
import { buildDemoInvoicePreview } from "@/lib/print-format-demo";
import { listPrintFormatTemplates } from "@/actions/print-formats";
import { getDefaultPrintTemplateId } from "@/lib/invoice-print-template-store";
import { PrintFormatsSettings } from "@/components/print-formats-settings";
import { UtilityBillSettingsForm } from "@/components/print-formats/utility-bill-settings-form";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { loadUtilityBillConfig } from "@/lib/invoice-templates/utility-bill/server";
import { utilityBillSettingsInputFrom } from "@/lib/invoice-templates/utility-bill/settings";
import { PLATFORM_TENANT, currentTenantId } from "@/lib/tenant-scope";
import { resolveEffectiveTemplate, resolveTemplateGrants } from "@/lib/templates/service";
import { InvoiceTypeTabs } from "@/components/print-formats/invoice-type-tabs";
import { loadSaleInvoiceTemplateOptions } from "@/lib/invoice-templates/options.server";
import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";

export default async function PrintFormatsPage() {
  const [company, globalDefaults, templates, defaultTemplateId, tenantId] = await Promise.all([
    resolveCompanyForSession(),
    resolveGlobalInvoicePrintDefaults(),
    listPrintFormatTemplates(),
    getDefaultPrintTemplateId(),
    currentTenantId(),
  ]);
  const { logoUrl, logoPosition, logoSize, fbrAlign, printOptions, notesLabel } = globalDefaults;
  // Bill settings appear only when super admin has granted the bill to this company. The electricity bill is retired.
  const hasCompanyTenant = Boolean(tenantId && tenantId !== PLATFORM_TENANT);
  const [grants, preview, footer, invoiceTypes] = await Promise.all([
    hasCompanyTenant
      ? resolveTemplateGrants(tenantId!, [RENTAL_BILL_TEMPLATE_ID, BACKUP_BILL_TEMPLATE_ID])
      : Promise.resolve({} as Record<string, boolean>),
    buildDemoInvoicePreview(company),
    resolveInvoiceFooter(company),
    hasCompanyTenant ? loadSaleInvoiceTemplateOptions() : Promise.resolve([]),
  ]);
  const rentalGranted = Boolean(grants[RENTAL_BILL_TEMPLATE_ID]);
  const backupGranted = Boolean(grants[BACKUP_BILL_TEMPLATE_ID]);
  async function loadBill(templateId: string) {
    if (!tenantId) return null;
    const [config, resolved] = await Promise.all([
      loadUtilityBillConfig(tenantId, templateId),
      resolveEffectiveTemplate(tenantId, templateId),
    ]);
    return { config, hasOverride: Boolean(resolved?.hasOverride) };
  }
  const rental = rentalGranted ? await loadBill(RENTAL_BILL_TEMPLATE_ID) : null;
  const backup = backupGranted ? await loadBill(BACKUP_BILL_TEMPLATE_ID) : null;
  const standardLabel = invoiceTypes.find((type) => type.id === STANDARD_INVOICE_TEMPLATE_ID)?.label ?? "Standard FBR Tax Invoice";
  const rentalLabel = invoiceTypes.find((type) => type.id === RENTAL_BILL_TEMPLATE_ID)?.label ?? "Monthly Rental Bill";
  const backupLabel = invoiceTypes.find((type) => type.id === BACKUP_BILL_TEMPLATE_ID)?.label ?? "Backup Generation Bill";
  const companyForBill = {
    name: company?.name ?? "",
    ntn: company?.ntn ?? "",
    strn: company?.strn ?? "",
    address: company?.address ?? "",
    province: company?.province ?? "",
  };

  const standardEditor = (
      <PrintFormatsSettings
        logoUrl={logoUrl}
        logoPosition={logoPosition}
        logoSize={logoSize}
        fbrAlign={fbrAlign}
        printOptions={printOptions}
        notesLabel={notesLabel}
        templates={templates}
        defaultTemplateId={defaultTemplateId}
        footer={footer}
        preview={{
          doc: preview.doc,
          company: company
            ? {
                name: company.name,
                ntn: company.ntn,
                strn: company.strn,
                address: company.address,
                phone: company.phone,
                logoUrl,
              }
            : {
                name: "Noor Traders (Pvt) Ltd",
                ntn: "1234567-8",
                strn: "3277876123456",
                address: "Plot 14, S.I.T.E., Karachi",
                phone: "021-111-667-667",
                logoUrl,
              },
          seller: preview.seller,
          buyer: preview.buyer,
          locationName: "Main Warehouse",
          lines: preview.lines,
          fbrDemo: preview.fbrDemo,
          logoPosition,
          logoSize,
          fbrAlign,
          notesLabel,
          printOptions,
          printLocale: preview.printLocale,
        }}
      />
  );

  const rentalEditor = rental ? (
    <UtilityBillSettingsForm
      templateId={RENTAL_BILL_TEMPLATE_ID}
      initial={utilityBillSettingsInputFrom(rental.config)}
      hasOverride={rental.hasOverride}
      savedConfig={rental.config}
      company={companyForBill}
    />
  ) : null;

  const backupEditor = backup ? (
    <UtilityBillSettingsForm
      templateId={BACKUP_BILL_TEMPLATE_ID}
      initial={utilityBillSettingsInputFrom(backup.config)}
      hasOverride={backup.hasOverride}
      savedConfig={backup.config}
      company={companyForBill}
    />
  ) : null;

  const tabs = [{ id: STANDARD_INVOICE_TEMPLATE_ID, label: standardLabel }];
  if (rentalEditor) tabs.push({ id: RENTAL_BILL_TEMPLATE_ID, label: rentalLabel });
  if (backupEditor) tabs.push({ id: BACKUP_BILL_TEMPLATE_ID, label: backupLabel });

  return (
    <div>
      <InvoiceTypeTabs
        tabs={tabs}
        panels={{
          [STANDARD_INVOICE_TEMPLATE_ID]: standardEditor,
          [RENTAL_BILL_TEMPLATE_ID]: rentalEditor,
          [BACKUP_BILL_TEMPLATE_ID]: backupEditor,
        }}
      />
    </div>
  );
}
