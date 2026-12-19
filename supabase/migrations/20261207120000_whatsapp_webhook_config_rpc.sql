-- CPU audit #8 (R4): the WhatsApp webhook loads its configuration on every cache miss with two reads
-- (CompanyWhatsAppWebhook by key, then CompanyWhatsAppConnection by tenant). This function returns both in
-- one call. The app checks the account source, ids and secrets itself, and falls back to the two reads while
-- this function is missing.
--
-- Service-role only, like the other RPCs in this schema. The token stays encrypted; decryption stays in Node.

CREATE OR REPLACE FUNCTION public.get_whatsapp_webhook_config(p_key uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'webhook', to_jsonb(w),
    'connection', CASE
      WHEN c."tenantId" IS NULL THEN NULL
      ELSE jsonb_build_object(
        'accountSource', c."accountSource",
        'accessTokenEncrypted', c."accessTokenEncrypted",
        'phoneNumberId', c."phoneNumberId",
        'wabaId', c."wabaId"
      )
    END
  )
  FROM public."CompanyWhatsAppWebhook" w
  LEFT JOIN public."CompanyWhatsAppConnection" c ON c."tenantId" = w."tenantId"
  WHERE w."webhookKey" = p_key
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_whatsapp_webhook_config(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_whatsapp_webhook_config(uuid) TO service_role;
