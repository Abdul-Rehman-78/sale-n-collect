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

export const LLM_PROVIDER_MAX_CREDENTIALS = 10;

export type LlmCapabilityPriorities = Partial<Record<LlmCapability, LlmProvider[]>>;

export type LlmProviderModelsMap = Partial<
  Record<LlmProvider, Partial<Record<LlmCapability, string>>>
>;

const PURCHASE_IMPORT_TEXT_PROVIDERS: LlmProvider[] = [
  "firecrawl",
  "gemini",
  "openai",
  "cloudflare_workers_ai",
  "groq",
  "mistral",
  "cerebras",
];
const PURCHASE_IMPORT_VISION_PROVIDERS: LlmProvider[] = ["gemini", "openai", "cloudflare_workers_ai"];
const INSIGHTS_NARRATION_PROVIDERS: LlmProvider[] = [
  "gemini",
  "openai",
  "groq",
  "cloudflare_workers_ai",
  "mistral",
  "cerebras",
];
const BUSINESS_REPORT_NARRATION_PROVIDERS: LlmProvider[] = [...INSIGHTS_NARRATION_PROVIDERS];
const WHATSAPP_AUTO_REPLY_PROVIDERS: LlmProvider[] = [...INSIGHTS_NARRATION_PROVIDERS];
const KNOWLEDGE_EMBEDDING_PROVIDERS: LlmProvider[] = ["gemini", "cloudflare_workers_ai"];
const WHATSAPP_MEDIA_VISION_PROVIDERS: LlmProvider[] = ["gemini", "cloudflare_workers_ai", "openai"];
const WHATSAPP_VOICE_TRANSCRIPTION_PROVIDERS: LlmProvider[] = [
  "groq",
  "cloudflare_workers_ai",
  "gemini",
  "openai",
];

