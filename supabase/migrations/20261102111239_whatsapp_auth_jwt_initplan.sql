-- Keep each JWT accessor inside an uncorrelated scalar subquery so Postgres can
-- cache the JWT claims once per statement while evaluating the RLS policy.
DROP POLICY IF EXISTS "whatsapp inbox private broadcasts" ON realtime.messages;
CREATE POLICY "whatsapp inbox private broadcasts"
  ON realtime.messages
  FOR SELECT
  TO whatsapp_inbox_realtime
  USING (
    extension = 'broadcast'
    AND ((SELECT auth.jwt()) ->> 'role') = 'whatsapp_inbox_realtime'
    AND ((SELECT auth.jwt()) ->> 'inbox_can_view') = 'true'
    AND (SELECT realtime.topic()) LIKE
      'wa-inbox:' || ((SELECT auth.jwt()) ->> 'inbox_tenant_topic') || ':' ||
      ((SELECT auth.jwt()) ->> 'inbox_phone_topic') || ':%'
  );
