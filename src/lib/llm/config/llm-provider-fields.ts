export const LLM_CAPABILITY_KEYS = [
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
] as const;

export type LlmCapability = (typeof LLM_CAPABILITY_KEYS)[number];

export const LLM_PROVIDER_KEYS = [
  "openai",
  "groq",
  "gemini",
  "cloudflare_workers_ai",
  "mistral",
  "cerebras",
  "firecrawl",
] as const;

export type LlmProvider = (typeof LLM_PROVIDER_KEYS)[number];

export const APP_LLM_PROVIDER_SETTINGS_ID = "default" as const;

export type LlmCapabilityPriorities = Partial<Record<LlmCapability, LlmProvider[]>>;

export type LlmProviderSecretsMap = Partial<Record<LlmProvider, string>>;

export type LlmProviderModelsMap = Partial<
  Record<LlmProvider, Partial<Record<LlmCapability, string>>>
>;

export interface OpenAiStyleLlmCredentials {
  apiKey: string;
}

export interface CloudflareWorkersAiCredentials {
  accountId: string;
  apiToken: string;
}

export type LlmProviderCredentials =
  | ({ provider: "openai" | "groq" | "gemini" | "mistral" | "cerebras" | "firecrawl" } & OpenAiStyleLlmCredentials)
  | ({ provider: "cloudflare_workers_ai" } & CloudflareWorkersAiCredentials);

/** Primary + up to 9 fallbacks per provider. */
export const LLM_PROVIDER_MAX_CREDENTIALS = 10;

export const DEFAULT_LLM_CAPABILITY_PRIORITIES: Record<LlmCapability, LlmProvider[]> = {
  purchase_import_text: [
    "firecrawl",
    "gemini",
    "openai",
    "cloudflare_workers_ai",
    "groq",
    "mistral",
    "cerebras",
  ],
  purchase_import_vision: ["gemini", "openai", "cloudflare_workers_ai"],
  insights_narration: ["gemini", "openai", "groq", "cloudflare_workers_ai", "mistral", "cerebras"],
  insights_assistant: ["gemini", "openai", "groq", "cloudflare_workers_ai", "mistral", "cerebras"],
  business_report_narration: ["gemini", "openai", "groq", "cloudflare_workers_ai", "mistral", "cerebras"],
  name_translation: ["gemini", "openai", "groq", "cloudflare_workers_ai", "mistral", "cerebras"],
  hs_code_selection: ["gemini", "openai", "groq", "cloudflare_workers_ai", "mistral", "cerebras"],
  whatsapp_auto_reply: ["gemini", "openai", "groq", "cloudflare_workers_ai", "mistral", "cerebras"],
  knowledge_embedding: ["gemini", "cloudflare_workers_ai"],
  whatsapp_media_vision: ["cloudflare_workers_ai", "gemini", "openai"],
  whatsapp_voice_transcription: ["groq", "cloudflare_workers_ai", "gemini", "openai"],
};

export const DEFAULT_LLM_PROVIDER_MODELS: Record<
  LlmProvider,
  Partial<Record<LlmCapability, string>>
