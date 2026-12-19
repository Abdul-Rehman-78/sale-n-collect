import sampleJson from "@/lib/invoice-templates/inv_fbr_utility_bill/bundle/sample-data.json";
import { UTILITY_BILL_ASSET_BASE } from "@/lib/invoice-templates/utility-bill/manifest";
import { renderUtilityBillHtml } from "@/lib/invoice-templates/utility-bill/render";
import { RENTAL_BILL_ASSET_BASE } from "@/lib/invoice-templates/utility-bill/manifest";
import rentalSampleJson from "@/lib/invoice-templates/inv_fbr_rental_bill/bundle/sample-data.json";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { BACKUP_BILL_ASSET_BASE } from "@/lib/invoice-templates/utility-bill/manifest";
import backupSampleJson from "@/lib/invoice-templates/inv_fbr_backup_generation_bill/bundle/sample-data.json";

/**
 * The bundle's sample invoice (sample-data.json) rendered with the production renderer. Used by
 * super admin template preview. The sample's logo path is made absolute for the app's assets.
 */
export function renderUtilityBillSampleHtml(): string {
  const sample = structuredClone(sampleJson) as unknown as Record<string, unknown>;
  const seller = sample.seller as Record<string, unknown>;
  seller.logoUrl = `${UTILITY_BILL_ASSET_BASE}/logo-lake-city.png`;
  return renderUtilityBillHtml(sample);
}

/** The rental bundle's sample bill rendered with the production renderer (super admin preview). */
export function renderRentalBillSampleHtml(): string {
  const sample = structuredClone(rentalSampleJson) as unknown as Record<string, unknown>;
  const seller = sample.seller as Record<string, unknown>;
  seller.logoUrl = `${RENTAL_BILL_ASSET_BASE}/logo-lake-city.png`;
  return renderUtilityBillHtml(sample, RENTAL_BILL_TEMPLATE_ID);
}

/** The backup generation bill's sample (three copies) rendered with the production renderer (super admin preview). */
export function renderBackupBillSampleHtml(): string {
  const sample = structuredClone(backupSampleJson) as unknown as Record<string, unknown>;
  const seller = sample.seller as Record<string, unknown>;
  seller.logoUrl = `${BACKUP_BILL_ASSET_BASE}/logo-lake-city.png`;
  return renderUtilityBillHtml(sample, BACKUP_BILL_TEMPLATE_ID);
}
