-- STEP 4/7 — Conversation Trigger
-- Paste this entire file into a NEW Supabase SQL Editor query and click Run.
-- Do not highlight/select only part of a function.
-- This step runs in its own transaction; the seven steps as a whole are not atomic.

BEGIN;

-- 6. Broadcast conversation updates.
CREATE OR REPLACE FUNCTION public.broadcast_whatsapp_inbox_conversation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN
    RETURN NEW;
  END IF;

  PERFORM public.broadcast_whatsapp_inbox_event(
    NEW."tenantId",
    NEW."phoneNumberId",
    'conversation.updated',
    jsonb_build_object('conversation', to_jsonb(NEW))
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "WhatsAppConversation_broadcast"
ON public."WhatsAppConversation";
CREATE TRIGGER "WhatsAppConversation_broadcast"
AFTER INSERT OR UPDATE ON public."WhatsAppConversation"
FOR EACH ROW EXECUTE FUNCTION public.broadcast_whatsapp_inbox_conversation();

COMMIT;
