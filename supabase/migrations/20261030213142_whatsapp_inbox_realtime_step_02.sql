-- STEP 2/7 — Broadcast Event Function
-- Paste this entire file into a NEW Supabase SQL Editor query and click Run.
-- Do not highlight/select only part of a function.
-- This step runs in its own transaction; the seven steps as a whole are not atomic.

BEGIN;

-- 4. Internal event broadcaster; callable only by the backend service role.
CREATE OR REPLACE FUNCTION public.broadcast_whatsapp_inbox_event(
  p_tenant text, p_phone text, p_event text, p_payload jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, realtime
AS $$
BEGIN
  PERFORM realtime.send(
    p_payload,
    p_event,
    format(
      'wa-inbox:%s:%s:messages',
      encode(convert_to(p_tenant, 'UTF8'), 'hex'),
      encode(convert_to(p_phone, 'UTF8'), 'hex')
    ),
    true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_whatsapp_inbox_event(text,text,text,jsonb)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.broadcast_whatsapp_inbox_event(text,text,text,jsonb)
TO service_role;

COMMIT;
