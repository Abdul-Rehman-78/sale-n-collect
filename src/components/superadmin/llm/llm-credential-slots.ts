import {
  LLM_PROVIDER_KEYS,
  LLM_PROVIDER_MAX_CREDENTIALS,
  type LlmProvider,
} from "@/components/superadmin/llm/llm-ui-config";
import type { LlmProviderKeyStatus } from "@/components/superadmin/llm/llm-settings-types";

export type CredentialSlotDraft = {
  apiKey: string;
  accountId: string;
  apiToken: string;
  wasConfigured: boolean;
};

export type ProviderSecretSlotsDraft = CredentialSlotDraft[];

export type ProviderKeyStatusLike = LlmProviderKeyStatus;

export const EMPTY_CREDENTIAL_SLOT: CredentialSlotDraft = {
  apiKey: "",
  accountId: "",
  apiToken: "",
  wasConfigured: false,
};

export function createEmptyCredentialSlot(): CredentialSlotDraft {
  return { ...EMPTY_CREDENTIAL_SLOT };
}

export function createEmptySecretSlotDrafts(): Record<LlmProvider, ProviderSecretSlotsDraft> {
  return Object.fromEntries(
    LLM_PROVIDER_KEYS.map((provider) => [provider, [createEmptyCredentialSlot()]]),
  ) as Record<LlmProvider, ProviderSecretSlotsDraft>;
}

function slotWasConfigured(status: ProviderKeyStatusLike | undefined, index: number): boolean {
  if (!status?.configured) {
    return false;
  }
  const fromSlots = status.slots?.find((slot) => slot.index === index)?.configured;
  if (typeof fromSlots === "boolean") {
    return fromSlots;
  }
  const count = Math.max(1, status.credentialCount ?? 1);
  return index < count;
}

function resolveCloudflareAccountIds(status: ProviderKeyStatusLike | undefined): string[] {
  if (!status) {
    return [];
  }
  if (Array.isArray(status.accountIds) && status.accountIds.length) {
    return status.accountIds.map((id) => id.trim());
  }
  if (status.accountId?.trim()) {
    return [status.accountId.trim()];
  }
  return [];
}

export function buildSecretSlotDraftsFromStatus(
  providerKeys: Record<LlmProvider, ProviderKeyStatusLike>,
): Record<LlmProvider, ProviderSecretSlotsDraft> {
  const drafts = createEmptySecretSlotDrafts();
  for (const provider of LLM_PROVIDER_KEYS) {
    const status = providerKeys[provider];
    const count = status?.configured
      ? Math.max(1, Math.min(LLM_PROVIDER_MAX_CREDENTIALS, status.credentialCount ?? 1))
      : 1;
    const cloudflareAccountIds = resolveCloudflareAccountIds(status);
    const slots: CredentialSlotDraft[] = Array.from({ length: count }, (_, index) => ({
      ...createEmptyCredentialSlot(),
      wasConfigured: slotWasConfigured(status, index),
      ...(provider === "cloudflare_workers_ai" && cloudflareAccountIds[index]?.trim()
        ? { accountId: cloudflareAccountIds[index]!.trim() }
        : {}),
    }));
    drafts[provider] = slots;
  }
  return drafts;
}

export function isProviderSecretSlotsDirty(
  provider: LlmProvider,
  slots: ProviderSecretSlotsDraft,
  providerKeys: Record<LlmProvider, ProviderKeyStatusLike>,
): boolean {
  const status = providerKeys[provider];
  const configuredCount = status?.configured ? Math.max(1, status.credentialCount ?? 1) : 0;
  const initialCount = status?.configured ? configuredCount : 1;

  if (slots.length !== initialCount) {
    return true;
  }

  if (provider === "cloudflare_workers_ai") {
    const loadedAccountIds = resolveCloudflareAccountIds(status);
    return slots.some((slot, index) => {
      const loadedAccountId = loadedAccountIds[index]?.trim() ?? "";
      const accountIdChanged = slot.accountId.trim() !== loadedAccountId;
      return Boolean(
        slot.apiToken.trim() ||
          accountIdChanged ||
          (!slot.wasConfigured && (slot.apiKey.trim() || slot.apiToken.trim())),
      );
    });
  }

  return slots.some((slot) => Boolean(slot.apiKey.trim()));
}

export type CredentialSlotPatch =
  | { apiKey: string }
  | { accountId: string; apiToken: string }
  | { keepExisting: true };

export function buildCredentialsPatchFromSlots(
  provider: LlmProvider,
  slots: ProviderSecretSlotsDraft,
  providerKeys: Record<LlmProvider, ProviderKeyStatusLike>,
): { credentials: CredentialSlotPatch[] } | null {
  if (!isProviderSecretSlotsDirty(provider, slots, providerKeys)) {
    return null;
  }

  if (provider === "cloudflare_workers_ai") {
    const loadedAccountIds = resolveCloudflareAccountIds(providerKeys.cloudflare_workers_ai);
    const credentials: CredentialSlotPatch[] = slots.map((slot, index) => {
      const accountId = slot.accountId.trim();
      const apiToken = slot.apiToken.trim();
      const loadedAccountId = loadedAccountIds[index]?.trim() ?? "";
      if (slot.wasConfigured && !apiToken) {
        const accountUnchanged = accountId === loadedAccountId || !accountId;
        if (accountUnchanged) {
          return { keepExisting: true as const };
        }
      }
      return {
        accountId: accountId || loadedAccountId,
        apiToken,
      };
    });

    const incomplete = credentials.some(
      (slot) =>
        !("keepExisting" in slot) &&
        (!(slot as { accountId: string }).accountId ||
          !(slot as { apiToken: string }).apiToken),
    );
    if (incomplete) {
      return null;
    }
    return { credentials };
  }

  const credentials: CredentialSlotPatch[] = slots.map((slot) => {
    const apiKey = slot.apiKey.trim();
    if (slot.wasConfigured && !apiKey) {
      return { keepExisting: true as const };
    }
    return { apiKey };
  });

  const incomplete = credentials.some(
    (slot) => !("keepExisting" in slot) && !(slot as { apiKey: string }).apiKey,
  );
  if (incomplete) {
    return null;
  }
  return { credentials };
}

export function canAddCredentialSlot(slots: ProviderSecretSlotsDraft): boolean {
  return slots.length < LLM_PROVIDER_MAX_CREDENTIALS;
}

export function llmCredentialTestKey(provider: LlmProvider, credentialIndex: number): string {
  return `${provider}:${credentialIndex}`;
}

export function canTestCredentialSlot(
  provider: LlmProvider,
  slot: CredentialSlotDraft,
): boolean {
  if (slot.wasConfigured) {
    return true;
  }
  if (provider === "cloudflare_workers_ai") {
    return Boolean(slot.accountId.trim() && slot.apiToken.trim());
  }
  return Boolean(slot.apiKey.trim());
}
