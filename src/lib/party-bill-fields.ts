import { BACKUP_BILL_TEMPLATE_ID, RENTAL_BILL_TEMPLATE_ID } from "@/lib/invoice-templates/utility-bill/config";
import { resolveTemplateGrants } from "@/lib/templates/service";
import { PLATFORM_TENANT } from "@/lib/tenant-scope";

/**
 * Whether a company's client records carry the bill fields (contact person, monthly rent, property no.,
 * meter no./phase, email, CC columns). True when the company has the Monthly Rental bill or the
 * Backup Generation bill granted. The platform tenant never does.
 */
export async function isPartyBillFieldsGranted(tenantId: string | null | undefined): Promise<boolean> {
  if (!tenantId || tenantId === PLATFORM_TENANT) return false;
  const grants = await resolveTemplateGrants(tenantId, [RENTAL_BILL_TEMPLATE_ID, BACKUP_BILL_TEMPLATE_ID]);
  return Boolean(grants[RENTAL_BILL_TEMPLATE_ID] || grants[BACKUP_BILL_TEMPLATE_ID]);
}
