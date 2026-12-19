-- Atomic activation of one company send route (email control center).
-- Inside one transaction: locks the tenant's send-capable rows plus the target,
-- deactivates every other send-capable route of the tenant, then activates the
-- target. Raises when the target is missing or its health is not 'ready'.
-- Idempotent: CREATE OR REPLACE, and GRANT/REVOKE may be re-run safely.

CREATE OR REPLACE FUNCTION public.email_activate_send_route(p_tenant text, p_connection_key text)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_health text;
BEGIN
  IF p_tenant IS NULL OR btrim(p_tenant) = '' THEN
    RAISE EXCEPTION 'tenant is required' USING ERRCODE = '22023';
  END IF;

  -- Lock in connectionKey order so two concurrent activations cannot deadlock.
  PERFORM 1
  FROM public."EmailConnectionState"
  WHERE "tenantId" = p_tenant
    AND ('send' = ANY (capabilities) OR "connectionKey" = p_connection_key)
  ORDER BY "connectionKey"
  FOR UPDATE;

  SELECT health INTO v_health
  FROM public."EmailConnectionState"
  WHERE "tenantId" = p_tenant
    AND "connectionKey" = p_connection_key;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'email connection % not found for tenant %', p_connection_key, p_tenant
      USING ERRCODE = 'P0002';
  END IF;

  IF v_health IS DISTINCT FROM 'ready' THEN
    RAISE EXCEPTION 'email connection % is not ready (health: %)',
      p_connection_key, coalesce(v_health, 'unknown')
      USING ERRCODE = '55000';
  END IF;

  UPDATE public."EmailConnectionState"
  SET active = false,
      "updatedAt" = now()
  WHERE "tenantId" = p_tenant
    AND "connectionKey" <> p_connection_key
    AND 'send' = ANY (capabilities);

  UPDATE public."EmailConnectionState"
  SET active = true,
      "updatedAt" = now()
  WHERE "tenantId" = p_tenant
    AND "connectionKey" = p_connection_key;
END;
$$;

REVOKE ALL ON FUNCTION public.email_activate_send_route(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.email_activate_send_route(text, text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.email_activate_send_route(text, text) TO service_role;

COMMENT ON FUNCTION public.email_activate_send_route(text, text) IS
  'Activates one ready send route for a tenant and deactivates the others, in one transaction. Service role only.';

-- Rollback (run manually if this migration must be reverted):
-- DROP FUNCTION IF EXISTS public.email_activate_send_route(text, text);
