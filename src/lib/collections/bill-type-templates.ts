/** Which collection invoice structure each bill type uses by default (Sales invoice, Electricity bill, Monthly rental). */

import { STANDARD_INVOICE_TEMPLATE_ID } from "@/lib/invoice-templates/registry";
import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID, UTILITY_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";

export const BILL_TYPE_TEMPLATES_KEY = "collections_bill_type_templates_v1";

/** Bill type id (invoice template id of the source document) -> collection invoice structure id. */
export type BillTypeTemplateDefaults = Record<string, string>;

/** AppSetting key holding the ids of built-in structures an admin removed from this company's list. */
export const REMOVED_TEMPLATES_KEY = "collections_removed_templates_v1";

export function parseRemovedTemplates(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 80);
  } catch {
    return [];
  }
}

/** Reads the stored JSON, keeping only string pairs of a sensible length. */
export function parseBillTypeTemplates(raw: string | null | undefined): BillTypeTemplateDefaults {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const out: BillTypeTemplateDefaults = {};
    for (const [key, id] of Object.entries(value)) {
      if (typeof id === "string" && id.trim() && key.length <= 80 && id.length <= 80) out[key] = id.trim();
    }
    return out;
  } catch {
    return {};
  }
}

/** Out-of-the-box layout per bill type, used for every company until an admin picks another one. */
export const BUILTIN_BILL_TYPE_TEMPLATES: BillTypeTemplateDefaults = {
  [STANDARD_INVOICE_TEMPLATE_ID]: "standard",
  [UTILITY_BILL_TEMPLATE_ID]: "sales_electricity",
  [RENTAL_BILL_TEMPLATE_ID]: "sales_rental",
  [BACKUP_BILL_TEMPLATE_ID]: "sales_backup",
};

/**
 * Receivables imported from a debtor schedule have no source invoice, so their description names the bill type.
 * Only these exact descriptions count; other receivables without a source invoice stay in the standard group.
 */
export const IMPORTED_RECEIVABLE_BILL_TYPES: Record<string, string> = {
  // The electricity bill is retired, so these receivables are billed on the backup generation bill.
  "Electricity receivable": BACKUP_BILL_TEMPLATE_ID,
  "Rent receivable": RENTAL_BILL_TEMPLATE_ID,
};

/** The structure to preselect for a bill: the company's saved choice, else the built-in match for that bill type, else the company default. */
export function templateForBillType(
  defaults: BillTypeTemplateDefaults,
  billTypeId: string | null | undefined,
  available: { id: string; isDefault: boolean }[],
): string {
  const own = billTypeId ? defaults[billTypeId] : undefined;
  if (own && available.some((template) => template.id === own)) return own;
  const builtin = billTypeId ? BUILTIN_BILL_TYPE_TEMPLATES[billTypeId] : undefined;
  if (builtin && available.some((template) => template.id === builtin)) return builtin;
  return available.find((template) => template.isDefault)?.id ?? available[0]?.id ?? "";
}
