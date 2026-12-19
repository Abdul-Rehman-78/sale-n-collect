-- 20261120120000 dropped 'hs_code_selection' from the allowed capability keys, so saving
-- AI Providers model overrides failed (check constraint 23514). Restore it.
CREATE OR REPLACE FUNCTION public.is_valid_llm_capability_key(key TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT key = ANY (ARRAY[
    'purchase_import_text','purchase_import_vision','insights_narration',
    'insights_assistant','business_report_narration','name_translation',
    'hs_code_selection','whatsapp_auto_reply','knowledge_embedding',
    'whatsapp_media_vision','whatsapp_voice_transcription'
  ]::text[]);
$$;
