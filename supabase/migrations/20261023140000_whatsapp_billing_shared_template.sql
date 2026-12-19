-- Friendly reminder, Final notice, and Overdue notice all send erp_party_document.
-- The Meta template name is no longer unique per company.

DROP INDEX IF EXISTS public."WhatsAppBillingTemplate_meta";

CREATE INDEX IF NOT EXISTS "WhatsAppBillingTemplate_meta"
  ON public."WhatsAppBillingTemplate" ("tenantId", "metaTemplateName");
