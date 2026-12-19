-- STEP 1/7 — Roles Policies And Index
-- Paste this entire file into a NEW Supabase SQL Editor query and click Run.
-- Do not highlight/select only part of a function.
-- This step runs in its own transaction; the seven steps as a whole are not atomic.

BEGIN;

-- 1. Dedicated Realtime JWT role.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'whatsapp_inbox_realtime') THEN
    CREATE ROLE whatsapp_inbox_realtime NOLOGIN NOINHERIT;
  END IF;
END;
$$;

ALTER ROLE whatsapp_inbox_realtime NOLOGIN NOINHERIT;
GRANT whatsapp_inbox_realtime TO authenticator;
GRANT USAGE ON SCHEMA realtime TO whatsapp_inbox_realtime;
GRANT SELECT ON realtime.messages TO whatsapp_inbox_realtime;
-- This revokes direct grants only; privileges granted via PUBLIC need auditing.
REVOKE ALL ON SCHEMA public FROM whatsapp_inbox_realtime;

-- Do NOT use ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY.
-- Supabase already enables RLS, and the table is owned by an internal role.

-- 2. Only allow reading broadcasts for the tenant/phone/user encoded in signed JWT claims.
DROP POLICY IF EXISTS "whatsapp inbox private broadcasts" ON realtime.messages;
CREATE POLICY "whatsapp inbox private broadcasts"
ON realtime.messages
FOR SELECT TO whatsapp_inbox_realtime
USING (
  extension = 'broadcast'
  AND (
    realtime.topic() = format(
      'wa-inbox:%s:%s:messages',
      current_setting('request.jwt.claims', true)::jsonb ->> 'inbox_tenant_topic',
      current_setting('request.jwt.claims', true)::jsonb ->> 'inbox_phone_topic'
    )
    OR realtime.topic() = format(
      'wa-inbox:%s:%s:user:%s',
      current_setting('request.jwt.claims', true)::jsonb ->> 'inbox_tenant_topic',
      current_setting('request.jwt.claims', true)::jsonb ->> 'inbox_phone_topic',
      current_setting('request.jwt.claims', true)::jsonb ->> 'sub'
    )
  )
  AND coalesce(
    (current_setting('request.jwt.claims', true)::jsonb ->> 'inbox_can_view')::boolean,
    false
  )
);

-- 3. Attachment lookup index.
CREATE INDEX IF NOT EXISTS "WhatsAppInboxMessage_attachmentId"
ON public."WhatsAppInboxMessage" ((payload ->> 'attachmentId'))
WHERE payload ? 'attachmentId';

COMMIT;
