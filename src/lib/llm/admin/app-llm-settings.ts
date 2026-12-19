import "server-only";

import { nowIso } from "@/lib/format";
import {
  APP_LLM_PROVIDER_SETTINGS_ID,
  isLlmCapability,
  isLlmProvider,
  LLM_PROVIDER_MAX_CREDENTIALS,
  parseLlmProviderCredentialsList,
  serializeLlmProviderCredentialsList,
  type AppLlmProviderSettingsRow,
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
  listLlmProvidersSupportingCapability,
} from "@/lib/llm/config/llm-provider-support-matrix";
import { envBootstrapPlaintextForProvider } from "@/lib/llm/config/env-bootstrap";
import { llmBadRequest } from "@/lib/llm/config/llm-settings-errors";
import { visionModelRejectionReason } from "@/lib/llm/config/llm-vision-model-guard";
import {
  assertViewHasNoSecrets,
  buildEffectivePriorities,
  type LlmSettingsView,
  redactProviderSecretsForView,
} from "@/lib/llm/admin/llm-settings-view";
import { decryptLlmSecret, encryptLlmSecret } from "@/lib/security/llm-secrets-crypto";
import { loadAppRow } from "@/lib/llm/admin/llm-settings-data";
import { getSupabase } from "@/lib/supabase/server";

const TABLE = "AppLlmProviderSettings";

function mergeProviderModels(
  current: LlmProviderModelsMap,
  patch: LlmProviderModelsMap
): LlmProviderModelsMap {
  const next: LlmProviderModelsMap = { ...current };
  for (const [providerKey, capabilityModels] of Object.entries(patch)) {
    const provider = providerKey as LlmProvider;
    next[provider] = {
      ...(current[provider] ?? {}),
      ...capabilityModels,
    };
  }
  return next;
}

export type OpenAiStyleProviderSecretInput = {
  apiKey: string;
};

export type CloudflareProviderSecretInput = {
  accountId: string;
  apiToken: string;
};

export type ProviderCredentialSlotPatch =
  | OpenAiStyleProviderSecretInput
  | CloudflareProviderSecretInput
  | { keepExisting: true };

export type ProviderSecretPatch =
  | { credentials: ProviderCredentialSlotPatch[] }
  | OpenAiStyleProviderSecretInput
  | CloudflareProviderSecretInput
  | null;

export interface AppLlmSettingsPatch {
  providerSecrets?: Partial<Record<LlmProvider, ProviderSecretPatch>>;
  capabilityPriorities?: LlmCapabilityPriorities;
  providerModels?: LlmProviderModelsMap;
}

export type TestAppLlmProviderConnectionResult = {
  success: true;
  provider: LlmProvider;
  capability: LlmCapability;
  model: string | null;
  message: string;
  credentialIndex: number;
  envBacked?: boolean;
};

function toSettingsView(row: AppLlmProviderSettingsRow | null): LlmSettingsView {
  const view: LlmSettingsView = {
    priorities: buildEffectivePriorities(row?.capabilityPriorities),
    models: row?.providerModels ?? {},
    providers: redactProviderSecretsForView(row?.providerSecrets),
    updatedAt: row?.updatedAt ?? null,
    updatedBy: row?.updatedBy ?? null,
    effectiveScope: "app",
  };
  assertViewHasNoSecrets(view);
  return view;
}

async function loadAppLlmProviderSettingsRow(): Promise<AppLlmProviderSettingsRow | null> {
  return loadAppRow();
}

function defaultAppLlmProviderSettingsRow(): AppLlmProviderSettingsRow {
  return {
    id: APP_LLM_PROVIDER_SETTINGS_ID,
    capabilityPriorities: {},
    providerSecrets: {},
    providerModels: {},
  };
}