> = {
  openai: {
    purchase_import_text: "gpt-4.1-mini",
    purchase_import_vision: "gpt-4.1-mini",
    insights_narration: "gpt-4.1-mini",
    insights_assistant: "gpt-4.1-mini",
    business_report_narration: "gpt-4.1-mini",
    name_translation: "gpt-4.1-mini",
    hs_code_selection: "gpt-4.1-mini",
    whatsapp_auto_reply: "gpt-4.1-mini",
    whatsapp_media_vision: "gpt-4.1-mini",
    whatsapp_voice_transcription: "gpt-4o-mini-transcribe",
  },
  groq: {
    purchase_import_text: "openai/gpt-oss-120b",
    insights_narration: "openai/gpt-oss-120b",
    insights_assistant: "openai/gpt-oss-120b",
    business_report_narration: "openai/gpt-oss-120b",
    name_translation: "openai/gpt-oss-120b",
    hs_code_selection: "openai/gpt-oss-120b",
    whatsapp_auto_reply: "openai/gpt-oss-120b",
    whatsapp_voice_transcription: "whisper-large-v3-turbo",
  },
  gemini: {
    purchase_import_text: "gemini-3.6-flash",
    purchase_import_vision: "gemini-3.6-flash",
    insights_narration: "gemini-3.6-flash",
    insights_assistant: "gemini-3.6-flash",
    business_report_narration: "gemini-3.6-flash",
    name_translation: "gemini-3.6-flash",
    hs_code_selection: "gemini-3.6-flash",
    whatsapp_auto_reply: "gemini-3.6-flash",
    knowledge_embedding: "gemini-embedding-001",
    whatsapp_media_vision: "gemini-3.6-flash",
    whatsapp_voice_transcription: "gemini-3.6-flash",
  },
  cloudflare_workers_ai: {
    purchase_import_text: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    purchase_import_vision: "@cf/meta/llama-3.2-11b-vision-instruct",
    insights_narration: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    insights_assistant: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    business_report_narration: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    name_translation: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    hs_code_selection: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    whatsapp_auto_reply: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    knowledge_embedding: "@cf/baai/bge-base-en-v1.5",
    whatsapp_media_vision: "@cf/mistralai/mistral-small-3.1-24b-instruct",
    whatsapp_voice_transcription: "@cf/openai/whisper-large-v3-turbo",
  },
  mistral: {
    purchase_import_text: "mistral-small-latest",
    insights_narration: "mistral-small-latest",
    insights_assistant: "mistral-small-latest",
    business_report_narration: "mistral-small-latest",
    name_translation: "mistral-small-latest",
    hs_code_selection: "mistral-small-latest",
    whatsapp_auto_reply: "mistral-small-latest",
  },
  cerebras: {
    purchase_import_text: "gpt-oss-120b",
    insights_narration: "gpt-oss-120b",
    insights_assistant: "gpt-oss-120b",
    business_report_narration: "gpt-oss-120b",
    name_translation: "gpt-oss-120b",
    hs_code_selection: "gpt-oss-120b",
    whatsapp_auto_reply: "gpt-oss-120b",
  },
  firecrawl: {},
};

export interface AppLlmProviderSettingsRow {
  id: string;
  capabilityPriorities: LlmCapabilityPriorities;
  providerSecrets: LlmProviderSecretsMap;
  providerModels: LlmProviderModelsMap;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string | null;
}

export interface CompanyLlmProviderSettingsRow {
  tenantId: string;
  useAppDefaults: boolean;
  capabilityPriorities: LlmCapabilityPriorities;
  providerSecrets: LlmProviderSecretsMap;
  providerModels: LlmProviderModelsMap;
  createdAt?: string;
  updatedAt?: string;
  updatedBy?: string | null;
}

export interface LlmRuntimeProviderEntry {
  provider: LlmProvider;
  model: string | null;
  credentials: LlmProviderCredentials;
  credentialsList: LlmProviderCredentials[];
  envBacked?: boolean;
}

export interface ResolveLlmRuntimeConfigResult {
  capability: LlmCapability;
  scope: "app" | "company";
  useAppDefaults: boolean;
  tenantId?: string;
  providers: LlmRuntimeProviderEntry[];
}

/** Flat credential slice passed to purchase-import provider adapters (not the stored LLM blob). */
export type PurchaseImportInvokeCredential = {
  apiKey?: string;
  accountId?: string;
  apiToken?: string;
};

export type PurchaseImportChainEntry = {
  provider: LlmProvider;
  credentials: PurchaseImportInvokeCredential[];
  model: string | null;
  envBacked?: boolean;
};

export function isLlmCapability(value: string): value is LlmCapability {
  return (LLM_CAPABILITY_KEYS as readonly string[]).includes(value);
}

export function isLlmProvider(value: string): value is LlmProvider {
  return (LLM_PROVIDER_KEYS as readonly string[]).includes(value);
}

export function resolveCapabilityPriorityList(
  capability: LlmCapability,
  priorities: LlmCapabilityPriorities | null | undefined
): LlmProvider[] {
  const configured = priorities?.[capability];
  const defaults = DEFAULT_LLM_CAPABILITY_PRIORITIES[capability];
  if (configured?.length) {
    return [...configured];
  }
  return [...defaults];
}

