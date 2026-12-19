-- Flag a WhatsApp inbox conversation whose number Meta reports as unreachable (error 131026:
-- not on WhatsApp, old app version, or latest terms not accepted). The inbox shows a "Not on WhatsApp"
-- badge so staff stop messaging a number that can never receive anything.
--
-- Cleared automatically as soon as the number proves reachable: an inbound message from it, or an
-- outbound message to it reaching delivered / read.

ALTER TABLE public."WhatsAppConversation"
  ADD COLUMN IF NOT EXISTS "notOnWhatsAppAt" timestamptz;

-- Marks (creating the conversation row if the failure webhook beats the send being recorded) unless the
-- customer has written to us after the failure, which proves the number is reachable.
CREATE OR REPLACE FUNCTION public.mark_whatsapp_not_on_whatsapp(
  p_tenant text,
  p_phone text,
  p_recipient text,
  p_at timestamptz DEFAULT now()
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF btrim(coalesce(p_recipient, '')) = '' THEN
    RETURN;
  END IF;

  INSERT INTO public."WhatsAppConversation" ("tenantId", "phoneNumberId", recipient, "notOnWhatsAppAt")
  VALUES (p_tenant, p_phone, btrim(p_recipient), p_at)
  ON CONFLICT ("tenantId", "phoneNumberId", recipient) DO UPDATE
    SET "notOnWhatsAppAt" = greatest(coalesce(public."WhatsAppConversation"."notOnWhatsAppAt", p_at), p_at)
    WHERE public."WhatsAppConversation"."lastInboundAt" IS NULL
       OR public."WhatsAppConversation"."lastInboundAt" < p_at;
END
$$;

REVOKE ALL ON FUNCTION public.mark_whatsapp_not_on_whatsapp(text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_whatsapp_not_on_whatsapp(text, text, text, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.clear_whatsapp_not_on_whatsapp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public."WhatsAppConversation"
  SET "notOnWhatsAppAt" = NULL
  WHERE id = NEW."conversationId" AND "notOnWhatsAppAt" IS NOT NULL;
  RETURN NULL;
END
$$;

DROP TRIGGER IF EXISTS "WhatsAppInboxMessage_clear_not_on_whatsapp_in" ON public."WhatsAppInboxMessage";
CREATE TRIGGER "WhatsAppInboxMessage_clear_not_on_whatsapp_in"
  AFTER INSERT ON public."WhatsAppInboxMessage"
  FOR EACH ROW
  WHEN (NEW.direction = 'inbound')
  EXECUTE FUNCTION public.clear_whatsapp_not_on_whatsapp();

DROP TRIGGER IF EXISTS "WhatsAppInboxMessage_clear_not_on_whatsapp_out" ON public."WhatsAppInboxMessage";
CREATE TRIGGER "WhatsAppInboxMessage_clear_not_on_whatsapp_out"
  AFTER UPDATE OF status ON public."WhatsAppInboxMessage"
  FOR EACH ROW
  WHEN (
    NEW.direction = 'outbound'
    AND NEW.status IN ('delivered', 'read')
    AND OLD.status IS DISTINCT FROM NEW.status
  )
  EXECUTE FUNCTION public.clear_whatsapp_not_on_whatsapp();
