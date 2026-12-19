import "server-only";

import { STANDARD_INVOICE_TEMPLATE_ID, invoiceTemplateManifest, isInvoiceTemplateId } from "@/lib/invoice-templates/registry";
import { isBillTemplateId, utilityBillConfigFrom } from "@/lib/invoice-templates/utility-bill/config";
import { fallbackInvoiceTemplateOption, type InvoiceTemplateOption } from "@/lib/invoice-templates/options";
import { getTenantTemplateMatrix } from "@/lib/templates/service";
import { requireTenantId } from "@/lib/tenant-scope";

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Sale invoice types the signed-in company may create: active invoice templates in the sales
 * module that super admin granted to the company. The standard FBR invoice always comes first.
 */
export async function loadSaleInvoiceTemplateOptions(): Promise<InvoiceTemplateOption[]> {
  const standardFallback = fallbackInvoiceTemplateOption(
    STANDARD_INVOICE_TEMPLATE_ID,
    "Standard FBR Tax Invoice",
    "Standard sales tax invoice with line items.",
  );

  let tenantId: string;
  try {
    tenantId = await requireTenantId("Document");
  } catch {
    return [standardFallback];
  }

  let matrix;
  try {
    matrix = await getTenantTemplateMatrix(tenantId);
  } catch {
    return [standardFallback];
  }

  const granted = matrix.filter(
    (entry) =>
      entry.granted &&
      entry.template.isActive &&
      entry.template.channel === "invoice" &&
      entry.template.module === "sales" &&
      isInvoiceTemplateId(entry.template.id),
  );

  const standard = granted.find((entry) => entry.template.id === STANDARD_INVOICE_TEMPLATE_ID);
  const others = granted
    .filter((entry) => entry.template.id !== STANDARD_INVOICE_TEMPLATE_ID)
    .map((entry): InvoiceTemplateOption => ({
      id: entry.template.id,
      label: entry.template.name,
      description: entry.template.description,
      isDefault: Boolean(entry.isDefault),
      manifest: invoiceTemplateManifest(entry.template.id),
      dueDays: numberOrNull(entry.effectiveDefinition.dueDays),
      lateSurchargePercent: numberOrNull(entry.effectiveDefinition.lateSurchargePercent),
      config: isBillTemplateId(entry.template.id) ? utilityBillConfigFrom(entry.effectiveDefinition, entry.template.id) : null,
    }));

  // The standard invoice is listed only when the company was granted it (an explicit "off" row hides it).
  // The fallback is used only when the grant list could not be loaded at all (see the catch blocks above).
  const options: InvoiceTemplateOption[] = standard
    ? [
        {
          ...standardFallback,
          label: standard.template.name,
          description: standard.template.description,
          isDefault: Boolean(standard.isDefault),
        },
        ...others,
      ]
    : others;
  // With no type flagged as default, the first granted type is the default.
  if (options.length && !options.some((option) => option.isDefault)) {
    options[0] = { ...options[0], isDefault: true };
  }
  return options;
}