export function resolveProviderModel(
  provider: LlmProvider,
  capability: LlmCapability,
  models: LlmProviderModelsMap | null | undefined
): string | null {
  if (provider === "firecrawl") {
    return null;
  }
  const override = models?.[provider]?.[capability]?.trim();
  if (override) {
    return override;
  }
  return DEFAULT_LLM_PROVIDER_MODELS[provider][capability] ?? null;
}

function parseLlmProviderCredentialItem(
  provider: LlmProvider,
  item: unknown
): LlmProviderCredentials | null {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return null;
  }

  if (provider === "cloudflare_workers_ai") {
    const accountId = (item as { accountId?: unknown }).accountId;
    const apiToken = (item as { apiToken?: unknown }).apiToken;
    if (typeof accountId !== "string" || !accountId.trim()) {
      return null;
    }
    if (typeof apiToken !== "string" || !apiToken.trim()) {
      return null;
    }
    return {
      provider,
      accountId: accountId.trim(),
      apiToken: apiToken.trim(),
    };
  }

  const apiKey = (item as { apiKey?: unknown }).apiKey;
  if (typeof apiKey !== "string" || !apiKey.trim()) {
    return null;
  }

  return {
    provider,
    apiKey: apiKey.trim(),
  };
}

export function parseLlmProviderCredentialsList(
  provider: LlmProvider,
  decryptedJson: string
): LlmProviderCredentials[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(decryptedJson);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const credentialsRaw = (parsed as { credentials?: unknown }).credentials;
  if (Array.isArray(credentialsRaw)) {
    if (credentialsRaw.length === 0 || credentialsRaw.length > LLM_PROVIDER_MAX_CREDENTIALS) {
      return null;
    }
    const list: LlmProviderCredentials[] = [];
    for (const item of credentialsRaw) {
      const credentials = parseLlmProviderCredentialItem(provider, item);
      if (!credentials) {
        return null;
      }
      list.push(credentials);
    }
    return list;
  }

  const legacy = parseLlmProviderCredentialItem(provider, parsed);
  return legacy ? [legacy] : null;
}

export function parseLlmProviderCredentials(
  provider: LlmProvider,
  decryptedJson: string
): LlmProviderCredentials | null {
  const list = parseLlmProviderCredentialsList(provider, decryptedJson);
  return list?.[0] ?? null;
}

export function countLlmProviderCredentials(provider: LlmProvider, decryptedJson: string): number {
  return parseLlmProviderCredentialsList(provider, decryptedJson)?.length ?? 0;
}

export function extractCloudflareAccountIds(decryptedJson: string): string[] {
  const list = parseLlmProviderCredentialsList("cloudflare_workers_ai", decryptedJson);
  if (!list?.length) {
    return [];
  }
  return list.map((credentials) =>
    credentials.provider === "cloudflare_workers_ai" ? credentials.accountId : ""
  );
}

export function extractCloudflareAccountId(decryptedJson: string): string | null {
  const accountIds = extractCloudflareAccountIds(decryptedJson);
  const primary = accountIds[0]?.trim();
  return primary || null;
}

function serializeCredentialItem(credentials: LlmProviderCredentials): Record<string, string> {
  if (credentials.provider === "cloudflare_workers_ai") {
    return {
      accountId: credentials.accountId,
      apiToken: credentials.apiToken,
    };
  }
  return { apiKey: credentials.apiKey };
}

export function serializeLlmProviderCredentialsList(list: LlmProviderCredentials[]): string {
  if (list.length === 0 || list.length > LLM_PROVIDER_MAX_CREDENTIALS) {
    throw new Error(`LLM credentials list must have 1–${LLM_PROVIDER_MAX_CREDENTIALS} entries`);
  }
  return JSON.stringify({
    credentials: list.map(serializeCredentialItem),
  });
}

export function serializeLlmProviderCredentials(credentials: LlmProviderCredentials): string {
  return serializeLlmProviderCredentialsList([credentials]);
}
