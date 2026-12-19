import type { LlmCapability, LlmProvider } from "./llm-provider-fields";
import {
  type AppLlmProviderSettingsRow,
  type CompanyLlmProviderSettingsRow,
  type LlmProviderSecretsMap,
  type LlmRuntimeProviderEntry,
  parseLlmProviderCredentialsList,
  resolveCapabilityPriorityList,
  resolveProviderModel,
  type ResolveLlmRuntimeConfigResult,
} from "./llm-provider-fields";
import { envBootstrapPlaintextForProvider } from "./env-bootstrap";
import { llmConfigNotFound, llmProviderKeyMissing } from "./llm-settings-errors";

const LLM_PROVIDER_CAPABILITY_SUPPORT: Record<LlmProvider, readonly LlmCapability[]> = {
  firecrawl: ["purchase_import_text"],
  gemini: [
    "purchase_import_text",
    "purchase_import_vision",
    "insights_narration",
    "insights_assistant",
    "business_report_narration",
    "name_translation",
    "hs_code_selection",
    "whatsapp_auto_reply",
    "knowledge_embedding",
    "whatsapp_media_vision",
    "whatsapp_voice_transcription",
  ],
  openai: [
    "purchase_import_text",
    "purchase_import_vision",
    "insights_narration",
    "insights_assistant",
    "business_report_narration",
    "name_translation",
    "hs_code_selection",
    "whatsapp_auto_reply",
    "whatsapp_media_vision",
    "whatsapp_voice_transcription",
  ],
  groq: [
    "purchase_import_text",
    "insights_narration",
    "insights_assistant",
    "business_report_narration",
    "name_translation",
    "hs_code_selection",
    "whatsapp_auto_reply",
    "whatsapp_voice_transcription",
  ],
  cloudflare_workers_ai: [
    "purchase_import_text",
    "purchase_import_vision",
    "insights_narration",
    "insights_assistant",
    "business_report_narration",
    "name_translation",
    "hs_code_selection",
    "whatsapp_auto_reply",
    "knowledge_embedding",
    "whatsapp_media_vision",
    "whatsapp_voice_transcription",
  ],
  mistral: [
    "purchase_import_text",
    "insights_narration",
    "insights_assistant",
    "business_report_narration",
    "name_translation",
    "hs_code_selection",
    "whatsapp_auto_reply",
  ],
  cerebras: [
    "purchase_import_text",
    "insights_narration",
    "insights_assistant",
    "business_report_narration",
    "name_translation",
    "hs_code_selection",
    "whatsapp_auto_reply",
  ],
};

export function isLlmProviderSupportedForCapability(
  provider: LlmProvider,
  capability: LlmCapability
): boolean {
  return LLM_PROVIDER_CAPABILITY_SUPPORT[provider].includes(capability);
}

export function listLlmProvidersSupportingCapability(capability: LlmCapability): LlmProvider[] {
  return (Object.keys(LLM_PROVIDER_CAPABILITY_SUPPORT) as LlmProvider[]).filter((provider) =>
    isLlmProviderSupportedForCapability(provider, capability)
  );
}

export interface EffectiveLlmSettingsSnapshot {
  scope: "app" | "company";
  useAppDefaults: boolean;
  capabilityPriorities: AppLlmProviderSettingsRow["capabilityPriorities"];
  providerSecrets: LlmProviderSecretsMap;
  providerModels: AppLlmProviderSettingsRow["providerModels"];
}

export interface ResolveLlmRuntimeConfigFromSettingsInput {
  capability: LlmCapability;
  tenantId?: string;
  appSettings: AppLlmProviderSettingsRow | null;
  companySettings: CompanyLlmProviderSettingsRow | null;
  decryptSecret: (ciphertext: string) => string;
}

