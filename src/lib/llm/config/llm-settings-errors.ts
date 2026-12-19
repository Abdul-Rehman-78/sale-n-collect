import type { LlmCapability } from "./llm-provider-fields";

export type LlmSettingsErrorCode = "LLM_CONFIG_NOT_FOUND" | "LLM_PROVIDER_KEY_MISSING";

export interface LlmSettingsErrorMetadata {
  capability: LlmCapability;
  scope: "app" | "company";
  useAppDefaults?: boolean;
  tenantId?: string;
  attemptedProviders?: string[];
}

export class LlmSettingsError extends Error {
  readonly code: LlmSettingsErrorCode;
  readonly metadata: LlmSettingsErrorMetadata;

  constructor(code: LlmSettingsErrorCode, message: string, metadata: LlmSettingsErrorMetadata) {
    super(message);
    this.name = "LlmSettingsError";
    this.code = code;
    this.metadata = metadata;
  }
}

export function llmConfigNotFound(
  capability: LlmCapability,
  scope: "app" | "company",
  metadata?: Omit<LlmSettingsErrorMetadata, "capability" | "scope">
): LlmSettingsError {
  return new LlmSettingsError(
    "LLM_CONFIG_NOT_FOUND",
    `No LLM configuration is available for capability "${capability}" at ${scope} scope`,
    {
      capability,
      scope,
      ...metadata,
    }
  );
}

export function llmProviderKeyMissing(
  capability: LlmCapability,
  scope: "app" | "company",
  metadata?: Omit<LlmSettingsErrorMetadata, "capability" | "scope">
): LlmSettingsError {
  return new LlmSettingsError(
    "LLM_PROVIDER_KEY_MISSING",
    `No configured provider keys are available for capability "${capability}" at ${scope} scope`,
    {
      capability,
      scope,
      ...metadata,
    }
  );
}

export const LLM_ENCRYPTION_KEY_NOT_CONFIGURED_CODE = "EncryptionKeyNotConfigured" as const;

export function llmBadRequest(message: string): never {
  const error = new Error(message);
  error.name = "LlmBadRequestError";
  throw error;
}

export function llmSecretsCryptoErrorToApiMessage(error: Error): string {
  if (error.message.includes("LLM_SECRETS_ENCRYPTION_KEY is not configured")) {
    return "LLM provider secrets encryption is not configured on the server. Set LLM_SECRETS_ENCRYPTION_KEY in the environment.";
  }
  return error.message;
}

const CAPABILITY_LABELS: Record<LlmCapability, string> = {
  purchase_import_text: "purchase import (digital PDF)",
  purchase_import_vision: "purchase import (scan and handwriting)",
  insights_narration: "Insights narration",
  insights_assistant: "Insights assistant",
  business_report_narration: "Business report narration",
  name_translation: "Display name translation",
  hs_code_selection: "HS code selection",
  whatsapp_auto_reply: "WhatsApp automated replies",
  knowledge_embedding: "WhatsApp knowledge embeddings",
  whatsapp_media_vision: "WhatsApp payment receipt vision",
  whatsapp_voice_transcription: "WhatsApp voice transcription",
};

export function llmSettingsErrorToApiMessage(error: LlmSettingsError): string {
  const capabilityLabel = CAPABILITY_LABELS[error.metadata.capability] ?? error.metadata.capability;
  const scopeLabel = error.metadata.scope === "company" ? "company" : "platform";

  switch (error.code) {
    case "LLM_CONFIG_NOT_FOUND":
      return `No LLM configuration is available for ${capabilityLabel} at ${scopeLabel} scope.`;
    case "LLM_PROVIDER_KEY_MISSING": {
      const providers = error.metadata.attemptedProviders?.join(", ");
      return providers
        ? `LLM provider keys are not configured for ${capabilityLabel} (tried: ${providers}).`
        : `LLM provider keys are not configured for ${capabilityLabel}.`;
    }
    default:
      return error.message;
  }
}
