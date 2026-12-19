import "server-only";

import { resolveTemplateGrants } from "@/lib/templates/service";
import { WHATSAPP_NOTICE_CATALOG_IDS } from "@/lib/collections/whatsapp-billing/render";

/**
 * Whether each WhatsApp notice is granted to the company (superadmin central template grants).
 * Keyed by notice name, e.g. "Friendly reminder", "Invoice PDF", "Document notice".
 */
export async function loadWhatsAppNoticeGrants(tenantId: string): Promise<Record<string, boolean>> {
  const grants = await resolveTemplateGrants(tenantId, Object.values(WHATSAPP_NOTICE_CATALOG_IDS));
  return Object.fromEntries(
    Object.entries(WHATSAPP_NOTICE_CATALOG_IDS).map(([name, catalogId]) => [name, Boolean(grants[catalogId])]),
  );
}