function validateCapabilityPrioritiesPatch(patch: LlmCapabilityPriorities): LlmCapabilityPriorities {
  const invalidCapabilities = Object.keys(patch).filter((key) => !isLlmCapability(key));
  if (invalidCapabilities.length > 0) {
    llmBadRequest(`Invalid capability keys: ${invalidCapabilities.join(", ")}`);
  }

  const normalized: LlmCapabilityPriorities = {};
  for (const [capabilityKey, providers] of Object.entries(patch)) {
    const capability = capabilityKey as LlmCapability;
    if (providers === undefined) {
      continue;
    }
    if (!Array.isArray(providers)) {
      llmBadRequest(`Capability "${capability}" priorities must be an array`);
    }

    const invalidProviders = providers.filter((provider) => !isLlmProvider(provider));
    if (invalidProviders.length > 0) {
      llmBadRequest(`Invalid provider keys for "${capability}": ${invalidProviders.join(", ")}`);
    }

    const seen = new Set<LlmProvider>();
    for (const provider of providers) {
      if (seen.has(provider)) {
        llmBadRequest(`Duplicate provider "${provider}" in "${capability}" priority list`);
      }
      if (!isLlmProviderSupportedForCapability(provider, capability)) {
        llmBadRequest(`Provider "${provider}" does not support capability "${capability}"`);
      }
      seen.add(provider);
    }

    normalized[capability] = [...providers];
  }

  return normalized;
}

function validateProviderModelsPatch(patch: LlmProviderModelsMap): LlmProviderModelsMap {
  const invalidProviders = Object.keys(patch).filter((key) => !isLlmProvider(key));
  if (invalidProviders.length > 0) {
    llmBadRequest(`Invalid provider keys: ${invalidProviders.join(", ")}`);
  }

  const normalized: LlmProviderModelsMap = {};
  for (const [providerKey, capabilityModels] of Object.entries(patch)) {
    const provider = providerKey as LlmProvider;
    if (capabilityModels === undefined) {
      continue;
    }
    if (!capabilityModels || typeof capabilityModels !== "object" || Array.isArray(capabilityModels)) {
      llmBadRequest(`Provider models for "${provider}" must be an object`);
    }

    const nextCapabilityModels: Partial<Record<LlmCapability, string>> = {};
    for (const [capabilityKey, model] of Object.entries(capabilityModels)) {
      if (!isLlmCapability(capabilityKey)) {
        llmBadRequest(`Invalid capability key "${capabilityKey}" for provider "${provider}"`);
      }
      if (typeof model !== "string" || !model.trim()) {
        llmBadRequest(`Model for "${provider}" / "${capabilityKey}" must be a non-empty string`);
      }
      if (!isLlmProviderSupportedForCapability(provider, capabilityKey)) {
        llmBadRequest(`Provider "${provider}" does not support capability "${capabilityKey}"`);
      }
      const visionReason = visionModelRejectionReason(provider, capabilityKey as LlmCapability, model);
      if (visionReason) {
        llmBadRequest(visionReason);
      }
      nextCapabilityModels[capabilityKey as LlmCapability] = model.trim();
    }

    normalized[provider] = nextCapabilityModels;
  }

  return normalized;
}

function isKeepExistingSlot(slot: ProviderCredentialSlotPatch): slot is { keepExisting: true } {
  return (
    slot != null &&
    typeof slot === "object" &&
    "keepExisting" in slot &&
    (slot as { keepExisting?: unknown }).keepExisting === true
  );
}

function normalizeSecretPatchToSlots(patch: Exclude<ProviderSecretPatch, null>): {
  slots: ProviderCredentialSlotPatch[];
} {
  if ("credentials" in patch && Array.isArray(patch.credentials)) {
    return { slots: patch.credentials };
  }
  return { slots: [patch as ProviderCredentialSlotPatch] };
}

function resolveCredentialFromSlot(
  provider: LlmProvider,
  slot: ProviderCredentialSlotPatch,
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
    const accountId =
      typeof (slot as CloudflareProviderSecretInput).accountId === "string"
        ? (slot as CloudflareProviderSecretInput).accountId.trim()
        : "";
    const apiToken =
      typeof (slot as CloudflareProviderSecretInput).apiToken === "string"
        ? (slot as CloudflareProviderSecretInput).apiToken.trim()
        : "";
    if (!accountId || !apiToken) {
      llmBadRequest("Cloudflare Workers AI credentials require both accountId and apiToken");
    }
    return { provider, accountId, apiToken };
  }

  const apiKey =
    typeof (slot as OpenAiStyleProviderSecretInput).apiKey === "string"
      ? (slot as OpenAiStyleProviderSecretInput).apiKey.trim()
      : "";
  if (!apiKey) {
    llmBadRequest(`Provider "${provider}" secret requires a non-empty apiKey`);
  }
  return { provider, apiKey };
}

