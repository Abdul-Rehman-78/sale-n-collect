import "server-only";

import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";
import {
  isLlmCapability,
  isLlmProvider,
  LLM_PROVIDER_MAX_CREDENTIALS,
  parseLlmProviderCredentialsList,
  serializeLlmProviderCredentialsList,
  type AppLlmProviderSettingsRow,
  type CompanyLlmProviderSettingsRow,
  type LlmCapability,
  type LlmCapabilityPriorities,
  type LlmProvider,
  type LlmProviderCredentials,
  type LlmProviderModelsMap,
  type LlmProviderSecretsMap,
} from "@/lib/llm/config/llm-provider-fields";
import {
  buildLlmConnectionTestSuccessMessage,
  resolveLlmConnectionTestModel,
  runLlmProviderConnectionTest,
} from "@/lib/llm/config/llm-provider-connection-test";
import {
  isLlmProviderSupportedForCapability,
  resolveEffectiveLlmSettingsSnapshot,
} from "@/lib/llm/config/llm-provider-support-matrix";
import { envBootstrapPlaintextForProvider } from "@/lib/llm/config/env-bootstrap";
import { llmBadRequest } from "@/lib/llm/config/llm-settings-errors";
import { visionModelRejectionReason } from "@/lib/llm/config/llm-vision-model-guard";
import { loadAppRow as loadSharedAppRow } from "@/lib/llm/admin/llm-settings-data";
import {
  assertViewHasNoSecrets,
  buildEffectivePriorities,
  type LlmSettingsView,
  redactProviderSecretsForView,
} from "@/lib/llm/admin/llm-settings-view";
import { decryptLlmSecret, encryptLlmSecret } from "@/lib/security/llm-secrets-crypto";
import { getSupabase } from "@/lib/supabase/server";
import { runUnscoped } from "@/lib/tenant-scope";

const COMPANY_TABLE = "CompanyLlmProviderSettings";

export type CompanyLlmCredentialSlotPatch =
  | { apiKey: string }
  | { accountId: string; apiToken: string }
  | { keepExisting: true };

export type CompanyLlmProviderSecretPatch =
  | { credentials: CompanyLlmCredentialSlotPatch[] }
  | { apiKey: string }
  | { accountId: string; apiToken: string }
  | null;

export type CompanyLlmSettingsPatch = {
  useAppDefaults?: boolean;
  capabilityPriorities?: LlmCapabilityPriorities;
  providerModels?: LlmProviderModelsMap;
  providerSecrets?: Partial<Record<LlmProvider, CompanyLlmProviderSecretPatch>>;
};

export type CompanyLlmConnectionTestResult = {
  success: boolean;
  provider: LlmProvider;
  capability: LlmCapability;
  effectiveScope: "app" | "company";
  useAppDefaults: boolean;
  model: string | null;
  credentialIndex?: number;
  message?: string;
  error?: string;
  envBacked?: boolean;
};

async function assertCompanyExists(tenantId: string): Promise<void> {
  const company = await runUnscoped(() => db.company.findFirst({ where: { tenantId } }));
  if (!company) {
    llmBadRequest("Company not found");
  }
}

