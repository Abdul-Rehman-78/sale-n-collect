-- STEP 5/7 — Attachment Trigger
-- Paste this entire file into a NEW Supabase SQL Editor query and click Run.
-- Do not highlight/select only part of a function.
-- This step runs in its own transaction; the seven steps as a whole are not atomic.

BEGIN;

-- 7. Broadcast attachment status changes.
CREATE OR REPLACE FUNCTION public.broadcast_whatsapp_inbox_attachment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m record;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.state IS NOT DISTINCT FROM OLD.state
     AND NEW.size IS NOT DISTINCT FROM OLD.size
  THEN
    RETURN NEW;
  END IF;

  SELECT "tenantId", "phoneNumberId", "conversationId"
    INTO m
  FROM public."WhatsAppInboxMessage"
  WHERE payload->>'attachmentId' = NEW.id::text
  ORDER BY seq DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  PERFORM public.broadcast_whatsapp_inbox_event(
    m."tenantId",
    m."phoneNumberId",
    'attachment.updated',
    jsonb_build_object(
      'id', NEW.id,
      'state', NEW.state,
      'conversationId', m."conversationId"
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "WhatsAppInboxAttachment_broadcast"
ON public."WhatsAppInboxAttachment";
CREATE TRIGGER "WhatsAppInboxAttachment_broadcast"
AFTER INSERT OR UPDATE ON public."WhatsAppInboxAttachment"
FOR EACH ROW EXECUTE FUNCTION public.broadcast_whatsapp_inbox_attachment();

COMMIT;
