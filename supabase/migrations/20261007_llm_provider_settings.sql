-- App-level and company-level LLM provider settings (encrypted secrets).
-- Access via SUPABASE_SERVICE_ROLE_KEY only: RLS enabled, no policies.

CREATE OR REPLACE FUNCTION public.is_valid_llm_provider_key(key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT key IN (
    'openai',
    'groq',
    'gemini',
    'cloudflare_workers_ai',
    'mistral',
    'cerebras',
    'firecrawl'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_valid_llm_capability_key(key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT key IN ('purchase_import_text', 'purchase_import_vision');
$$;

CREATE OR REPLACE FUNCTION public.validate_llm_capability_priorities(priorities JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  cap TEXT;
  providers JSONB;
  provider TEXT;
BEGIN
  IF priorities IS NULL OR priorities = '{}'::jsonb THEN
    RETURN true;
  END IF;

  FOR cap, providers IN SELECT * FROM jsonb_each(priorities)
  LOOP
    IF NOT public.is_valid_llm_capability_key(cap) THEN
      RETURN false;
    END IF;
    IF jsonb_typeof(providers) <> 'array' THEN
      RETURN false;
    END IF;
    FOR provider IN SELECT jsonb_array_elements_text(providers)
    LOOP
      IF NOT public.is_valid_llm_provider_key(provider) THEN
        RETURN false;
      END IF;
    END LOOP;
  END LOOP;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_llm_provider_secrets(secrets JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  provider TEXT;
  ciphertext JSONB;
BEGIN
  IF secrets IS NULL OR secrets = '{}'::jsonb THEN
    RETURN true;
  END IF;

  FOR provider, ciphertext IN SELECT * FROM jsonb_each(secrets)
  LOOP
    IF NOT public.is_valid_llm_provider_key(provider) THEN
      RETURN false;
    END IF;
    IF jsonb_typeof(ciphertext) <> 'string' OR length(trim(both '"' FROM ciphertext::text)) = 0 THEN
      RETURN false;
    END IF;
  END LOOP;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_llm_provider_models(models JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  provider TEXT;
  capability_models JSONB;
  capability TEXT;
BEGIN
  IF models IS NULL OR models = '{}'::jsonb THEN
    RETURN true;
  END IF;

  FOR provider, capability_models IN SELECT * FROM jsonb_each(models)
  LOOP
    IF NOT public.is_valid_llm_provider_key(provider) THEN
      RETURN false;
    END IF;
    IF jsonb_typeof(capability_models) <> 'object' THEN
      RETURN false;
    END IF;
    FOR capability IN SELECT * FROM jsonb_object_keys(capability_models)
    LOOP
      IF NOT public.is_valid_llm_capability_key(capability) THEN
        RETURN false;
      END IF;
      IF jsonb_typeof(capability_models -> capability) <> 'string' THEN
        RETURN false;
      END IF;
      IF length(trim(both '"' FROM (capability_models -> capability)::text)) = 0 THEN
        RETURN false;
      END IF;
    END LOOP;
  END LOOP;

  RETURN true;
END;
$$;

CREATE TABLE IF NOT EXISTS public."AppLlmProviderSettings" (
  "id" text PRIMARY KEY DEFAULT 'default' CHECK ("id" = 'default'),
  "capabilityPriorities" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "providerSecrets" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "providerModels" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updatedBy" text REFERENCES public."AppUser"("id") ON DELETE SET NULL,
  "createdAt" text NOT NULL DEFAULT '',
  "updatedAt" text NOT NULL DEFAULT '',
  CONSTRAINT app_llm_provider_settings_capability_priorities_check
    CHECK (public.validate_llm_capability_priorities("capabilityPriorities")),
  CONSTRAINT app_llm_provider_settings_provider_secrets_check
    CHECK (public.validate_llm_provider_secrets("providerSecrets")),
  CONSTRAINT app_llm_provider_settings_provider_models_check
    CHECK (public.validate_llm_provider_models("providerModels"))
);

CREATE TABLE IF NOT EXISTS public."CompanyLlmProviderSettings" (
  "tenantId" text PRIMARY KEY,
  "useAppDefaults" boolean NOT NULL DEFAULT true,
  "capabilityPriorities" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "providerSecrets" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "providerModels" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "updatedBy" text REFERENCES public."AppUser"("id") ON DELETE SET NULL,
  "createdAt" text NOT NULL DEFAULT '',
  "updatedAt" text NOT NULL DEFAULT '',
  CONSTRAINT company_llm_provider_settings_capability_priorities_check
    CHECK (public.validate_llm_capability_priorities("capabilityPriorities")),
  CONSTRAINT company_llm_provider_settings_provider_secrets_check
    CHECK (public.validate_llm_provider_secrets("providerSecrets")),
  CONSTRAINT company_llm_provider_settings_provider_models_check
    CHECK (public.validate_llm_provider_models("providerModels"))
);

CREATE INDEX IF NOT EXISTS idx_company_llm_provider_settings_use_app_defaults
  ON public."CompanyLlmProviderSettings" ("useAppDefaults");

ALTER TABLE public."AppLlmProviderSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."CompanyLlmProviderSettings" ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public."AppLlmProviderSettings" IS
  'Platform LLM provider priorities, encrypted secrets, and model overrides. Single row id=default.';

COMMENT ON TABLE public."CompanyLlmProviderSettings" IS
  'Per-company LLM provider settings. useAppDefaults=true inherits AppLlmProviderSettings.';
