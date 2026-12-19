-- Lock org permission and invitation tables to the service role.
--
-- 20261006140200_org_permissions.sql granted ALL to anon, authenticated and service_role
-- with USING (true). Anyone holding the public anon key could read company permission
-- policies and create UserInvitation rows (including admin invitations) directly through
-- PostgREST. All app reads and writes go through the server, which uses the service-role
-- key (src/lib/supabase/server.ts), so anon and authenticated need no access.

REVOKE ALL ON TABLE "OrgPermissionPolicy" FROM anon, authenticated;
REVOKE ALL ON TABLE "UserPermissionAssignment" FROM anon, authenticated;
REVOKE ALL ON TABLE "UserInvitation" FROM anon, authenticated;

DROP POLICY IF EXISTS "org_permission_policy_all" ON "OrgPermissionPolicy";
CREATE POLICY "org_permission_policy_service_role"
  ON "OrgPermissionPolicy"
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "user_permission_assignment_all" ON "UserPermissionAssignment";
CREATE POLICY "user_permission_assignment_service_role"
  ON "UserPermissionAssignment"
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "user_invitation_all" ON "UserInvitation";
CREATE POLICY "user_invitation_service_role"
  ON "UserInvitation"
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
