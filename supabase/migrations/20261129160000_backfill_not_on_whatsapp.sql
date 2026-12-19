-- Backfill "Not on WhatsApp" from delivery history: flag existing inbox conversations whose number has a
-- billing message that failed with Meta error 131026. Skips numbers that have since proven reachable
-- (customer wrote back, or a later message was delivered / read).
WITH failed AS (
  SELECT b."tenantId",
         regexp_replace(b.phone, '[^0-9]', '', 'g') AS recipient,
         max(b."createdAt") AS failed_at
  FROM public."WhatsAppBillingMessage" b
  WHERE b.status = 'failed' AND b.error ~ '\m131026\M'
  GROUP BY 1, 2
)
UPDATE public."WhatsAppConversation" c
SET "notOnWhatsAppAt" = f.failed_at
FROM failed f
WHERE c."tenantId" = f."tenantId"
  AND c.recipient = f.recipient
  AND c."notOnWhatsAppAt" IS NULL
  AND (c."lastInboundAt" IS NULL OR c."lastInboundAt" < f.failed_at)
  AND NOT EXISTS (
    SELECT 1 FROM public."WhatsAppBillingMessage" ok
    WHERE ok."tenantId" = f."tenantId"
      AND regexp_replace(ok.phone, '[^0-9]', '', 'g') = f.recipient
      AND ok.status IN ('delivered', 'read')
      AND ok."createdAt" > f.failed_at
  )
  AND NOT EXISTS (
    SELECT 1 FROM public."WhatsAppInboxMessage" m
    WHERE m."conversationId" = c.id
      AND m.direction = 'outbound'
      AND m.status IN ('delivered', 'read')
      AND m."createdAt" > f.failed_at
  );
