-- Hide WhatsApp inbox conversations that have no messages.
-- start() creates a WhatsAppConversation row when staff open "New conversation",
-- before any message exists. Those empty rows should not appear in the inbox list;
-- a row shows once it has at least one message (inbound or outbound).
-- The filter lives in the scoped CTE so unread totals, paging and hasMore all agree.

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
    WHERE c."tenantId" = p_tenant
      AND c."phoneNumberId" = p_phone
      AND EXISTS (
        SELECT 1
        FROM public."WhatsAppInboxMessage" any_message
        WHERE any_message."tenantId" = p_tenant
          AND any_message."phoneNumberId" = p_phone
          AND any_message."conversationId" = c.id
      )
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

NOTIFY pgrst, 'reload schema';