export const DEFAULT_LLM_CAPABILITY_PRIORITIES: Record<LlmCapability, LlmProvider[]> = {
  purchase_import_text: PURCHASE_IMPORT_TEXT_PROVIDERS,
  purchase_import_vision: PURCHASE_IMPORT_VISION_PROVIDERS,
  insights_narration: INSIGHTS_NARRATION_PROVIDERS,
  insights_assistant: INSIGHTS_NARRATION_PROVIDERS,
  business_report_narration: BUSINESS_REPORT_NARRATION_PROVIDERS,
  name_translation: INSIGHTS_NARRATION_PROVIDERS,
  hs_code_selection: INSIGHTS_NARRATION_PROVIDERS,
  whatsapp_auto_reply: WHATSAPP_AUTO_REPLY_PROVIDERS,
  knowledge_embedding: KNOWLEDGE_EMBEDDING_PROVIDERS,
  whatsapp_media_vision: WHATSAPP_MEDIA_VISION_PROVIDERS,
  whatsapp_voice_transcription: WHATSAPP_VOICE_TRANSCRIPTION_PROVIDERS,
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
    whatsapp_media_vision: "@cf/meta/llama-3.2-11b-vision-instruct",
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

const CAPABILITY_PROVIDER_MATRIX: Record<LlmCapability, readonly LlmProvider[]> = {
  purchase_import_text: PURCHASE_IMPORT_TEXT_PROVIDERS,
  purchase_import_vision: PURCHASE_IMPORT_VISION_PROVIDERS,
  insights_narration: INSIGHTS_NARRATION_PROVIDERS,
  insights_assistant: INSIGHTS_NARRATION_PROVIDERS,
  business_report_narration: BUSINESS_REPORT_NARRATION_PROVIDERS,
  name_translation: INSIGHTS_NARRATION_PROVIDERS,
  hs_code_selection: INSIGHTS_NARRATION_PROVIDERS,
  whatsapp_auto_reply: WHATSAPP_AUTO_REPLY_PROVIDERS,
  knowledge_embedding: KNOWLEDGE_EMBEDDING_PROVIDERS,
  whatsapp_media_vision: WHATSAPP_MEDIA_VISION_PROVIDERS,
  whatsapp_voice_transcription: WHATSAPP_VOICE_TRANSCRIPTION_PROVIDERS,
};

export function listLlmProvidersSupportingCapability(capability: LlmCapability): LlmProvider[] {
  return [...CAPABILITY_PROVIDER_MATRIX[capability]];
}

export function providerSupportsPurchaseImport(provider: LlmProvider): boolean {
  return LLM_CAPABILITY_KEYS.some((capability) =>
    listLlmProvidersSupportingCapability(capability).includes(provider),
  );
}

export function resolveCapabilityPriorityList(
  capability: LlmCapability,
  priorities: LlmCapabilityPriorities,
): LlmProvider[] {
  const override = priorities[capability];
  if (override?.length) {
    const allowed = new Set(CAPABILITY_PROVIDER_MATRIX[capability]);
    const filtered = override.filter((provider) => allowed.has(provider));
    if (filtered.length) {
      return filtered;
    }
  }
  return [...DEFAULT_LLM_CAPABILITY_PRIORITIES[capability]];
}

export function resolveAllCapabilityPriorities(
  priorities: LlmCapabilityPriorities,
): Record<LlmCapability, LlmProvider[]> {
  return Object.fromEntries(
    LLM_CAPABILITY_KEYS.map((capability) => [
      capability,
      resolveCapabilityPriorityList(capability, priorities),
    ]),
  ) as Record<LlmCapability, LlmProvider[]>;
}

export type LlmProviderConfiguredCheck = (provider: LlmProvider) => boolean;

/** Priority chain for UI: configured providers only, preserving saved order. */
export function resolveConfiguredCapabilityPriorityList(
  capability: LlmCapability,
  priorities: LlmCapabilityPriorities,
  isConfigured: LlmProviderConfiguredCheck,
): LlmProvider[] {
  const full = resolveCapabilityPriorityList(capability, priorities);
  const allowed = listLlmProvidersSupportingCapability(capability);
  const allowedSet = new Set(allowed);
  const visible: LlmProvider[] = [];
  const seen = new Set<LlmProvider>();

  for (const provider of full) {
    if (allowedSet.has(provider) && isConfigured(provider) && !seen.has(provider)) {
      visible.push(provider);
      seen.add(provider);
    }
  }
  for (const provider of allowed) {
    if (isConfigured(provider) && !seen.has(provider)) {
      visible.push(provider);
      seen.add(provider);
    }
  }
  return visible;
}

export function resolveConfiguredCapabilityPriorities(
  priorities: LlmCapabilityPriorities,
  isConfigured: LlmProviderConfiguredCheck,
): Record<LlmCapability, LlmProvider[]> {
  return Object.fromEntries(
    LLM_CAPABILITY_KEYS.map((capability) => [
      capability,
      resolveConfiguredCapabilityPriorityList(capability, priorities, isConfigured),
    ]),
  ) as Record<LlmCapability, LlmProvider[]>;
}

export function resolveProviderModel(
  provider: LlmProvider,
  capability: LlmCapability,
  models: LlmProviderModelsMap,
): string | null {
  const trimmed = models[provider]?.[capability]?.trim();
  if (trimmed) {
    return trimmed;
  }
  const fallback = DEFAULT_LLM_PROVIDER_MODELS[provider][capability]?.trim();
  return fallback || null;
}

export const LLM_CAPABILITY_LABELS: Record<LlmCapability, string> = {
  purchase_import_text: "Purchase Import Digital PDF",
  purchase_import_vision: "Purchase Import Scan and Handwriting",
  insights_narration: "Insights Highlights (AI)",
  insights_assistant: "Insights Assistant (AI)",
  business_report_narration: "Business Report (AI)",
  name_translation: "Display Name Translation (AI)",
  hs_code_selection: "HS Code Selection (AI)",
  whatsapp_auto_reply: "WhatsApp Automated Replies",
  knowledge_embedding: "WhatsApp Knowledge Embeddings",
  whatsapp_media_vision: "WhatsApp Payment Receipt Vision",
  whatsapp_voice_transcription: "WhatsApp Voice Transcription",
};

export const LLM_PROVIDER_LABELS: Record<LlmProvider, string> = {
  openai: "OpenAI",
  groq: "Groq",
  gemini: "Google Gemini",
  cloudflare_workers_ai: "Cloudflare Workers AI",
  mistral: "Mistral",
  cerebras: "Cerebras",
  firecrawl: "Firecrawl",
};
