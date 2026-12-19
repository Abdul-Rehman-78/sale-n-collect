BEGIN;
-- Per-tenant daily counter for staff-triggered voice/receipt extraction (shared across server instances).
CREATE TABLE IF NOT EXISTS public."WhatsAppMediaAiUsage" (
  "tenantId" text NOT NULL,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("tenantId", day)
);
ALTER TABLE public."WhatsAppMediaAiUsage" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."WhatsAppMediaAiUsage" FROM anon, authenticated;
GRANT ALL ON public."WhatsAppMediaAiUsage" TO service_role;

-- Atomically takes one slot; returns false when the tenant already used p_limit today (UTC).
CREATE OR REPLACE FUNCTION public.take_whatsapp_media_ai_slot(p_tenant text, p_limit integer)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE taken integer;
BEGIN
  INSERT INTO public."WhatsAppMediaAiUsage" ("tenantId", day, count)
  VALUES (p_tenant, (now() AT TIME ZONE 'utc')::date, 1)
  ON CONFLICT ("tenantId", day)
  DO UPDATE SET count = public."WhatsAppMediaAiUsage".count + 1
  WHERE public."WhatsAppMediaAiUsage".count < p_limit
  RETURNING count INTO taken;
  RETURN taken IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.take_whatsapp_media_ai_slot(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_whatsapp_media_ai_slot(text, integer) TO service_role;
COMMIT;
