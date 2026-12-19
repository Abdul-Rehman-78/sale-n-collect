-- Evaluate the topic accessor once per policy evaluation instead of for every row.
DROP POLICY IF EXISTS "whatsapp inbox private broadcasts" ON realtime.messages;
CREATE POLICY "whatsapp inbox private broadcasts"
  ON realtime.messages
  FOR SELECT
  TO whatsapp_inbox_realtime
  USING (
    extension = 'broadcast'
    AND (SELECT auth.jwt() ->> 'role') = 'whatsapp_inbox_realtime'
    AND (SELECT auth.jwt() ->> 'inbox_can_view') = 'true'
    AND (SELECT realtime.topic()) LIKE
      'wa-inbox:' || (SELECT auth.jwt() ->> 'inbox_tenant_topic') || ':' ||
      (SELECT auth.jwt() ->> 'inbox_phone_topic') || ':%'
  );