function serializeProviderSecretPatch(
  provider: LlmProvider,
  patch: ProviderSecretPatch,
  existingCiphertext: string | undefined
): string | null {
  if (patch === null) {
    return null;
  }

  const { slots } = normalizeSecretPatchToSlots(patch);
  if (slots.length === 0 || slots.length > LLM_PROVIDER_MAX_CREDENTIALS) {
    llmBadRequest(
      `Provider "${provider}" credentials must have 1–${LLM_PROVIDER_MAX_CREDENTIALS} entries`
    );
  }

  let existingList: LlmProviderCredentials[] = [];
  if (existingCiphertext?.trim()) {
    try {
      existingList =
        parseLlmProviderCredentialsList(provider, decryptLlmSecret(existingCiphertext)) ?? [];
    } catch {
      existingList = [];
    }
  }

  const resolved = slots.map((slot, index) =>
    resolveCredentialFromSlot(provider, slot, existingList[index], index)
  );

  return encryptLlmSecret(serializeLlmProviderCredentialsList(resolved));
}

function applyProviderSecretsPatch(
  current: LlmProviderSecretsMap,
  patch: NonNullable<AppLlmSettingsPatch["providerSecrets"]>
): LlmProviderSecretsMap {
  const next: LlmProviderSecretsMap = { ...current };

  for (const [providerKey, secretPatch] of Object.entries(patch)) {
    if (!isLlmProvider(providerKey)) {
      llmBadRequest(`Invalid provider key: ${providerKey}`);
    }
    if (secretPatch === undefined) {
      continue;
    }

    const provider = providerKey as LlmProvider;
    const plaintext = serializeProviderSecretPatch(provider, secretPatch, current[provider]);
    if (plaintext === null) {
      delete next[provider];
      continue;
    }

    next[provider] = plaintext;
  }

  return next;
}

function resolveTestCapability(
  provider: LlmProvider,
  requestedCapability?: LlmCapability
): LlmCapability {
  if (requestedCapability) {
    if (!listLlmProvidersSupportingCapability(requestedCapability).includes(provider)) {
      llmBadRequest(
        `Provider "${provider}" does not support capability "${requestedCapability}"`
      );
    }
    return requestedCapability;
  }

  const supported = listLlmProvidersSupportingCapability("purchase_import_text").includes(provider)
    ? "purchase_import_text"
    : listLlmProvidersSupportingCapability("purchase_import_vision").includes(provider)
      ? "purchase_import_vision"
      : null;

  if (!supported) {
    llmBadRequest(`Provider "${provider}" has no supported purchase-import capabilities`);
  }

  return supported;
}

function resolveCredentialIndex(raw: unknown, credentialCount: number): number {
  const index = typeof raw === "number" && Number.isInteger(raw) ? raw : 0;
  if (index < 0 || index >= credentialCount) {
    llmBadRequest(
      `credentialIndex must be between 0 and ${credentialCount - 1} (got ${String(raw)})`
    );
  }
  return index;
}

async function loadProviderCredentialsForTest(
  provider: LlmProvider,
  credentialIndexInput?: number
): Promise<{
  credentials: LlmProviderCredentials;
  models: LlmProviderModelsMap;
  credentialIndex: number;
  envBacked: boolean;
}> {
  const row = await loadAppLlmProviderSettingsRow();
  const ciphertext = row?.providerSecrets?.[provider]?.trim();
  let envBacked = false;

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

    const credentialIndex = resolveCredentialIndex(credentialIndexInput, credentialsList.length);
    const credentials = credentialsList[credentialIndex];
    if (!credentials) {
      llmBadRequest(`Stored credentials for "${provider}" are invalid`);
    }

    return {
      credentials,
      models: row?.providerModels ?? {},
      credentialIndex,
      envBacked: false,
    };
  }

  const envPlaintext = envBootstrapPlaintextForProvider(provider);
  if (!envPlaintext) {
    llmBadRequest(`Provider "${provider}" is not configured. Save credentials before testing.`);
  }

  const credentialsList = parseLlmProviderCredentialsList(provider, envPlaintext);
  if (!credentialsList?.length) {
    llmBadRequest(`Environment credentials for "${provider}" are invalid`);
  }

  const credentialIndex = resolveCredentialIndex(credentialIndexInput, credentialsList.length);
  envBacked = true;

  return {
    credentials: credentialsList[credentialIndex]!,
    models: row?.providerModels ?? {},
    credentialIndex,
    envBacked,
  };
}

