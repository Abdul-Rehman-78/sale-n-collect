import manifestJson from "@/lib/invoice-templates/inv_fbr_utility_bill/bundle/template.manifest.json";
import rentalManifestJson from "@/lib/invoice-templates/inv_fbr_rental_bill/bundle/template.manifest.json";
import backupManifestJson from "@/lib/invoice-templates/inv_fbr_backup_generation_bill/bundle/template.manifest.json";
import type { InvoiceTemplateManifest } from "@/lib/invoice-templates/fields";
import {
  BACKUP_BILL_TEMPLATE_ID,
  RENTAL_BILL_TEMPLATE_ID,
  isBackupBillTemplateId,
  isRentalBillTemplateId,
} from "@/lib/invoice-templates/utility-bill/config";

/**
 * The template bundle's manifest (inputs, variables, defaults). The JSON is the source of truth.
 * The buyer's address is printed from the customer record; there is no separate house number.
 */
const bundled = manifestJson as unknown as InvoiceTemplateManifest;

export const UTILITY_BILL_MANIFEST: InvoiceTemplateManifest = {
  ...bundled,
  inputs: bundled.inputs.filter((input) => input.key !== "buyer.houseNo"),
};

/**
 * Monthly rental bill manifest. It has no meter inputs and keeps the optional property number,
 * which is stored on the customer record (party.houseNo).
 */
export const RENTAL_BILL_MANIFEST: InvoiceTemplateManifest = rentalManifestJson as unknown as InvoiceTemplateManifest;

/** Backup generation bill manifest (three copies: customer, bank and office). */
export const BACKUP_BILL_MANIFEST: InvoiceTemplateManifest = backupManifestJson as unknown as InvoiceTemplateManifest;

/** Input manifest for a bill template. */
export function billManifestFor(templateId: string): InvoiceTemplateManifest {
  if (isBackupBillTemplateId(templateId)) return BACKUP_BILL_MANIFEST;
  return isRentalBillTemplateId(templateId) ? RENTAL_BILL_MANIFEST : UTILITY_BILL_MANIFEST;
}

/** Asset folder the template's images are served from. */
export const UTILITY_BILL_ASSET_BASE = "/invoice-templates/inv_fbr_utility_bill/assets";
export const RENTAL_BILL_ASSET_BASE = `/invoice-templates/${RENTAL_BILL_TEMPLATE_ID}/assets`;
export const BACKUP_BILL_ASSET_BASE = `/invoice-templates/${BACKUP_BILL_TEMPLATE_ID}/assets`;

/** Asset folder for a bill template. */
export function billAssetBaseFor(templateId: string): string {
  if (isBackupBillTemplateId(templateId)) return BACKUP_BILL_ASSET_BASE;
  return isRentalBillTemplateId(templateId) ? RENTAL_BILL_ASSET_BASE : UTILITY_BILL_ASSET_BASE;
}
