import type {
  AppLlmSettingsPatch,
  AppLlmSettingsView,
  CompanyLlmSettingsView,
} from "@/components/superadmin/llm/llm-settings-types";
import type {
  LlmCapability,
  LlmCapabilityPriorities,
  LlmProvider,
  LlmProviderModelsMap,
} from "@/components/superadmin/llm/llm-ui-config";

export function sanitizeProviderModels(models: LlmProviderModelsMap): LlmProviderModelsMap {
  const next: LlmProviderModelsMap = {};
  for (const [providerKey, capabilityModels] of Object.entries(models)) {
    if (!capabilityModels) {
      continue;
    }
    const provider = providerKey as LlmProvider;
    const cleaned: Partial<Record<LlmCapability, string>> = {};
    for (const [capabilityKey, model] of Object.entries(capabilityModels)) {
      const trimmed = typeof model === "string" ? model.trim() : "";
      if (trimmed) {
        cleaned[capabilityKey as LlmCapability] = trimmed;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      next[provider] = cleaned;
    }
  }
  return next;
}

export function providerModelsEqualForProvider(
  provider: LlmProvider,
  left: LlmProviderModelsMap,
  right: LlmProviderModelsMap,
): boolean {
  const leftSanitized = sanitizeProviderModels({ [provider]: left[provider] ?? {} });
  const rightSanitized = sanitizeProviderModels({ [provider]: right[provider] ?? {} });
  return (
    JSON.stringify(leftSanitized[provider] ?? {}) === JSON.stringify(rightSanitized[provider] ?? {})
  );
}

export function isCapabilityDirty(
  capability: LlmCapability,
  current: Record<LlmCapability, LlmProvider[]>,
  initial: Record<LlmCapability, LlmProvider[]>,
): boolean {
  return JSON.stringify(current[capability]) !== JSON.stringify(initial[capability]);
}

export function capabilityPrioritiesFromView(view: AppLlmSettingsView): LlmCapabilityPriorities {
  return view.capabilityPriorities ?? {};
}

export function normalizeSettingsView(view: AppLlmSettingsView): AppLlmSettingsView {
  return {
    ...view,
    capabilityPriorities: view.capabilityPriorities ?? {},
    providerModels: view.providerModels ?? {},
    providers: view.providers,
    updatedAt: view.updatedAt ?? null,
  };
}

export function normalizeCompanySettingsView(view: CompanyLlmSettingsView): CompanyLlmSettingsView {
  return {
    ...normalizeSettingsView(view),
    useAppDefaults: view.useAppDefaults,
    effectiveScope: view.effectiveScope,
  };
}

export type LlmActionFailure = { ok: false; message: string };

export function isActionFailure(value: unknown): value is LlmActionFailure {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    (value as LlmActionFailure).ok === false &&
    typeof (value as LlmActionFailure).message === "string"
  );
}

export function unwrapSettingsView<T extends AppLlmSettingsView>(result: T | LlmActionFailure): T {
  if (isActionFailure(result)) {
    throw new Error(result.message);
  }
  return result;
}

function unwrapPayload(result: unknown): unknown {
  if (isActionFailure(result)) {
    throw new Error(result.message);
  }
  if (result && typeof result === "object" && "data" in result) {
    return (result as { data: unknown }).data;
  }
  if (result && typeof result === "object" && "view" in result) {
    return (result as { view: unknown }).view;
  }
  return result;
}

type AgentLlmSettingsPayload = {
  priorities?: AppLlmSettingsView["capabilityPriorities"];
  models?: AppLlmSettingsView["providerModels"];
  capabilityPriorities?: AppLlmSettingsView["capabilityPriorities"];
  providerModels?: AppLlmSettingsView["providerModels"];
  providers: AppLlmSettingsView["providers"];
  updatedAt?: string | null;
  updatedBy?: string | null;
  useAppDefaults?: boolean;
  effectiveScope?: CompanyLlmSettingsView["effectiveScope"];
};

function mapAgentPayload(payload: AgentLlmSettingsPayload): AppLlmSettingsView {
  const capabilityPriorities =
    payload.capabilityPriorities ??
    (payload.priorities as AppLlmSettingsView["capabilityPriorities"] | undefined) ??
    {};
  const providerModels =
    payload.providerModels ??
    (payload.models as AppLlmSettingsView["providerModels"] | undefined) ??
    {};

  return normalizeSettingsView({
    capabilityPriorities,
    providerModels,
    providers: payload.providers,
    updatedAt: payload.updatedAt ?? null,
    updatedBy: payload.updatedBy ?? null,
  });
}

export function extractSettingsView(result: unknown): AppLlmSettingsView {
  return mapAgentPayload(unwrapPayload(result) as AgentLlmSettingsPayload);
}

export function extractCompanySettingsView(result: unknown): CompanyLlmSettingsView {
  const payload = unwrapPayload(result) as AgentLlmSettingsPayload;
  const base = mapAgentPayload(payload);
  return normalizeCompanySettingsView({
    ...base,
    useAppDefaults: payload.useAppDefaults ?? true,
    effectiveScope: payload.effectiveScope ?? (payload.useAppDefaults ? "app" : "company"),
  });
}

export function buildCapabilityPatch(
  capability: LlmCapability,
  capabilityPriorities: Record<LlmCapability, LlmProvider[]>,
): AppLlmSettingsPatch {
  return {
    capabilityPriorities: {
      [capability]: capabilityPriorities[capability],
    },
  };
}