/** Every saved credential for a provider, for the staged test suite. */
export async function loadAppProviderCredentialListForSuite(provider: LlmProvider): Promise<{
  credentialsList: LlmProviderCredentials[];
  models: LlmProviderModelsMap;
  envBacked: boolean;
}> {
  const row = await loadAppLlmProviderSettingsRow();
  const ciphertext = row?.providerSecrets?.[provider]?.trim();
  const models = row?.providerModels ?? {};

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
    return { credentialsList, models, envBacked: false };
  }

  const envPlaintext = envBootstrapPlaintextForProvider(provider);
  if (!envPlaintext) {
    llmBadRequest(`Provider "${provider}" has no saved key. Save one before testing.`);
  }
  const credentialsList = parseLlmProviderCredentialsList(provider, envPlaintext);
  if (!credentialsList?.length) {
    llmBadRequest(`Environment credentials for "${provider}" are invalid`);
  }
  return { credentialsList, models, envBacked: true };
}

export async function getAppLlmSettingsView(): Promise<LlmSettingsView> {
  const row = await loadAppLlmProviderSettingsRow();
  return toSettingsView(row);
}

export async function patchAppLlmSettings(params: {
  actorUserId: string;
  patch: AppLlmSettingsPatch;
}): Promise<LlmSettingsView> {
  const hasSecretUpdates = params.patch.providerSecrets !== undefined;
  const hasPriorityUpdates = params.patch.capabilityPriorities !== undefined;
  const hasModelUpdates = params.patch.providerModels !== undefined;

  if (!hasSecretUpdates && !hasPriorityUpdates && !hasModelUpdates) {
    llmBadRequest("No valid LLM settings updates provided");
  }

  const current = (await loadAppLlmProviderSettingsRow()) ?? defaultAppLlmProviderSettingsRow();
  const now = nowIso();

  const nextRow: AppLlmProviderSettingsRow = {
    ...current,
    capabilityPriorities: hasPriorityUpdates
      ? {
          ...(current.capabilityPriorities ?? {}),
          ...validateCapabilityPrioritiesPatch(params.patch.capabilityPriorities ?? {}),
        }
      : (current.capabilityPriorities ?? {}),
    providerModels: hasModelUpdates
      ? mergeProviderModels(
          current.providerModels ?? {},
          validateProviderModelsPatch(params.patch.providerModels ?? {})
        )
      : (current.providerModels ?? {}),
    providerSecrets: hasSecretUpdates
      ? applyProviderSecretsPatch(current.providerSecrets ?? {}, params.patch.providerSecrets ?? {})
      : (current.providerSecrets ?? {}),
  };

  const { data, error } = await getSupabase()
    .from(TABLE)
    .upsert(
      {
        id: APP_LLM_PROVIDER_SETTINGS_ID,
        capabilityPriorities: nextRow.capabilityPriorities,
        providerSecrets: nextRow.providerSecrets,
        providerModels: nextRow.providerModels,
        updatedAt: now,
        updatedBy: params.actorUserId,
        createdAt: current.createdAt ?? now,
      },
      { onConflict: "id" }
    )
    .select("id, capabilityPriorities, providerSecrets, providerModels, updatedAt, updatedBy")
    .single();

  if (error) {
    throw error;
  }

  if (!data) {
    llmBadRequest("App LLM settings row was not saved");
  }

  return toSettingsView(data as AppLlmProviderSettingsRow);
}

export async function testAppLlmProviderConnection(input: {
  provider: LlmProvider;
  capability?: LlmCapability;
  credentialIndex?: number;
}): Promise<TestAppLlmProviderConnectionResult> {
  if (!isLlmProvider(input.provider)) {
    llmBadRequest(`Invalid provider: ${input.provider}`);
  }

  if (input.capability !== undefined && !isLlmCapability(input.capability)) {
    llmBadRequest(`Invalid capability: ${input.capability}`);
  }

  const capability = resolveTestCapability(input.provider, input.capability);
  const { credentials, models, credentialIndex, envBacked } = await loadProviderCredentialsForTest(
    input.provider,
    input.credentialIndex
  );
  const model = resolveLlmConnectionTestModel({
    provider: input.provider,
    capability,
    models,
  });

  let message: string;
  try {
    message = await runLlmProviderConnectionTest({
      provider: input.provider,
      capability,
      credentials,
      model,
      envBacked,
    });
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : "Connection test failed";
    llmBadRequest(errMessage);
  }

  return {
    success: true,
    provider: input.provider,
    capability,
    model,
    credentialIndex,
    envBacked,
    message:
      message ||
      buildLlmConnectionTestSuccessMessage({
        provider: input.provider,
        capability,
        model,
        envBacked,
      }),
  };
}
