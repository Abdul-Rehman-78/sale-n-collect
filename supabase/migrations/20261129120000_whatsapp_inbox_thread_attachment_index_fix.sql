-- Use UUID index lookup on WhatsAppInboxAttachment(id) inside whatsapp_inbox_thread
-- instead of casting a.id::text (which prevented index usage).
BEGIN;

CREATE OR REPLACE FUNCTION public.whatsapp_inbox_thread(
  p_tenant text,
  p_phone text,
  p_conversation uuid,
  p_before bigint DEFAULT 0,
  p_take integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH conversation AS MATERIALIZED (
    SELECT c.*
    FROM public."WhatsAppConversation" c
    WHERE c.id = p_conversation
      AND c."tenantId" = p_tenant
      AND c."phoneNumberId" = p_phone
  ),
  page AS MATERIALIZED (
    SELECT m.*
    FROM public."WhatsAppInboxMessage" m
    WHERE m."tenantId" = p_tenant
      AND m."phoneNumberId" = p_phone
      AND m."conversationId" = p_conversation
      AND (coalesce(p_before, 0) <= 0 OR m.seq < p_before)
    ORDER BY m.seq DESC
    LIMIT least(100, greatest(1, coalesce(p_take, 50))) + 1
  ),
  visible AS MATERIALIZED (
    SELECT * FROM page
    ORDER BY seq DESC
    LIMIT least(100, greatest(1, coalesce(p_take, 50)))
  ),
  attachment_ids AS MATERIALIZED (
    SELECT DISTINCT (v.payload->>'attachmentId')::uuid AS id
    FROM visible v
    WHERE v.payload->>'attachmentId' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  )
  SELECT jsonb_build_object(
    'conversation', (SELECT to_jsonb(c) || jsonb_build_object('unread', 0) FROM conversation c),
    'messages', coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.seq) FROM visible v), '[]'::jsonb),
    'hasMore', (SELECT count(*) > least(100, greatest(1, coalesce(p_take, 50))) FROM page),
    'attachments', coalesce((
      SELECT jsonb_object_agg(a.id::text, jsonb_build_object(
        'id', a.id, 'mime', a.mime, 'filename', a.filename,
        'state', a.state, 'storagePath', a."storagePath",
        'extractionStatus', a."extractionStatus",
        'extraction', a.extraction
      ))
      FROM public."WhatsAppInboxAttachment" a
      WHERE a.id IN (SELECT id FROM attachment_ids)
        AND a."tenantId" = p_tenant
        AND a."phoneNumberId" = p_phone
    ), '{}'::jsonb),
    'paymentReceipts', coalesce((
      SELECT jsonb_agg(to_jsonb(pr) ORDER BY pr."createdAt" DESC)
      FROM public."WhatsAppPaymentReceipt" pr
      WHERE pr."tenantId" = p_tenant
        AND pr."conversationId" = p_conversation
        AND pr."messageId" IN (SELECT v.id FROM visible v)
    ), '[]'::jsonb)
  )
  FROM conversation;
$$;

REVOKE ALL ON FUNCTION public.whatsapp_inbox_thread(text,text,uuid,bigint,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_inbox_thread(text,text,uuid,bigint,integer)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
