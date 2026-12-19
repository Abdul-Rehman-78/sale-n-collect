BEGIN;

-- Outbound customer mail (manual and automation lanes) keeps its body on the transport ledger so a company
-- that sends through JadeedX-managed email can read what it sent in Email Inbox (read-only, like the shared
-- WhatsApp number). System-lane mail (OTP, password, invitations) never stores a body.
-- attachments holds metadata only: [{ "filename": text, "contentType": text, "size": int }]. No file bytes.
ALTER TABLE public."EmailMessage"
  ADD COLUMN IF NOT EXISTS "bodyHtml" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "bodyText" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "attachments" jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Platform-email list per company, newest first.
CREATE INDEX IF NOT EXISTS email_message_platform_sent_idx
  ON public."EmailMessage" ("tenantId", "createdAt" DESC, id DESC)
  WHERE direction = 'outbound'
    AND "usedPlatformFallback"
    AND lane IN ('manual', 'automation');

NOTIFY pgrst, 'reload schema';

COMMIT;

-- Rollback:
-- DROP INDEX IF EXISTS public.email_message_platform_sent_idx;
-- ALTER TABLE public."EmailMessage" DROP COLUMN IF EXISTS "attachments";
-- ALTER TABLE public."EmailMessage" DROP COLUMN IF EXISTS "bodyText";
-- ALTER TABLE public."EmailMessage" DROP COLUMN IF EXISTS "bodyHtml";
