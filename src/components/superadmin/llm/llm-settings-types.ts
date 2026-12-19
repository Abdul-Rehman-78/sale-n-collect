import type {
  CredentialSlotPatch,
  ProviderSecretSlotsDraft,
} from "@/components/superadmin/llm/llm-credential-slots";
import type {
  LlmCapability,
  LlmCapabilityPriorities,
  LlmProvider,
  LlmProviderModelsMap,
} from "@/components/superadmin/llm/llm-ui-config";

export type LlmCredentialSlotView = {
  index: number;
  configured: boolean;
};

export type LlmProviderKeyStatus = {
  configured: boolean;
  credentialCount: number;
  envBacked?: boolean;
  accountId?: string;
  accountIds?: string[];
  slots?: LlmCredentialSlotView[];
};

export type LlmEffectiveScope = "app" | "company";

export type AppLlmSettingsView = {
  capabilityPriorities: LlmCapabilityPriorities;
  providerModels: LlmProviderModelsMap;
  providers: Record<LlmProvider, LlmProviderKeyStatus>;
  updatedAt: string | null;
  updatedBy?: string | null;
};

export type CompanyLlmSettingsView = AppLlmSettingsView & {
  useAppDefaults: boolean;
  effectiveScope: LlmEffectiveScope;
};

export type LlmProviderSecretPatch =
  | { credentials: CredentialSlotPatch[] }
  | { apiKey: string }
  | { accountId: string; apiToken: string }
  | null;

export type AppLlmSettingsPatch = {
  providerSecrets?: Partial<Record<LlmProvider, LlmProviderSecretPatch>>;
  capabilityPriorities?: LlmCapabilityPriorities;
  providerModels?: LlmProviderModelsMap;
};

export type CompanyLlmSettingsPatch = AppLlmSettingsPatch & {
  useAppDefaults?: boolean;
};

export type ProviderTestState = {
  status: "idle" | "loading" | "success" | "error";
  message?: string;
};

export type { ProviderSecretSlotsDraft };
