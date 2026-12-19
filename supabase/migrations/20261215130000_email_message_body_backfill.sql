BEGIN;

-- One-time backfill: platform-route customer mail sent before EmailMessage kept bodies. DocumentEmailLog
-- stored the sent HTML/text and links back through emailMessageId. Idempotent: only rows still empty.
UPDATE public."EmailMessage" m
SET "bodyHtml" = COALESCE(d."bodyHtml", ''),
    "bodyText" = COALESCE(d."bodyText", '')
FROM public."DocumentEmailLog" d
WHERE d."emailMessageId" = m.id
  AND m."bodyHtml" = ''
  AND m."usedPlatformFallback"
  AND m.direction = 'outbound'
  AND m.lane IN ('manual', 'automation')
  AND COALESCE(d."bodyHtml", '') <> '';

COMMIT;
