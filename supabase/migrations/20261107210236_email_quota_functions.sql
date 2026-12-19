-- Email quota functions: reserve, accept, consume, release, and stale-lease expiry.
-- Companion to 20261107131031_email_control_center.sql (tables already exist).
-- Mirrors src/lib/email-center/quota/policy.ts. Keep the decision rules identical:
--   committed   = consumed + reserved, for one lane (split) or both lanes (merged)
--   would_exceed = p_limit IS NOT NULL AND committed + p_units > p_limit
--   off      -> allow, never blocks (usage is still counted)
--   observe  -> would_exceed ? would_block (no hold) : allow (hold)
--   enforce  -> would_exceed ? block (no row, no hold) : allow (hold)
-- "Hold" = the units sit in EmailDailyBucket.reserved. The reservation's meta key
-- holdsReserved records whether it does, so every transition releases exactly what it took.
--
-- Concurrency: every function locks the tenant's EmailQuotaPolicy row FOR UPDATE first.
-- All quota mutations for one tenant are therefore serialized, and bucket and lease locks
-- cannot deadlock against each other.
--
-- Lease: 15 minutes (interval '15 minutes'), matching QUOTA_RESERVATION_LEASE_MS.
-- Stale recovery is lazy: email_quota_reserve expires stale leases before it counts.
-- An accepted reservation that is never consumed past its lease is counted as consumed,
-- because the provider already accepted the message.
--
-- Idempotent: CREATE OR REPLACE and grants are safe to re-run.

-- ---------------------------------------------------------------------------
-- Internal: expire stale leases for one tenant. Returns the number of rows changed.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_quota_expire_stale(
  p_tenant text,
  p_now timestamptz
) RETURNS integer
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
  v_next_state text;
  v_holds boolean;
  v_count integer := 0;
