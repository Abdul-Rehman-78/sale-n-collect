-- Expand LLM capability keys to match app (insights assistant, narration, business report).
-- Fixes app_llm_provider_settings_provider_models_check / capability_priorities_check
-- when saving insights_assistant, insights_narration, or business_report_narration.

CREATE OR REPLACE FUNCTION public.is_valid_llm_capability_key(key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT key IN (
    'purchase_import_text',
    'purchase_import_vision',
    'insights_narration',
    'insights_assistant',
    'business_report_narration'
  );
$$;
