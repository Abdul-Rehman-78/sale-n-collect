-- STEP 3/7 — Message Trigger
-- Paste this entire file into a NEW Supabase SQL Editor query and click Run.
-- Do not highlight/select only part of a function.
-- This step runs in its own transaction; the seven steps as a whole are not atomic.

BEGIN;

-- 5. Broadcast new and updated messages.
CREATE OR REPLACE FUNCTION public.broadcast_whatsapp_inbox_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, realtime
AS $$
DECLARE
  c public."WhatsAppConversation"%ROWTYPE;
  event_name text;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.payload IS NOT DISTINCT FROM OLD.payload
     AND NEW.error IS NOT DISTINCT FROM OLD.error
     AND NEW."providerMessageId" IS NOT DISTINCT FROM OLD."providerMessageId"
  THEN
    RETURN NEW;
  END IF;

  SELECT * INTO c
  FROM public."WhatsAppConversation"
  WHERE id = NEW."conversationId"
    AND "tenantId" = NEW."tenantId";

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  event_name := CASE WHEN TG_OP = 'INSERT'
                     THEN 'message.created'
                     ELSE 'message.updated' END;

  PERFORM public.broadcast_whatsapp_inbox_event(
    NEW."tenantId",
    NEW."phoneNumberId",
    event_name,
    jsonb_build_object(
      'id', NEW.id,
      'seq', NEW.seq,
      'conversationId', NEW."conversationId",
      'direction', NEW.direction,
      'status', NEW.status,
      'payload', NEW.payload,
      'createdAt', NEW."createdAt",
      'error', NEW.error,
      'providerMessageId', NEW."providerMessageId",
      'conversation', jsonb_build_object(
        'id', c.id,
        'recipient', c.recipient,
        'profileName', c."profileName",
        'partyId', c."partyId",
        'lastMessageAt', greatest(c."lastMessageAt", NEW."createdAt"),
        'lastInboundAt', c."lastInboundAt",
        'preview', CASE
          WHEN c."lastMessageAt" <= NEW."createdAt"
          THEN coalesce(NEW.payload->>'text', NEW.payload->>'caption', NEW.payload->>'type')
          ELSE c.preview
        END
      )
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "WhatsAppInboxMessage_broadcast"
ON public."WhatsAppInboxMessage";
CREATE TRIGGER "WhatsAppInboxMessage_broadcast"
AFTER INSERT OR UPDATE ON public."WhatsAppInboxMessage"
FOR EACH ROW EXECUTE FUNCTION public.broadcast_whatsapp_inbox_message();

COMMIT;
