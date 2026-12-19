-- One row per notice name per company. Concurrent first visits were inserting
-- a second Friendly reminder / Overdue notice / Final notice set.
-- Meta template name stays non-unique so the three notices can share erp_party_document.

DELETE FROM public."WhatsAppBillingTemplate" AS extra
USING public."WhatsAppBillingTemplate" AS kept
WHERE extra."tenantId" = kept."tenantId"
  AND extra.name = kept.name
  AND extra."createdAt" > kept."createdAt";

DELETE FROM public."WhatsAppBillingTemplate" AS extra
USING public."WhatsAppBillingTemplate" AS kept
WHERE extra."tenantId" = kept."tenantId"
  AND extra.name = kept.name
  AND extra.id > kept.id;

CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppBillingTemplate_tenant_name"
  ON public."WhatsAppBillingTemplate" ("tenantId", "name");
