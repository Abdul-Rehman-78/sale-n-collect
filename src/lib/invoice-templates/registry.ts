import type { InvoiceTemplateManifest } from "@/lib/invoice-templates/fields";
import { BACKUP_BILL_MANIFEST, RENTAL_BILL_MANIFEST, UTILITY_BILL_MANIFEST } from "@/lib/invoice-templates/utility-bill/manifest";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";

export const STANDARD_INVOICE_TEMPLATE_ID = "inv_fbr_tax_standard";
export { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID };

/**
 * Input manifests for invoice templates that need extra fields at creation time. The standard
 * invoice has no extra inputs. The bill manifests come from their template bundles.
 */
export const INVOICE_TEMPLATE_MANIFESTS: Record<string, InvoiceTemplateManifest> = {
  [UTILITY_BILL_TEMPLATE_ID]: UTILITY_BILL_MANIFEST,
  [RENTAL_BILL_TEMPLATE_ID]: RENTAL_BILL_MANIFEST,
  [BACKUP_BILL_TEMPLATE_ID]: BACKUP_BILL_MANIFEST,
};

export function isInvoiceTemplateId(id: string): boolean {
  return id === STANDARD_INVOICE_TEMPLATE_ID || id in INVOICE_TEMPLATE_MANIFESTS;
}

/** Manifest for a template, or null for the standard invoice (no extra inputs) and unknown ids. */
export function invoiceTemplateManifest(id: string): InvoiceTemplateManifest | null {
  return INVOICE_TEMPLATE_MANIFESTS[id] ?? null;
}
