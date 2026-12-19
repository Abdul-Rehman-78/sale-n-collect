-- Reduce inbox RPC round trips and keep hot unread/cursor/media paths indexed.
ALTER TABLE public."WhatsAppInboxAttachment"
  ADD COLUMN IF NOT EXISTS "leaseUntil" timestamptz;

CREATE INDEX IF NOT EXISTS "WhatsAppInboxMessage_unread_scan"
  ON public."WhatsAppInboxMessage" ("tenantId", "phoneNumberId", "conversationId", seq)
  WHERE direction = 'inbound';

CREATE INDEX IF NOT EXISTS "WhatsAppConversation_inbox_cursor"
  ON public."WhatsAppConversation" ("tenantId", "phoneNumberId", "lastMessageAt" DESC, id ASC);

-- Carry the client request ID on broadcasts so optimistic outgoing messages can
-- reconcile exactly even when two messages have the same text.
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
  WHERE id = NEW."conversationId" AND "tenantId" = NEW."tenantId";
  IF NOT FOUND THEN RETURN NEW; END IF;

  event_name := CASE WHEN TG_OP = 'INSERT' THEN 'message.created' ELSE 'message.updated' END;
  PERFORM public.broadcast_whatsapp_inbox_event(
    NEW."tenantId", NEW."phoneNumberId", event_name,
    jsonb_build_object(
      'id', NEW.id, 'seq', NEW.seq, 'conversationId', NEW."conversationId",
      'direction', NEW.direction, 'status', NEW.status, 'payload', NEW.payload,
      'createdAt', NEW."createdAt", 'error', NEW.error,
      'providerMessageId', NEW."providerMessageId", 'requestId', NEW."requestId",
      'conversation', jsonb_build_object(
        'id', c.id, 'recipient', c.recipient, 'profileName', c."profileName",
        'partyId', c."partyId", 'lastMessageAt', greatest(c."lastMessageAt", NEW."createdAt"),
        'lastInboundAt', c."lastInboundAt",
        'preview', CASE WHEN c."lastMessageAt" <= NEW."createdAt"
          THEN coalesce(NEW.payload->>'text', NEW.payload->>'caption', NEW.payload->>'type')
          ELSE c.preview END
      )
    )
  );
  RETURN NEW;
END;
$$;

-- The old six-argument function returns a set of rows. Remove it so PostgREST
-- cannot select a stale overload after the RPC response changes to one object.
DROP FUNCTION IF EXISTS public.list_whatsapp_inbox(text,text,text,text,boolean,integer);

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
  )
  SELECT jsonb_build_object(
    'conversation', (SELECT to_jsonb(c) || jsonb_build_object('unread', 0) FROM conversation c),
    'messages', coalesce((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.seq) FROM visible v), '[]'::jsonb),
    'hasMore', (SELECT count(*) > least(100, greatest(1, coalesce(p_take, 50))) FROM page),
    'attachments', coalesce((
      SELECT jsonb_object_agg(a.id::text, jsonb_build_object(
        'id', a.id, 'mime', a.mime, 'filename', a.filename,
        'state', a.state, 'storagePath', a."storagePath"
      ))
      FROM public."WhatsAppInboxAttachment" a
      WHERE a."tenantId" = p_tenant
        AND a."phoneNumberId" = p_phone
        AND EXISTS (SELECT 1 FROM visible v WHERE v.payload->>'attachmentId' = a.id::text)
    ), '{}'::jsonb)
  )
  FROM conversation;
$$;

REVOKE ALL ON FUNCTION public.whatsapp_inbox_thread(text,text,uuid,bigint,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_inbox_thread(text,text,uuid,bigint,integer)
  TO service_role;

CREATE OR REPLACE FUNCTION public.list_whatsapp_inbox(
  p_tenant text,
  p_phone text,
  p_user text,
  p_query text DEFAULT '',
  p_unread boolean DEFAULT false,
  p_offset integer DEFAULT 0,
  p_cursor_at timestamptz DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL,
  p_take integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH scoped AS MATERIALIZED (
    SELECT
      c.*,
      unread.total AS unread
    FROM public."WhatsAppConversation" c
    LEFT JOIN public."WhatsAppInboxRead" r
      ON r."conversationId" = c.id AND r."userId" = p_user
    CROSS JOIN LATERAL (
      SELECT count(*) AS total
      FROM public."WhatsAppInboxMessage" m
      WHERE m."tenantId" = p_tenant
        AND m."phoneNumberId" = p_phone
        AND m."conversationId" = c.id
        AND m.direction = 'inbound'
        AND m.seq > coalesce(r.seq, 0)
    ) unread
    WHERE c."tenantId" = p_tenant AND c."phoneNumberId" = p_phone
  ),
  filtered AS (
    SELECT *
    FROM scoped
    WHERE (NOT p_unread OR unread > 0)
      AND (
        coalesce(p_query, '') = ''
        OR strpos(lower("profileName" || ' ' || recipient || ' ' || preview), lower(p_query)) > 0
      )
      AND (
        p_cursor_at IS NULL OR p_cursor_id IS NULL
        OR "lastMessageAt" < p_cursor_at
        OR ("lastMessageAt" = p_cursor_at AND id > p_cursor_id)
      )
  ),
  page AS (
    SELECT * FROM filtered
    ORDER BY "lastMessageAt" DESC, id ASC
    OFFSET CASE WHEN p_cursor_at IS NULL OR p_cursor_id IS NULL THEN greatest(0, coalesce(p_offset, 0)) ELSE 0 END
    LIMIT least(100, greatest(1, coalesce(p_take, 25))) + 1
  ),
  visible AS (
    SELECT * FROM page
    ORDER BY "lastMessageAt" DESC, id ASC
    LIMIT least(100, greatest(1, coalesce(p_take, 25)))
  )
  SELECT jsonb_build_object(
    'conversations', coalesce((
      SELECT jsonb_agg(to_jsonb(v) ORDER BY v."lastMessageAt" DESC, v.id ASC) FROM visible v
    ), '[]'::jsonb),
    'hasMore', (SELECT count(*) > least(100, greatest(1, coalesce(p_take, 25))) FROM page),
    'unread', (SELECT coalesce(sum(s.unread), 0) FROM scoped s),
    'nextCursor', (
      SELECT jsonb_build_object('lastMessageAt', v."lastMessageAt", 'id', v.id)
      FROM visible v ORDER BY v."lastMessageAt" ASC, v.id DESC LIMIT 1
    )
  );
$$;

REVOKE ALL ON FUNCTION public.list_whatsapp_inbox(text,text,text,text,boolean,integer,timestamptz,uuid,integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_whatsapp_inbox(text,text,text,text,boolean,integer,timestamptz,uuid,integer)
  TO service_role;

-- Avoid re-evaluating JWT accessors for every private Broadcast row.
DROP POLICY IF EXISTS "whatsapp inbox private broadcasts" ON realtime.messages;
CREATE POLICY "whatsapp inbox private broadcasts"
  ON realtime.messages
  FOR SELECT
  TO whatsapp_inbox_realtime
  USING (
    extension = 'broadcast'
    AND (SELECT auth.jwt() ->> 'role') = 'whatsapp_inbox_realtime'
    AND (SELECT auth.jwt() ->> 'inbox_can_view') = 'true'
    AND realtime.topic() LIKE
      'wa-inbox:' || (SELECT auth.jwt() ->> 'inbox_tenant_topic') || ':' ||
      (SELECT auth.jwt() ->> 'inbox_phone_topic') || ':%'
  );

NOTIFY pgrst, 'reload schema';