function resolveCredentialsForProvider(params: {
  provider: LlmProvider;
  ciphertext: string | undefined;
  decrypt: (ciphertext: string) => string;
}): { credentialsList: LlmRuntimeProviderEntry["credentialsList"]; envBacked: boolean } | null {
  const { provider, ciphertext, decrypt } = params;
  const trimmed = ciphertext?.trim();

  if (trimmed) {
    let decryptedJson: string;
    try {
      decryptedJson = decrypt(trimmed);
    } catch (err) {
      console.warn(
        `[llm] Failed to decrypt stored credentials for provider "${provider}" — env bootstrap skipped`,
        err
      );
      return null;
    }
    const credentialsList = parseLlmProviderCredentialsList(provider, decryptedJson);
    if (!credentialsList?.length) {
      return null;
    }
    return { credentialsList, envBacked: false };
  }

  const envPlaintext = envBootstrapPlaintextForProvider(provider);
  if (!envPlaintext) {
    return null;
  }
  const credentialsList = parseLlmProviderCredentialsList(provider, envPlaintext);
  if (!credentialsList?.length) {
    return null;
  }
  return { credentialsList, envBacked: true };
}

export function resolveEffectiveLlmSettingsSnapshot(input: {
  tenantId?: string;
  appSettings: AppLlmProviderSettingsRow | null;
  companySettings: CompanyLlmProviderSettingsRow | null;
}): EffectiveLlmSettingsSnapshot {
  const { tenantId, appSettings, companySettings } = input;

  if (
    tenantId &&
    companySettings &&
    companySettings.tenantId === tenantId &&
    !companySettings.useAppDefaults
  ) {
    return {
      scope: "company",
      useAppDefaults: false,
      capabilityPriorities: companySettings.capabilityPriorities ?? {},
      providerSecrets: companySettings.providerSecrets ?? {},
      providerModels: companySettings.providerModels ?? {},
    };
  }

  return {
    scope: "app",
    useAppDefaults: !tenantId || !companySettings || companySettings.useAppDefaults,
    capabilityPriorities: appSettings?.capabilityPriorities ?? {},
    providerSecrets: appSettings?.providerSecrets ?? {},
    providerModels: appSettings?.providerModels ?? {},
  };
}

export function resolveLlmRuntimeConfigFromSettings(
  input: ResolveLlmRuntimeConfigFromSettingsInput
): ResolveLlmRuntimeConfigResult {
  const { capability, tenantId, appSettings, companySettings, decryptSecret: decrypt } = input;
  const effective = resolveEffectiveLlmSettingsSnapshot({
    tenantId,
    appSettings,
    companySettings,
  });

  const priority = resolveCapabilityPriorityList(capability, effective.capabilityPriorities);
  if (!priority.length) {
    throw llmConfigNotFound(capability, effective.scope, {
      useAppDefaults: effective.useAppDefaults,
      tenantId,
    });
  }

  const attemptedProviders: LlmProvider[] = [];
  const providers: LlmRuntimeProviderEntry[] = [];

  for (const provider of priority) {
    if (!isLlmProviderSupportedForCapability(provider, capability)) {
      continue;
    }

    attemptedProviders.push(provider);
    const resolved = resolveCredentialsForProvider({
      provider,
      ciphertext: effective.providerSecrets[provider],
      decrypt,
    });
    if (!resolved) {
      continue;
    }

    const model = resolveProviderModel(provider, capability, effective.providerModels);
    if (provider !== "firecrawl" && !model?.trim()) {
      continue;
    }

    providers.push({
      provider,
      model: provider === "firecrawl" ? null : model,
      credentials: resolved.credentialsList[0]!,
      credentialsList: resolved.credentialsList,
      envBacked: resolved.envBacked,
    });
  }

  if (!providers.length) {
    if (!attemptedProviders.length) {
      throw llmConfigNotFound(capability, effective.scope, {
        useAppDefaults: effective.useAppDefaults,
        tenantId,
      });
    }

    throw llmProviderKeyMissing(capability, effective.scope, {
      useAppDefaults: effective.useAppDefaults,
      tenantId,
      attemptedProviders,
    });
  }

  return {
    capability,
    scope: effective.scope,
    useAppDefaults: effective.useAppDefaults,
    tenantId,
    providers,
  };
}

export function toPurchaseImportChain(
  runtime: ResolveLlmRuntimeConfigResult
): import("./llm-provider-fields").PurchaseImportChainEntry[] {
  return runtime.providers.map((entry) => ({
    provider: entry.provider,
    credentials: entry.credentialsList,
    model: entry.model,
    envBacked: entry.envBacked,
  }));
}
