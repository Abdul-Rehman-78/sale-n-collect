-- Store sent email body snapshot for branded manual sends and automation retry.

ALTER TABLE public."DocumentEmailLog"
  ADD COLUMN IF NOT EXISTS "bodyHtml" text,
  ADD COLUMN IF NOT EXISTS "bodyText" text;

-- Rollback:
-- ALTER TABLE public."DocumentEmailLog" DROP COLUMN IF EXISTS "bodyHtml";
-- ALTER TABLE public."DocumentEmailLog" DROP COLUMN IF EXISTS "bodyText";
