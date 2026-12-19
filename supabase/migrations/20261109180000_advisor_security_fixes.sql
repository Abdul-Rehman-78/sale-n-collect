-- Supabase security advisor fixes.
--
-- 1. rls_disabled_in_public (ERROR): every public table without RLS was readable and writable
--    through the public anon key. Enable RLS on each one and revoke anon/authenticated grants.
--    The server reads and writes through the service role, which bypasses RLS, so the app is
--    unaffected. Tables that already have RLS enabled are skipped.
-- 2. function_search_path_mutable (WARN): pin search_path on the LLM validator functions.
--
-- Not changed here: rls_enabled_no_policy (INFO). Those tables deny anon and authenticated
-- by default and are only reachable through the service role.

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.relname AS tbl
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', r.tbl);
  END LOOP;
END $$;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'is_valid_llm_provider_key',
        'is_valid_llm_capability_key',
        'validate_llm_capability_priorities',
        'validate_llm_provider_secrets',
        'validate_llm_provider_models'
      )
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', r.sig);
  END LOOP;
END $$;
