-- Upgrade WhatsApp inbox search for speed (pg_trgm GIN indexes, deferred unread counts,
-- unified filter RPC) and helpfulness (normalized PK/SA/E.164 phone matching, multi-token
-- matching, linked/phone-matched Party name & houseNo search, and message history search
-- with relevance ranking and matched snippets).

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

-- Normalize user-typed or stored phone strings into international digit form so
-- 0345-4378830, +92 345 4378830, 00923454378830, and 923454378830 all match.
CREATE OR REPLACE FUNCTION public.normalize_whatsapp_search_digits(p_raw text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT CASE
    WHEN d = '' THEN ''
    WHEN left(d, 2) = '00' AND length(d) >= 6 THEN substr(d, 3)
    WHEN left(d, 2) = '03' AND length(d) BETWEEN 4 AND 11 THEN '92' || substr(d, 2)
    WHEN left(d, 2) = '05' AND length(d) BETWEEN 4 AND 10 THEN '966' || substr(d, 2)
    ELSE d
  END
  FROM (SELECT regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g') AS d) s;
$$;

-- Extract searchable text from a WhatsAppInboxMessage JSONB payload.
-- Marked IMMUTABLE so PostgreSQL can index it with GIN pg_trgm.
CREATE OR REPLACE FUNCTION public.whatsapp_message_search_text(p_payload jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT trim(both ' ' FROM concat_ws(' ',
    nullif(p_payload->>'text', ''),
    nullif(p_payload->>'caption', ''),
    nullif(p_payload->>'transcript', ''),
    nullif(p_payload->>'imageSummary', ''),
    nullif(p_payload->'paymentProof'->>'matchedInvoiceNo', ''),
    nullif(p_payload->'paymentProof'->>'transactionRef', ''),
    nullif(p_payload->'paymentProof'->>'bankName', '')
  ));
$$;

-- Trigram indexes on WhatsAppConversation fields.
CREATE INDEX IF NOT EXISTS "WhatsAppConversation_search_profile_gin"
  ON public."WhatsAppConversation" USING gin ("profileName" extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "WhatsAppConversation_search_recipient_gin"
  ON public."WhatsAppConversation" USING gin (recipient extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "WhatsAppConversation_search_preview_gin"
  ON public."WhatsAppConversation" USING gin (preview extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "WhatsAppConversation_party_idx"
  ON public."WhatsAppConversation" ("tenantId", "partyId")
  WHERE "partyId" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "WhatsAppConversation_assigned_idx"
  ON public."WhatsAppConversation" ("tenantId", "phoneNumberId", "assignedTo", "lastMessageAt" DESC);

-- Trigram and normalized-phone indexes on Party so ERP customer names/houses match conversations.
CREATE INDEX IF NOT EXISTS "Party_search_name_gin"
  ON public."Party" USING gin ("name" extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Party_search_house_gin"
  ON public."Party" USING gin ("houseNo" extensions.gin_trgm_ops)
  WHERE "houseNo" <> '';

CREATE INDEX IF NOT EXISTS "Party_tenant_normalized_phone_idx"
  ON public."Party" ("tenantId", public.normalize_whatsapp_search_digits(phone))
  WHERE phone <> '';

-- Trigram index on message text/captions/transcripts/payment proofs for deep history search.
CREATE INDEX IF NOT EXISTS "WhatsAppInboxMessage_search_text_gin"
  ON public."WhatsAppInboxMessage" USING gin (
    (public.whatsapp_message_search_text(payload)) extensions.gin_trgm_ops
  );

-- Drop previous 9-arg overload so PostgREST resolves one unambiguous RPC signature.
DROP FUNCTION IF EXISTS public.list_whatsapp_inbox(text,text,text,text,boolean,integer,timestamptz,uuid,integer);

CREATE OR REPLACE FUNCTION public.list_whatsapp_inbox(
  p_tenant text,
  p_phone text,
  p_user text,
  p_query text DEFAULT '',
  p_unread boolean DEFAULT false,
  p_offset integer DEFAULT 0,
  p_cursor_at timestamptz DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL,
  p_take integer DEFAULT 25,
  p_needs_human boolean DEFAULT false,
  p_assigned text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_take integer := least(100, greatest(1, coalesce(p_take, 25)));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_query text := btrim(coalesce(p_query, ''));
  v_assigned text := coalesce(p_assigned, '');
  v_unread_total bigint;
  v_result jsonb;
  v_tokens text[];
  v_patterns text[];
  v_longest_pattern text;
  v_escaped_query text;
  v_phone_digits text := '';
  v_raw_digits text := '';
BEGIN
  -- Compute inbox-wide unread total once using the partial inbound index.
  SELECT public.unread_whatsapp_inbox(p_tenant, p_phone, p_user) INTO v_unread_total;

  -- Fast path: no search query (browse / unread / needsHuman / assigned).
  IF v_query = '' THEN
    WITH candidates AS (
      SELECT c.*
      FROM public."WhatsAppConversation" c
      LEFT JOIN public."WhatsAppInboxRead" r
        ON r."conversationId" = c.id AND r."userId" = p_user
      WHERE c."tenantId" = p_tenant
        AND c."phoneNumberId" = p_phone
        AND (NOT p_needs_human OR c."needsHuman" = true)
        AND (
          v_assigned = ''
          OR (v_assigned = 'mine' AND c."assignedTo" = p_user)
          OR (v_assigned = 'unassigned' AND c."assignedTo" IS NULL)
        )
        AND (
          p_cursor_at IS NULL OR p_cursor_id IS NULL
          OR c."lastMessageAt" < p_cursor_at
          OR (c."lastMessageAt" = p_cursor_at AND c.id > p_cursor_id)
        )
        AND EXISTS (
          SELECT 1
          FROM public."WhatsAppInboxMessage" any_m
          WHERE any_m."conversationId" = c.id
        )
        AND (
          NOT p_unread
          OR EXISTS (
            SELECT 1
            FROM public."WhatsAppInboxMessage" um
            WHERE um."tenantId" = p_tenant
              AND um."phoneNumberId" = p_phone
              AND um."conversationId" = c.id
              AND um.direction = 'inbound'
              AND um.seq > coalesce(r.seq, 0)
          )
        )
      ORDER BY c."lastMessageAt" DESC, c.id ASC
      OFFSET CASE WHEN p_cursor_at IS NULL OR p_cursor_id IS NULL THEN v_offset ELSE 0 END
      LIMIT v_take + 1
    ),
    visible AS MATERIALIZED (
      SELECT *
      FROM candidates
      ORDER BY "lastMessageAt" DESC, id ASC
      LIMIT v_take
    ),
    hydrated AS (
      SELECT
        v.*,
        coalesce(u.total, 0) AS unread,
        p.name AS "partyName"
      FROM visible v
      LEFT JOIN public."WhatsAppInboxRead" r
        ON r."conversationId" = v.id AND r."userId" = p_user
      LEFT JOIN LATERAL (
        SELECT count(*) AS total
        FROM public."WhatsAppInboxMessage" m
        WHERE m."tenantId" = p_tenant
          AND m."phoneNumberId" = p_phone
          AND m."conversationId" = v.id
          AND m.direction = 'inbound'
          AND m.seq > coalesce(r.seq, 0)
      ) u ON true
      LEFT JOIN LATERAL (
        SELECT pt.name
        FROM public."Party" pt
        WHERE pt."tenantId" = p_tenant
          AND (
            (v."partyId" IS NOT NULL AND pt.id = v."partyId")
            OR (v."partyId" IS NULL AND pt.phone <> '' AND public.normalize_whatsapp_search_digits(pt.phone) = v.recipient)
          )
        ORDER BY CASE WHEN v."partyId" IS NOT NULL AND pt.id = v."partyId" THEN 0 ELSE 1 END
        LIMIT 1
      ) p ON true
    )
    SELECT jsonb_build_object(
      'conversations', coalesce((
        SELECT jsonb_agg(to_jsonb(h) ORDER BY h."lastMessageAt" DESC, h.id ASC) FROM hydrated h
      ), '[]'::jsonb),
      'hasMore', (SELECT count(*) > v_take FROM candidates),
      'unread', coalesce(v_unread_total, 0),
      'nextCursor', (
        SELECT jsonb_build_object('lastMessageAt', v."lastMessageAt", 'id', v.id)
        FROM visible v
        ORDER BY v."lastMessageAt" ASC, v.id DESC
        LIMIT 1
      )
    )
    INTO v_result;

    RETURN v_result;
  END IF;

  -- Search path: tokenize, normalize phone digits, match conversations + Party + message history.
  v_escaped_query := replace(replace(replace(lower(v_query), E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_');

  SELECT array_agg(tok)
  INTO v_tokens
  FROM (
    SELECT lower(tok) AS tok
    FROM regexp_split_to_table(v_query, '\s+') AS tok
    WHERE tok <> ''
    LIMIT 5
  ) t;

  SELECT array_agg('%' || replace(replace(replace(tok, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%')
  INTO v_patterns
  FROM unnest(v_tokens) AS tok;

  SELECT '%' || replace(replace(replace(tok, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%'
  INTO v_longest_pattern
  FROM unnest(v_tokens) AS tok
  ORDER BY length(tok) DESC
  LIMIT 1;

  v_raw_digits := regexp_replace(v_query, '[^0-9]', '', 'g');
  IF v_query ~ '^[0-9+\-\s().]+$' AND length(v_raw_digits) >= 3 THEN
    v_phone_digits := public.normalize_whatsapp_search_digits(v_query);
  END IF;

  WITH matching_parties AS MATERIALIZED (
    SELECT
      pt.id,
      pt.name,
      pt."nameUr",
      pt."houseNo",
      public.normalize_whatsapp_search_digits(pt.phone) AS norm_phone
    FROM public."Party" pt
    WHERE pt."tenantId" = p_tenant
      AND (
        (v_phone_digits <> '' AND pt.phone <> '' AND public.normalize_whatsapp_search_digits(pt.phone) LIKE '%' || v_phone_digits || '%')
        OR (
          (pt.name ILIKE v_longest_pattern ESCAPE E'\\'
           OR pt."nameUr" ILIKE v_longest_pattern ESCAPE E'\\'
           OR (pt."houseNo" <> '' AND pt."houseNo" ILIKE v_longest_pattern ESCAPE E'\\'))
          AND NOT EXISTS (
            SELECT 1
            FROM unnest(v_patterns) AS pat
            WHERE NOT (
              coalesce(pt.name, '') ILIKE pat ESCAPE E'\\'
              OR coalesce(pt."nameUr", '') ILIKE pat ESCAPE E'\\'
              OR coalesce(pt."houseNo", '') ILIKE pat ESCAPE E'\\'
              OR coalesce(pt.phone, '') ILIKE pat ESCAPE E'\\'
            )
          )
        )
      )
    LIMIT 300
  ),
  message_hits AS MATERIALIZED (
    SELECT DISTINCT ON (m."conversationId")
      m."conversationId" AS conversation_id,
      public.whatsapp_message_search_text(m.payload) AS matched_text
    FROM public."WhatsAppInboxMessage" m
    WHERE length(v_query) >= 2
      AND m."tenantId" = p_tenant
      AND m."phoneNumberId" = p_phone
      AND public.whatsapp_message_search_text(m.payload) ILIKE v_longest_pattern ESCAPE E'\\'
      AND NOT EXISTS (
        SELECT 1
        FROM unnest(v_patterns) AS pat
        WHERE NOT (public.whatsapp_message_search_text(m.payload) ILIKE pat ESCAPE E'\\')
      )
    ORDER BY m."conversationId", m.seq DESC
    LIMIT 200
  ),
  matched AS (
    SELECT
      c.*,
      mp.name AS matched_party_name,
      mh.matched_text AS matched_message_text,
      CASE
        WHEN c."profileName" ILIKE v_escaped_query || '%' ESCAPE E'\\'
          OR coalesce(mp.name, '') ILIKE v_escaped_query || '%' ESCAPE E'\\'
          OR (v_phone_digits <> '' AND (c.recipient = v_phone_digits OR c.recipient LIKE v_phone_digits || '%'))
          THEN 1
        WHEN (v_phone_digits <> '' AND c.recipient LIKE '%' || v_phone_digits || '%')
          OR (v_raw_digits <> '' AND length(v_raw_digits) >= 3 AND c.recipient LIKE '%' || v_raw_digits || '%')
          OR mp.id IS NOT NULL
          OR NOT EXISTS (
            SELECT 1 FROM unnest(v_patterns) AS pat
            WHERE NOT (
              c."profileName" ILIKE pat ESCAPE E'\\'
              OR c.recipient ILIKE pat ESCAPE E'\\'
            )
          )
          THEN 2
        WHEN NOT EXISTS (
          SELECT 1 FROM unnest(v_patterns) AS pat
          WHERE NOT (
            c."profileName" ILIKE pat ESCAPE E'\\'
            OR c.recipient ILIKE pat ESCAPE E'\\'
            OR c.preview ILIKE pat ESCAPE E'\\'
          )
        )
          THEN 3
        ELSE 4
      END AS match_rank,
      CASE
        WHEN (v_phone_digits <> '' AND c.recipient LIKE '%' || v_phone_digits || '%')
          OR (v_raw_digits <> '' AND length(v_raw_digits) >= 3 AND c.recipient LIKE '%' || v_raw_digits || '%')
          THEN 'phone'
        WHEN mp.id IS NOT NULL
          OR NOT EXISTS (
            SELECT 1 FROM unnest(v_patterns) AS pat
            WHERE NOT (c."profileName" ILIKE pat ESCAPE E'\\')
          )
          THEN 'name'
        WHEN NOT EXISTS (
          SELECT 1 FROM unnest(v_patterns) AS pat
          WHERE NOT (
            c."profileName" ILIKE pat ESCAPE E'\\'
            OR c.recipient ILIKE pat ESCAPE E'\\'
            OR c.preview ILIKE pat ESCAPE E'\\'
          )
        )
          THEN 'preview'
        ELSE 'message'
      END AS match_source
    FROM public."WhatsAppConversation" c
    LEFT JOIN public."WhatsAppInboxRead" r
      ON r."conversationId" = c.id AND r."userId" = p_user
    LEFT JOIN LATERAL (
      SELECT p.id, p.name
      FROM matching_parties p
      WHERE (c."partyId" IS NOT NULL AND p.id = c."partyId")
         OR (p.norm_phone <> '' AND p.norm_phone = c.recipient)
      ORDER BY CASE WHEN c."partyId" IS NOT NULL AND p.id = c."partyId" THEN 0 ELSE 1 END
      LIMIT 1
    ) mp ON true
    LEFT JOIN message_hits mh
      ON mh.conversation_id = c.id
    WHERE c."tenantId" = p_tenant
      AND c."phoneNumberId" = p_phone
      AND (NOT p_needs_human OR c."needsHuman" = true)
      AND (
        v_assigned = ''
        OR (v_assigned = 'mine' AND c."assignedTo" = p_user)
        OR (v_assigned = 'unassigned' AND c."assignedTo" IS NULL)
      )
      AND EXISTS (
        SELECT 1
        FROM public."WhatsAppInboxMessage" any_m
        WHERE any_m."conversationId" = c.id
      )
      AND (
        NOT p_unread
        OR EXISTS (
          SELECT 1
          FROM public."WhatsAppInboxMessage" um
          WHERE um."tenantId" = p_tenant
            AND um."phoneNumberId" = p_phone
            AND um."conversationId" = c.id
            AND um.direction = 'inbound'
            AND um.seq > coalesce(r.seq, 0)
        )
      )
      AND (
        (v_phone_digits <> '' AND c.recipient LIKE '%' || v_phone_digits || '%')
        OR (v_raw_digits <> '' AND length(v_raw_digits) >= 3 AND c.recipient LIKE '%' || v_raw_digits || '%')
        OR mp.id IS NOT NULL
        OR mh.conversation_id IS NOT NULL
        OR (
          (c."profileName" ILIKE v_longest_pattern ESCAPE E'\\'
           OR c.recipient ILIKE v_longest_pattern ESCAPE E'\\'
           OR c.preview ILIKE v_longest_pattern ESCAPE E'\\')
          AND NOT EXISTS (
            SELECT 1
            FROM unnest(v_patterns) AS pat
            WHERE NOT (
              c."profileName" ILIKE pat ESCAPE E'\\'
              OR c.recipient ILIKE pat ESCAPE E'\\'
              OR c.preview ILIKE pat ESCAPE E'\\'
            )
          )
        )
      )
  ),
  paged AS MATERIALIZED (
    SELECT *
    FROM matched
    ORDER BY match_rank ASC, "lastMessageAt" DESC, id ASC
    OFFSET v_offset
    LIMIT v_take + 1
  ),
  visible AS MATERIALIZED (
    SELECT *
    FROM paged
    ORDER BY match_rank ASC, "lastMessageAt" DESC, id ASC
    LIMIT v_take
  ),
  hydrated AS (
    SELECT
      (to_jsonb(v) - 'matched_party_name' - 'matched_message_text' - 'match_rank' - 'match_source')
        || jsonb_build_object(
          'unread', coalesce(u.total, 0),
          'partyName', coalesce(v.matched_party_name, lp.name),
          'matchedSnippet', CASE WHEN v.match_source = 'message' THEN left(v.matched_message_text, 160) ELSE NULL END,
          'matchSource', v.match_source
        ) AS row_json,
      v.match_rank,
      v."lastMessageAt",
      v.id
    FROM visible v
    LEFT JOIN public."WhatsAppInboxRead" r
      ON r."conversationId" = v.id AND r."userId" = p_user
    LEFT JOIN LATERAL (
      SELECT count(*) AS total
      FROM public."WhatsAppInboxMessage" m
      WHERE m."tenantId" = p_tenant
        AND m."phoneNumberId" = p_phone
        AND m."conversationId" = v.id
        AND m.direction = 'inbound'
        AND m.seq > coalesce(r.seq, 0)
    ) u ON true
    LEFT JOIN LATERAL (
      SELECT pt.name
      FROM public."Party" pt
      WHERE v.matched_party_name IS NULL
        AND pt."tenantId" = p_tenant
        AND (
          (v."partyId" IS NOT NULL AND pt.id = v."partyId")
          OR (v."partyId" IS NULL AND pt.phone <> '' AND public.normalize_whatsapp_search_digits(pt.phone) = v.recipient)
        )
      ORDER BY CASE WHEN v."partyId" IS NOT NULL AND pt.id = v."partyId" THEN 0 ELSE 1 END
      LIMIT 1
    ) lp ON true
  )
  SELECT jsonb_build_object(
    'conversations', coalesce((
      SELECT jsonb_agg(
        h.row_json
        ORDER BY h.match_rank ASC, h."lastMessageAt" DESC, h.id ASC
      )
      FROM hydrated h
    ), '[]'::jsonb),
    'hasMore', (SELECT count(*) > v_take FROM paged),
    'unread', coalesce(v_unread_total, 0),
    'nextCursor', (
      SELECT jsonb_build_object('lastMessageAt', v."lastMessageAt", 'id', v.id)
      FROM visible v
      ORDER BY v.match_rank DESC, v."lastMessageAt" ASC, v.id DESC
      LIMIT 1
    )
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.normalize_whatsapp_search_digits(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_whatsapp_search_digits(text) TO service_role;

REVOKE ALL ON FUNCTION public.whatsapp_message_search_text(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_message_search_text(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.list_whatsapp_inbox(text,text,text,text,boolean,integer,timestamptz,uuid,integer,boolean,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_whatsapp_inbox(text,text,text,text,boolean,integer,timestamptz,uuid,integer,boolean,text)
  TO service_role;

NOTIFY pgrst, 'reload schema';
