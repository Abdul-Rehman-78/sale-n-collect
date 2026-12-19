import "server-only";

import {
  APP_LLM_PROVIDER_SETTINGS_ID,
  type AppLlmProviderSettingsRow,
  type CompanyLlmProviderSettingsRow,
} from "@/lib/llm/config/llm-provider-fields";
import { getSupabase } from "@/lib/supabase/server";

const APP_TABLE = "AppLlmProviderSettings";
const COMPANY_TABLE = "CompanyLlmProviderSettings";

export async function loadAppRow(): Promise<AppLlmProviderSettingsRow | null> {
  const { data, error } = await getSupabase()
    .from(APP_TABLE)
    .select("id, capabilityPriorities, providerSecrets, providerModels, updatedAt, updatedBy")
    .eq("id", APP_LLM_PROVIDER_SETTINGS_ID)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return (data as AppLlmProviderSettingsRow | null) ?? null;
}

export async function loadCompanyRow(tenantId: string): Promise<CompanyLlmProviderSettingsRow | null> {
  const { data, error } = await getSupabase()
    .from(COMPANY_TABLE)
    .select(
      "tenantId, useAppDefaults, capabilityPriorities, providerSecrets, providerModels, updatedAt, updatedBy"
    )
    .eq("tenantId", tenantId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return (data as CompanyLlmProviderSettingsRow | null) ?? null;
}
