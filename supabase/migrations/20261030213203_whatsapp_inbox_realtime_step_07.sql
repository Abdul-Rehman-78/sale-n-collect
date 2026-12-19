-- STEP 7/7 — Read Cursor Rpc
-- Paste this entire file into a NEW Supabase SQL Editor query and click Run.
-- Do not highlight/select only part of a function.
-- This step runs in its own transaction; the seven steps as a whole are not atomic.

BEGIN;

-- 9. Advance a user's read position, bounded by the last message sequence.
CREATE OR REPLACE FUNCTION public.read_whatsapp_inbox(
  p_tenant text,
  p_conversation uuid,
  p_user text,
  p_seq bigint
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public."WhatsAppInboxRead"("tenantId", "conversationId", "userId", seq)
  SELECT p_tenant, p_conversation, p_user, least(p_seq, coalesce(max(seq), 0))
  FROM public."WhatsAppInboxMessage"
  WHERE "tenantId" = p_tenant
    AND "conversationId" = p_conversation
  ON CONFLICT ("conversationId", "userId") DO UPDATE
  SET seq = greatest(public."WhatsAppInboxRead".seq, excluded.seq)
  WHERE excluded.seq > public."WhatsAppInboxRead".seq;
$$;

-- IMPORTANT: read_whatsapp_inbox trusts caller-supplied tenant/user IDs.
-- Restrict it to your trusted server role until it validates the authenticated
-- caller's tenant and user identity itself.
REVOKE ALL ON FUNCTION public.read_whatsapp_inbox(text,uuid,text,bigint)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.read_whatsapp_inbox(text,uuid,text,bigint)
TO service_role;

COMMIT;