BEGIN
  FOR r IN
    SELECT id, category, lane, units, state, "bucketDayKey", meta
      FROM public."EmailQuotaReservation"
     WHERE "tenantId" = p_tenant
       AND state IN ('active', 'accepted')
       AND "leaseExpiresAt" <= p_now
     ORDER BY "leaseExpiresAt"
       FOR UPDATE
  LOOP
    v_holds := COALESCE((r.meta ->> 'holdsReserved')::boolean, false);
    IF r.state = 'active' THEN
      v_next_state := 'expired';
    ELSE
      v_next_state := 'consumed';
    END IF;

    UPDATE public."EmailDailyBucket"
       SET reserved = CASE WHEN v_holds THEN GREATEST(0, reserved - r.units) ELSE reserved END,
           consumed = CASE WHEN v_next_state = 'consumed' THEN consumed + r.units ELSE consumed END,
           "updatedAt" = p_now
     WHERE "tenantId" = p_tenant
       AND category = r.category
       AND "dayKey" = r."bucketDayKey";

    UPDATE public."EmailQuotaReservation"
       SET state = v_next_state,
           "failureCode" = CASE WHEN v_next_state = 'expired' THEN 'lease_expired' ELSE "failureCode" END,
           meta = meta || jsonb_build_object('holdsReserved', false),
           "updatedAt" = p_now
     WHERE id = r.id;

    INSERT INTO public."EmailQuotaEvent"
      ("tenantId", "reservationId", kind, category, lane, units, state, "failureCode", meta, "occurredAt")
    VALUES
      (p_tenant, r.id, 'expire', r.category, r.lane, r.units, v_next_state,
       CASE WHEN v_next_state = 'expired' THEN 'lease_expired' ELSE '' END,
       jsonb_build_object('fromState', r.state), p_now);

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- ---------------------------------------------------------------------------
-- Reserve one send attempt. Returns jsonb:
--   {"decision":"allow"|"would_block","reservationId":"...","state":"...","replayed":bool}
--   {"decision":"block","reservationId":null,"reason":"EMAIL_QUOTA_BLOCKED"}
-- A repeated (tenant, idempotency key) returns the existing reservation's decision
-- without counting it again. A released or expired reservation is re-evaluated and
-- reused for the retry.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_quota_reserve(
  p_tenant text,
  p_lane text,
  p_idempotency_key text,
  p_units integer,
  p_limit integer,
  p_mode text,
  p_bucket_day text,
  p_window_starts timestamptz,
  p_window_ends timestamptz,
  p_timezone text,
  p_now timestamptz
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pool_mode text;
  v_pending_tz text;
  v_pending_at timestamptz;
  v_existing public."EmailQuotaReservation"%ROWTYPE;
  v_found boolean;
  v_used integer;
  v_reserved integer;
  v_would_exceed boolean;
  v_decision text;
  v_state text;
  v_holds boolean;
  v_id text;
BEGIN
  IF p_lane IS NULL OR p_lane NOT IN ('manual', 'automation') THEN
    RAISE EXCEPTION 'email quota lane must be manual or automation' USING ERRCODE = '22023';
  END IF;
  IF p_units IS NULL OR p_units < 1 THEN
    RAISE EXCEPTION 'email quota units must be at least 1' USING ERRCODE = '22023';
  END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('off', 'observe', 'enforce') THEN
    RAISE EXCEPTION 'invalid email quota mode' USING ERRCODE = '22023';
  END IF;
  IF p_idempotency_key IS NULL OR p_idempotency_key = '' THEN
    RAISE EXCEPTION 'email quota idempotency key is required' USING ERRCODE = '22023';
  END IF;

  -- 1. Policy row: create with defaults if missing, then lock it (serializes this tenant).
  INSERT INTO public."EmailQuotaPolicy" ("tenantId")
  VALUES (p_tenant)
  ON CONFLICT ("tenantId") DO NOTHING;

  SELECT "poolMode", "pendingTimezone", "pendingTimezoneEffectiveAt"
    INTO v_pool_mode, v_pending_tz, v_pending_at
    FROM public."EmailQuotaPolicy"
   WHERE "tenantId" = p_tenant
     FOR UPDATE;

  -- 2. Fold a scheduled timezone change into the confirmed zone once its boundary has passed.
  IF v_pending_tz IS NOT NULL AND v_pending_at IS NOT NULL AND v_pending_at <= p_now THEN
    UPDATE public."EmailQuotaPolicy"
       SET timezone = v_pending_tz,
           "pendingTimezone" = NULL,
           "pendingTimezoneEffectiveAt" = NULL,
           "updatedAt" = p_now
     WHERE "tenantId" = p_tenant;
  END IF;

  -- 3. Expire stale leases before counting.
  PERFORM public.email_quota_expire_stale(p_tenant, p_now);

  -- 4. Idempotency: replay the existing reservation without counting it again.
  SELECT * INTO v_existing
    FROM public."EmailQuotaReservation"
   WHERE "tenantId" = p_tenant
     AND "idempotencyKey" = p_idempotency_key
     FOR UPDATE;
  v_found := FOUND;

  IF v_found AND v_existing.state NOT IN ('released', 'expired') THEN
    RETURN jsonb_build_object(
      'decision', CASE WHEN v_existing.state = 'would_block' THEN 'would_block' ELSE 'allow' END,
      'reservationId', v_existing.id,
      'state', v_existing.state,
      'replayed', true
    );
  END IF;

  -- 5. Bucket rows for both lanes (merged pools read both), then lock them.
  INSERT INTO public."EmailDailyBucket"
    ("tenantId", category, "dayKey", "windowStartsAt", "windowEndsAt", "timezone", consumed, reserved, "updatedAt")
  VALUES
    (p_tenant, 'manual', p_bucket_day, p_window_starts, p_window_ends, p_timezone, 0, 0, p_now),
    (p_tenant, 'automation', p_bucket_day, p_window_starts, p_window_ends, p_timezone, 0, 0, p_now)
  ON CONFLICT ("tenantId", category, "dayKey") DO NOTHING;

  PERFORM 1
    FROM public."EmailDailyBucket"
   WHERE "tenantId" = p_tenant
     AND "dayKey" = p_bucket_day
     FOR UPDATE;

  -- 6. Committed usage for the pool this reservation is checked against.
  SELECT
    COALESCE(SUM(CASE WHEN v_pool_mode = 'merged' OR category = p_lane THEN consumed ELSE 0 END), 0)::integer,
    COALESCE(SUM(CASE WHEN v_pool_mode = 'merged' OR category = p_lane THEN reserved ELSE 0 END), 0)::integer
    INTO v_used, v_reserved
    FROM public."EmailDailyBucket"
   WHERE "tenantId" = p_tenant
     AND "dayKey" = p_bucket_day;

  v_would_exceed := p_limit IS NOT NULL AND (v_used + v_reserved + p_units) > p_limit;

  -- 7. Enforce blocks: record the attempt, take no hold, return block.
  IF p_mode = 'enforce' AND v_would_exceed THEN
    INSERT INTO public."EmailQuotaEvent"
      ("tenantId", "reservationId", kind, category, lane, units, state, "failureCode", meta, "occurredAt")
    VALUES
      (p_tenant, '', 'block', p_lane, p_lane, p_units, 'blocked', 'EMAIL_QUOTA_BLOCKED',
       jsonb_build_object('idempotencyKey', p_idempotency_key, 'used', v_used,
                          'reserved', v_reserved, 'limit', p_limit, 'mode', p_mode,
                          'bucketDayKey', p_bucket_day),
       p_now);

    RETURN jsonb_build_object('decision', 'block', 'reservationId', NULL, 'reason', 'EMAIL_QUOTA_BLOCKED');
  END IF;

  -- 8. Allow, or record would_block in observe mode.
  IF p_mode = 'observe' AND v_would_exceed THEN
    v_state := 'would_block';
  ELSE
    v_state := 'active';
  END IF;
  v_holds := (v_state = 'active');
  v_decision := CASE WHEN v_state = 'would_block' THEN 'would_block' ELSE 'allow' END;

  IF v_holds THEN
    UPDATE public."EmailDailyBucket"
       SET reserved = reserved + p_units,
           "updatedAt" = p_now
     WHERE "tenantId" = p_tenant
       AND category = p_lane
       AND "dayKey" = p_bucket_day;
  END IF;

  IF v_found THEN
    v_id := v_existing.id;
    UPDATE public."EmailQuotaReservation"
       SET state = v_state,
           units = p_units,
           lane = p_lane,
           category = p_lane,
           "bucketDayKey" = p_bucket_day,
           "leaseExpiresAt" = p_now + interval '15 minutes',
           "providerMessageId" = '',
           "failureCode" = '',
           meta = jsonb_build_object('holdsReserved', v_holds),
           "updatedAt" = p_now
     WHERE id = v_id;
  ELSE
    v_id := 'eqr_' || replace(gen_random_uuid()::text, '-', '');
    INSERT INTO public."EmailQuotaReservation" (
      id, "tenantId", "idempotencyKey", "bucketDayKey", category, lane, units, state,
      "leaseExpiresAt", meta, "createdAt", "updatedAt"
    ) VALUES (
      v_id, p_tenant, p_idempotency_key, p_bucket_day, p_lane, p_lane, p_units, v_state,
      p_now + interval '15 minutes', jsonb_build_object('holdsReserved', v_holds), p_now, p_now
    );
  END IF;

  INSERT INTO public."EmailQuotaEvent"
    ("tenantId", "reservationId", kind, category, lane, units, state, meta, "occurredAt")
  VALUES
    (p_tenant, v_id,
     CASE WHEN v_state = 'would_block' THEN 'would_block' ELSE 'reserve' END,
     p_lane, p_lane, p_units, v_state,
     jsonb_build_object('mode', p_mode, 'used', v_used, 'reserved', v_reserved,
                        'limit', p_limit, 'bucketDayKey', p_bucket_day, 'reusedReservation', v_found),
     p_now);

  RETURN jsonb_build_object(
    'decision', v_decision,
    'reservationId', v_id,
    'state', v_state,
    'replayed', false
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- Provider accepted the message. Accepts from active, would_block, or expired.
-- An expired reservation already gave its hold back, so accepting it does not
-- change the counts. An accepted or consumed reservation returns unchanged.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_quota_accept(
  p_tenant text,
  p_reservation_id text,
  p_provider_message_id text,
  p_now timestamptz
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public."EmailQuotaReservation"%ROWTYPE;
BEGIN
  PERFORM 1 FROM public."EmailQuotaPolicy" WHERE "tenantId" = p_tenant FOR UPDATE;

  SELECT * INTO v_row
    FROM public."EmailQuotaReservation"
   WHERE "tenantId" = p_tenant
     AND id = p_reservation_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'email quota reservation not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.state IN ('accepted', 'consumed') THEN
    RETURN jsonb_build_object('reservationId', v_row.id, 'state', v_row.state);
  END IF;
  IF v_row.state NOT IN ('active', 'would_block', 'expired') THEN
    RAISE EXCEPTION 'cannot accept email quota reservation in state %', v_row.state USING ERRCODE = '22023';
  END IF;

  UPDATE public."EmailQuotaReservation"
     SET state = 'accepted',
         "providerMessageId" = p_provider_message_id,
         "updatedAt" = p_now
   WHERE id = v_row.id;

  INSERT INTO public."EmailQuotaEvent"
    ("tenantId", "reservationId", kind, category, lane, units, state, "providerMessageId", meta, "occurredAt")
  VALUES
    (p_tenant, v_row.id, 'accept', v_row.category, v_row.lane, v_row.units, 'accepted',
     p_provider_message_id, jsonb_build_object('fromState', v_row.state), p_now);

  RETURN jsonb_build_object('reservationId', v_row.id, 'state', 'accepted');
END;
$$;

-- ---------------------------------------------------------------------------
-- Ledger write succeeded. Moves the units from reserved to consumed.
-- Only an accepted reservation can be consumed. A consumed one returns unchanged.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_quota_consume(
  p_tenant text,
  p_reservation_id text,
  p_now timestamptz
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public."EmailQuotaReservation"%ROWTYPE;
  v_holds boolean;
BEGIN
  PERFORM 1 FROM public."EmailQuotaPolicy" WHERE "tenantId" = p_tenant FOR UPDATE;

  SELECT * INTO v_row
    FROM public."EmailQuotaReservation"
   WHERE "tenantId" = p_tenant
     AND id = p_reservation_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'email quota reservation not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.state = 'consumed' THEN
    RETURN jsonb_build_object('reservationId', v_row.id, 'state', 'consumed', 'units', v_row.units);
  END IF;
  IF v_row.state <> 'accepted' THEN
    RAISE EXCEPTION 'cannot consume email quota reservation in state %', v_row.state USING ERRCODE = '22023';
  END IF;

  v_holds := COALESCE((v_row.meta ->> 'holdsReserved')::boolean, false);

  UPDATE public."EmailDailyBucket"
     SET consumed = consumed + v_row.units,
         reserved = CASE WHEN v_holds THEN GREATEST(0, reserved - v_row.units) ELSE reserved END,
         "updatedAt" = p_now
   WHERE "tenantId" = p_tenant
     AND category = v_row.category
     AND "dayKey" = v_row."bucketDayKey";
  IF NOT FOUND THEN
    RAISE EXCEPTION 'email quota bucket not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public."EmailQuotaReservation"
     SET state = 'consumed',
         meta = meta || jsonb_build_object('holdsReserved', false),
         "updatedAt" = p_now
   WHERE id = v_row.id;

  INSERT INTO public."EmailQuotaEvent"
    ("tenantId", "reservationId", kind, category, lane, units, state, "providerMessageId", meta, "occurredAt")
  VALUES
    (p_tenant, v_row.id, 'consume', v_row.category, v_row.lane, v_row.units, 'consumed',
     v_row."providerMessageId", jsonb_build_object('holdsReserved', v_holds), p_now);

  RETURN jsonb_build_object('reservationId', v_row.id, 'state', 'consumed', 'units', v_row.units);
END;
$$;

-- ---------------------------------------------------------------------------
-- Transport failed definitively, before provider acceptance. Gives the hold back.
-- Forbidden after acceptance (the provider may have sent the message). A released
-- or expired reservation returns unchanged.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.email_quota_release(
  p_tenant text,
  p_reservation_id text,
  p_failure_code text,
  p_now timestamptz
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public."EmailQuotaReservation"%ROWTYPE;
  v_holds boolean;
BEGIN
  PERFORM 1 FROM public."EmailQuotaPolicy" WHERE "tenantId" = p_tenant FOR UPDATE;

  SELECT * INTO v_row
    FROM public."EmailQuotaReservation"
   WHERE "tenantId" = p_tenant
     AND id = p_reservation_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'email quota reservation not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_row.state IN ('accepted', 'consumed') THEN
    RAISE EXCEPTION 'email quota release is forbidden after provider acceptance' USING ERRCODE = '22023';
  END IF;
  IF v_row.state IN ('released', 'expired') THEN
    RETURN jsonb_build_object('reservationId', v_row.id, 'state', v_row.state);
  END IF;

  v_holds := COALESCE((v_row.meta ->> 'holdsReserved')::boolean, false);

  IF v_holds THEN
    UPDATE public."EmailDailyBucket"
       SET reserved = GREATEST(0, reserved - v_row.units),
           "updatedAt" = p_now
     WHERE "tenantId" = p_tenant
       AND category = v_row.category
       AND "dayKey" = v_row."bucketDayKey";
  END IF;

  UPDATE public."EmailQuotaReservation"
     SET state = 'released',
         "failureCode" = COALESCE(p_failure_code, ''),
         meta = meta || jsonb_build_object('holdsReserved', false),
         "updatedAt" = p_now
   WHERE id = v_row.id;

  INSERT INTO public."EmailQuotaEvent"
    ("tenantId", "reservationId", kind, category, lane, units, state, "failureCode", meta, "occurredAt")
  VALUES
    (p_tenant, v_row.id, 'release', v_row.category, v_row.lane, v_row.units, 'released',
     COALESCE(p_failure_code, ''), jsonb_build_object('fromState', v_row.state, 'holdsReserved', v_holds), p_now);

  RETURN jsonb_build_object('reservationId', v_row.id, 'state', 'released');
END;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: service role only. The tables already revoke anon and authenticated.
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.email_quota_expire_stale(text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.email_quota_reserve(text, text, text, integer, integer, text, text, timestamptz, timestamptz, text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.email_quota_accept(text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.email_quota_consume(text, text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.email_quota_release(text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.email_quota_expire_stale(text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.email_quota_reserve(text, text, text, integer, integer, text, text, timestamptz, timestamptz, text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.email_quota_accept(text, text, text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.email_quota_consume(text, text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.email_quota_release(text, text, text, timestamptz) TO service_role;

-- Rollback (run manually if this migration must be reverted):
-- DROP FUNCTION IF EXISTS public.email_quota_release(text, text, text, timestamptz);
-- DROP FUNCTION IF EXISTS public.email_quota_consume(text, text, timestamptz);
-- DROP FUNCTION IF EXISTS public.email_quota_accept(text, text, text, timestamptz);
-- DROP FUNCTION IF EXISTS public.email_quota_reserve(text, text, text, integer, integer, text, text, timestamptz, timestamptz, text, timestamptz);
-- DROP FUNCTION IF EXISTS public.email_quota_expire_stale(text, timestamptz);
