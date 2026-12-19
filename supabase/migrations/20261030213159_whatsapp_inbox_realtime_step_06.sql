-- STEP 6/7 — Read Receipt Trigger
-- Paste this entire file into a NEW Supabase SQL Editor query and click Run.
-- Do not highlight/select only part of a function.
-- This step runs in its own transaction; the seven steps as a whole are not atomic.

BEGIN;

-- 8. Per-user read cursor broadcasts.
CREATE OR REPLACE FUNCTION public.broadcast_whatsapp_inbox_read()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, realtime
AS $$
DECLARE
  phone text;
  unread bigint;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.seq <= OLD.seq THEN
    RETURN NEW;
  END IF;

  SELECT c."phoneNumberId" INTO phone
  FROM public."WhatsAppConversation" c
  WHERE c.id = NEW."conversationId"
    AND c."tenantId" = NEW."tenantId";

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT public.unread_whatsapp_inbox(NEW."tenantId", phone, NEW."userId")
    INTO unread;

  PERFORM realtime.send(
    jsonb_build_object(
      'conversationId', NEW."conversationId",
      'seq', NEW.seq,
      'unread', unread
    ),
    'read.updated',
    format(
      'wa-inbox:%s:%s:user:%s',
      encode(convert_to(NEW."tenantId", 'UTF8'), 'hex'),
      encode(convert_to(phone, 'UTF8'), 'hex'),
      NEW."userId"
    ),
    true
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "WhatsAppInboxRead_broadcast"
ON public."WhatsAppInboxRead";
CREATE TRIGGER "WhatsAppInboxRead_broadcast"
AFTER INSERT OR UPDATE ON public."WhatsAppInboxRead"
FOR EACH ROW EXECUTE FUNCTION public.broadcast_whatsapp_inbox_read();

-- Trigger functions should not be directly called from public clients.
REVOKE ALL ON FUNCTION
  public.broadcast_whatsapp_inbox_message(),
  public.broadcast_whatsapp_inbox_conversation(),
  public.broadcast_whatsapp_inbox_attachment(),
  public.broadcast_whatsapp_inbox_read()
FROM PUBLIC, anon, authenticated;

COMMIT;