async function loadCompanyLlmProviderSettings(
  tenantId: string
): Promise<CompanyLlmProviderSettingsRow | null> {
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

function buildCompanyLlmSettingsView(input: {
  tenantId: string;
  appSettings: AppLlmProviderSettingsRow | null;
  companySettings: CompanyLlmProviderSettingsRow | null;
}): LlmSettingsView {
  const useAppDefaults = input.companySettings?.useAppDefaults ?? true;
  const effective = resolveEffectiveLlmSettingsSnapshot({
    tenantId: input.tenantId,
    appSettings: input.appSettings,
    companySettings: input.companySettings,
  });

  const view: LlmSettingsView = {
    priorities: buildEffectivePriorities(effective.capabilityPriorities),
    models: effective.providerModels,
    providers: redactProviderSecretsForView(effective.providerSecrets),
    updatedAt: useAppDefaults
      ? input.appSettings?.updatedAt ?? null
      : input.companySettings?.updatedAt ?? null,
    updatedBy: useAppDefaults
      ? input.appSettings?.updatedBy ?? null
      : input.companySettings?.updatedBy ?? null,
    useAppDefaults,
    effectiveScope: effective.scope,
  };
  assertViewHasNoSecrets(view);
  return view;
}

function validateCapabilityPriorities(priorities: LlmCapabilityPriorities): void {
  for (const [capability, providers] of Object.entries(priorities)) {
    if (!isLlmCapability(capability)) {
      llmBadRequest(`Invalid LLM capability: ${capability}`);
    }
    if (!Array.isArray(providers)) {
      llmBadRequest(`Capability priorities for "${capability}" must be an array`);
    }
    for (const provider of providers) {
      if (!isLlmProvider(provider)) {
        llmBadRequest(`Invalid LLM provider in "${capability}" priorities: ${provider}`);
      }
      if (!isLlmProviderSupportedForCapability(provider, capability)) {
        llmBadRequest(`Provider "${provider}" does not support capability "${capability}"`);
      }
    }
    if (new Set(providers).size !== providers.length) {
      llmBadRequest(`Duplicate providers in "${capability}" priority list`);
    }
  }
}

function validateProviderModels(models: LlmProviderModelsMap): void {
  for (const [provider, capabilityModels] of Object.entries(models)) {
    if (!isLlmProvider(provider)) {
      llmBadRequest(`Invalid LLM provider in models: ${provider}`);
    }
    if (!capabilityModels || typeof capabilityModels !== "object") {
      llmBadRequest(`Provider models for "${provider}" must be an object`);
    }
    for (const [capability, model] of Object.entries(capabilityModels)) {
      if (!isLlmCapability(capability)) {
        llmBadRequest(`Invalid LLM capability in "${provider}" models: ${capability}`);
      }
      if (typeof model !== "string" || !model.trim()) {
        llmBadRequest(`Model for "${provider}" / "${capability}" must be a non-empty string`);
      }
      if (!isLlmProviderSupportedForCapability(provider, capability)) {
        llmBadRequest(`Provider "${provider}" does not support capability "${capability}"`);
      }
      const visionReason = visionModelRejectionReason(provider, capability, model);
      if (visionReason) {
        llmBadRequest(visionReason);
      }
    }
  }
}

function isKeepExistingSlot(slot: CompanyLlmCredentialSlotPatch): slot is { keepExisting: true } {
  return (
    slot != null &&
    typeof slot === "object" &&
    "keepExisting" in slot &&
    (slot as { keepExisting?: unknown }).keepExisting === true
  );
}

function normalizeCompanySecretPatchToSlots(
  patch: Exclude<CompanyLlmProviderSecretPatch, null>
): CompanyLlmCredentialSlotPatch[] {
  if ("credentials" in patch && Array.isArray(patch.credentials)) {
    return patch.credentials;
  }
  return [patch as CompanyLlmCredentialSlotPatch];
}

function resolveCompanyCredentialFromSlot(
  provider: LlmProvider,
  slot: CompanyLlmCredentialSlotPatch,
  existingAtIndex: LlmProviderCredentials | undefined,
  index: number
): LlmProviderCredentials {
  if (isKeepExistingSlot(slot)) {
    if (!existingAtIndex) {
      llmBadRequest(
        `Cannot keepExisting credential slot ${index} for "${provider}": no stored credential at that index`
      );
    }
    return existingAtIndex;
  }

  if (provider === "cloudflare_workers_ai") {
    if (!("accountId" in slot) || !("apiToken" in slot)) {
      llmBadRequest("Cloudflare Workers AI secrets require non-empty accountId and apiToken");
    }
    const accountId = typeof slot.accountId === "string" ? slot.accountId.trim() : "";
    const apiToken = typeof slot.apiToken === "string" ? slot.apiToken.trim() : "";
    if (!accountId || !apiToken) {
      llmBadRequest("Cloudflare Workers AI secrets require non-empty accountId and apiToken");
    }
    return { provider, accountId, apiToken };
  }

  if (!("apiKey" in slot) || typeof slot.apiKey !== "string" || !slot.apiKey.trim()) {
    llmBadRequest(`Provider "${provider}" secret requires a non-empty apiKey`);
  }
  return { provider, apiKey: slot.apiKey.trim() };
}

function validateProviderSecretPatch(provider: LlmProvider, patch: CompanyLlmProviderSecretPatch): void {
  if (patch === null) {
    return;
  }

  const slots = normalizeCompanySecretPatchToSlots(patch);
  if (slots.length === 0 || slots.length > LLM_PROVIDER_MAX_CREDENTIALS) {
    llmBadRequest(
      `Provider "${provider}" credentials must have 1–${LLM_PROVIDER_MAX_CREDENTIALS} entries`
    );
  }

  for (const slot of slots) {
    if (isKeepExistingSlot(slot)) {
      continue;
    }
    if (provider === "cloudflare_workers_ai") {
      if (!("accountId" in slot) || !("apiToken" in slot)) {
        llmBadRequest("Cloudflare Workers AI secrets require non-empty accountId and apiToken");
      }
      if (
        typeof slot.accountId !== "string" ||
        !slot.accountId.trim() ||
        typeof slot.apiToken !== "string" ||
        !slot.apiToken.trim()
      ) {
        llmBadRequest("Cloudflare Workers AI secrets require non-empty accountId and apiToken");
      }
      continue;
    }
    if (!("apiKey" in slot) || typeof slot.apiKey !== "string" || !slot.apiKey.trim()) {
      llmBadRequest(`Provider "${provider}" secret requires a non-empty apiKey`);
    }
  }
}

function mergeCapabilityPriorities(
  existing: LlmCapabilityPriorities,
  patch: LlmCapabilityPriorities | undefined
): LlmCapabilityPriorities {
  if (!patch) {
    return existing;
  }
  return { ...existing, ...patch };
}

function mergeProviderModels(
  existing: LlmProviderModelsMap,
  patch: LlmProviderModelsMap | undefined
): LlmProviderModelsMap {
  if (!patch) {
    return existing;
  }

  const merged: LlmProviderModelsMap = { ...existing };
  for (const [provider, capabilityModels] of Object.entries(patch)) {
    merged[provider as LlmProvider] = {
      ...(merged[provider as LlmProvider] ?? {}),
      ...capabilityModels,
    };
  }
  return merged;
}

function mergeProviderSecrets(
  existing: LlmProviderSecretsMap,
  patch: CompanyLlmSettingsPatch["providerSecrets"]
): LlmProviderSecretsMap {
  if (!patch) {
    return existing;
  }

  const merged: LlmProviderSecretsMap = { ...existing };
  for (const [providerKey, secretPatch] of Object.entries(patch)) {
    if (!isLlmProvider(providerKey)) {
      llmBadRequest(`Invalid LLM provider in secrets patch: ${providerKey}`);
    }

    validateProviderSecretPatch(providerKey, secretPatch as CompanyLlmProviderSecretPatch);

    if (secretPatch === null) {
      delete merged[providerKey];
      continue;
    }

    const slots = normalizeCompanySecretPatchToSlots(secretPatch);
    let existingList: LlmProviderCredentials[] = [];
    const existingCiphertext = existing[providerKey];
    if (existingCiphertext?.trim()) {
      try {
        existingList =
          parseLlmProviderCredentialsList(providerKey, decryptLlmSecret(existingCiphertext)) ?? [];
      } catch {
        existingList = [];
      }
    }

    const resolved = slots.map((slot, index) =>
      resolveCompanyCredentialFromSlot(providerKey, slot, existingList[index], index)
    );
    merged[providerKey] = encryptLlmSecret(serializeLlmProviderCredentialsList(resolved));
  }

  return merged;
}

function hasOverrideFields(patch: CompanyLlmSettingsPatch): boolean {
  return (
    patch.capabilityPriorities !== undefined ||
    patch.providerModels !== undefined ||
    patch.providerSecrets !== undefined
  );
}

export async function getCompanyLlmSettingsView(tenantId: string): Promise<LlmSettingsView> {
  await assertCompanyExists(tenantId);

  const [appSettings, companySettings] = await Promise.all([
    loadSharedAppRow(),
    loadCompanyLlmProviderSettings(tenantId),
  ]);

  return buildCompanyLlmSettingsView({ tenantId, appSettings, companySettings });
}

export async function patchCompanyLlmSettings(params: {
  tenantId: string;
  actorUserId: string;
  patch: CompanyLlmSettingsPatch;
}): Promise<LlmSettingsView> {
  await assertCompanyExists(params.tenantId);

  const hasUseAppDefaults = params.patch.useAppDefaults !== undefined;
  const hasOverrides = hasOverrideFields(params.patch);

  if (!hasUseAppDefaults && !hasOverrides) {
    llmBadRequest("No valid company LLM settings updates provided");
  }

  if (params.patch.capabilityPriorities) {
    validateCapabilityPriorities(params.patch.capabilityPriorities);
  }
  if (params.patch.providerModels) {
    validateProviderModels(params.patch.providerModels);
  }
  if (params.patch.providerSecrets) {
    for (const [providerKey, secretPatch] of Object.entries(params.patch.providerSecrets)) {
      if (!isLlmProvider(providerKey)) {
        llmBadRequest(`Invalid LLM provider in secrets patch: ${providerKey}`);
      }
      validateProviderSecretPatch(providerKey, secretPatch as CompanyLlmProviderSecretPatch);
    }
  }

  const [appSettings, existingCompanySettings] = await Promise.all([
    loadSharedAppRow(),
    loadCompanyLlmProviderSettings(params.tenantId),
  ]);

  const currentUseAppDefaults = existingCompanySettings?.useAppDefaults ?? true;
  const targetUseAppDefaults = params.patch.useAppDefaults ?? currentUseAppDefaults;

  if (targetUseAppDefaults && hasOverrides) {
    llmBadRequest(
      "Company override fields cannot be updated while useAppDefaults is enabled. Disable inherit first."
    );
  }

  if (currentUseAppDefaults && hasOverrides && params.patch.useAppDefaults !== false) {
    llmBadRequest(
      "Company override fields require useAppDefaults=false or disabling inherit in the same request."
    );
  }

  const now = nowIso();
  const nextRow: CompanyLlmProviderSettingsRow = {
    tenantId: params.tenantId,
    useAppDefaults: targetUseAppDefaults,
    capabilityPriorities: existingCompanySettings?.capabilityPriorities ?? {},
    providerSecrets: existingCompanySettings?.providerSecrets ?? {},
    providerModels: existingCompanySettings?.providerModels ?? {},
    updatedAt: now,
    updatedBy: params.actorUserId,
  };

  if (!targetUseAppDefaults) {
    nextRow.capabilityPriorities = mergeCapabilityPriorities(
      nextRow.capabilityPriorities,
      params.patch.capabilityPriorities
    );
    nextRow.providerModels = mergeProviderModels(nextRow.providerModels, params.patch.providerModels);
    nextRow.providerSecrets = mergeProviderSecrets(nextRow.providerSecrets, params.patch.providerSecrets);
  }

  const { error } = await getSupabase().from(COMPANY_TABLE).upsert(
    {
      tenantId: nextRow.tenantId,
      useAppDefaults: nextRow.useAppDefaults,
      capabilityPriorities: nextRow.capabilityPriorities,
      providerSecrets: nextRow.providerSecrets,
      providerModels: nextRow.providerModels,
      updatedBy: params.actorUserId,
      updatedAt: now,
      createdAt: existingCompanySettings?.createdAt ?? now,
    },
    { onConflict: "tenantId" }
  );

  if (error) {
    throw error;
  }

  return buildCompanyLlmSettingsView({
    tenantId: params.tenantId,
    appSettings,
    companySettings: nextRow,
  });
}

export function resolveCompanyLlmTestScope(tenantId: string, useAppDefaults: boolean): string {
  return useAppDefaults ? "platform" : tenantId;
}

export async function getCompanyLlmTestScope(tenantId: string): Promise<string> {
  const companySettings = await loadCompanyLlmProviderSettings(tenantId);
  return resolveCompanyLlmTestScope(tenantId, companySettings?.useAppDefaults ?? true);
}

/** Every effective credential for a provider at a company, for the staged test suite. */
export async function loadCompanyProviderCredentialListForSuite(
  tenantId: string,
  provider: LlmProvider,
): Promise<{
  credentialsList: LlmProviderCredentials[];
  models: LlmProviderModelsMap;
  envBacked: boolean;
  effectiveScope: "app" | "company";
}> {
  await assertCompanyExists(tenantId);
  const [appSettings, companySettings] = await Promise.all([
    loadSharedAppRow(),
    loadCompanyLlmProviderSettings(tenantId),
  ]);
  const effective = resolveEffectiveLlmSettingsSnapshot({ tenantId, appSettings, companySettings });
  const ciphertext = effective.providerSecrets[provider]?.trim();

  if (ciphertext) {
    let decryptedJson: string;
    try {
      decryptedJson = decryptLlmSecret(ciphertext);
    } catch {
      llmBadRequest(`Stored credentials for "${provider}" could not be decrypted`);
    }
    const credentialsList = parseLlmProviderCredentialsList(provider, decryptedJson);
    if (!credentialsList?.length) {
      llmBadRequest(`Stored credentials for "${provider}" are invalid`);
    }
    return {
      credentialsList,
      models: effective.providerModels,
      envBacked: false,
      effectiveScope: effective.scope,
    };
  }

  const envPlaintext = envBootstrapPlaintextForProvider(provider);
  if (!envPlaintext) {
    llmBadRequest(`Provider "${provider}" has no saved key at ${effective.scope} scope.`);
  }
  const credentialsList = parseLlmProviderCredentialsList(provider, envPlaintext);
  if (!credentialsList?.length) {
    llmBadRequest(`Environment credentials for "${provider}" are invalid`);
  }
  return {
    credentialsList,
    models: effective.providerModels,
    envBacked: true,
    effectiveScope: effective.scope,
  };
}

export async function testCompanyLlmProviderConnection(params: {
  tenantId: string;
  provider: LlmProvider;
  capability?: LlmCapability;
  credentialIndex?: number;
}): Promise<CompanyLlmConnectionTestResult> {
  await assertCompanyExists(params.tenantId);

  if (!isLlmProvider(params.provider)) {
    llmBadRequest(`Invalid LLM provider: ${params.provider}`);
  }

  const capability =
    params.capability ??
    (isLlmProviderSupportedForCapability(params.provider, "purchase_import_text")
      ? "purchase_import_text"
      : "purchase_import_vision");

  if (!isLlmCapability(capability)) {
    llmBadRequest(`Invalid LLM capability: ${capability}`);
  }

  const [appSettings, companySettings] = await Promise.all([
    loadSharedAppRow(),
    loadCompanyLlmProviderSettings(params.tenantId),
  ]);

  const effective = resolveEffectiveLlmSettingsSnapshot({
    tenantId: params.tenantId,
    appSettings,
    companySettings,
  });

  const model = resolveLlmConnectionTestModel({
    provider: params.provider,
    capability,
    models: effective.providerModels,
  });

  if (!isLlmProviderSupportedForCapability(params.provider, capability)) {
    return {
      success: false,
      provider: params.provider,
      capability,
      effectiveScope: effective.scope,
      useAppDefaults: effective.useAppDefaults,
      model,
      error: `Provider "${params.provider}" does not support capability "${capability}"`,
    };
  }

  const ciphertext = effective.providerSecrets[params.provider]?.trim();
  let envBacked = false;
  let decryptedJson: string | null = null;

  if (ciphertext) {
    try {
      decryptedJson = decryptLlmSecret(ciphertext);
    } catch (error) {
      return {
        success: false,
        provider: params.provider,
        capability,
        effectiveScope: effective.scope,
        useAppDefaults: effective.useAppDefaults,
        model,
        error: error instanceof Error ? error.message : "Failed to decrypt provider credentials",
      };
    }
  } else {
    const envPlaintext = envBootstrapPlaintextForProvider(params.provider);
    if (!envPlaintext) {
      return {
        success: false,
        provider: params.provider,
        capability,
        effectiveScope: effective.scope,
        useAppDefaults: effective.useAppDefaults,
        model,
        error: `No configured credentials for provider "${params.provider}" at ${effective.scope} scope`,
      };
    }
    decryptedJson = envPlaintext;
    envBacked = true;
  }

  const credentialsList = parseLlmProviderCredentialsList(params.provider, decryptedJson);
  if (!credentialsList?.length) {
    return {
      success: false,
      provider: params.provider,
      capability,
      effectiveScope: effective.scope,
      useAppDefaults: effective.useAppDefaults,
      model,
      error: "Stored provider credentials are invalid",
    };
  }

  const credentialIndex =
    typeof params.credentialIndex === "number" && Number.isInteger(params.credentialIndex)
      ? params.credentialIndex
      : 0;
  if (credentialIndex < 0 || credentialIndex >= credentialsList.length) {
    return {
      success: false,
      provider: params.provider,
      capability,
      effectiveScope: effective.scope,
      useAppDefaults: effective.useAppDefaults,
      model,
      error: `credentialIndex must be between 0 and ${credentialsList.length - 1} (got ${credentialIndex})`,
    };
  }

  const credentials = credentialsList[credentialIndex];
  if (!credentials) {
    return {
      success: false,
      provider: params.provider,
      capability,
      effectiveScope: effective.scope,
      useAppDefaults: effective.useAppDefaults,
      model,
      error: "Stored provider credentials are invalid",
    };
  }

  try {
    const message = await runLlmProviderConnectionTest({
      provider: params.provider,
      capability,
      credentials,
      model,
      envBacked,
    });
    return {
      success: true,
      provider: params.provider,
      capability,
      effectiveScope: effective.scope,
      useAppDefaults: effective.useAppDefaults,
      model,
      credentialIndex,
      envBacked,
      message,
    };
  } catch (error) {
    return {
      success: false,
      provider: params.provider,
      capability,
      effectiveScope: effective.scope,
      useAppDefaults: effective.useAppDefaults,
      model,
      credentialIndex,
      envBacked,
      error: error instanceof Error ? error.message : "Connection test failed",
    };
  }
}
