import "server-only";

import {
  isLlmCapability,
  isLlmProvider,
  type LlmProviderCredentials,
  type LlmProviderModelsMap,
} from "@/lib/llm/config/llm-provider-fields";
import { runLlmProviderTestSuite } from "@/lib/llm/config/llm-provider-test-suite";
import { llmBadRequest } from "@/lib/llm/config/llm-settings-errors";
import type { LlmTestSuiteRequest, LlmTestSuiteResult } from "@/lib/llm/config/llm-test-types";
import { loadAppProviderCredentialListForSuite } from "@/lib/llm/admin/app-llm-settings";
import { loadCompanyProviderCredentialListForSuite } from "@/lib/llm/admin/company-llm-settings";
import { recordLlmTestRun, type LlmTestScope } from "@/lib/llm/admin/llm-test-history";

const MAX_CALLS_PER_MINUTE = 40;
const callLog = new Map<string, number[]>();

/** Stops a double click or a stuck loop from burning provider quota. */
export function assertLlmTestRateLimit(actorId: string): void {
  const now = Date.now();
  const recent = (callLog.get(actorId) ?? []).filter((at) => now - at < 60_000);
  if (recent.length >= MAX_CALLS_PER_MINUTE) {
    llmBadRequest("Too many tests in the last minute. Wait a moment and try again.");
  }
  recent.push(now);
  callLog.set(actorId, recent);
}

function buildDraftCredentials(
  provider: LlmTestSuiteRequest["provider"],
  draft: NonNullable<LlmTestSuiteRequest["draft"]>,
): LlmProviderCredentials {
  if (provider === "cloudflare_workers_ai") {
    const accountId = draft.accountId?.trim() ?? "";
    const apiToken = draft.apiToken?.trim() ?? "";
    if (!accountId || !apiToken) {
      llmBadRequest("Enter both the Cloudflare account ID and API token to test.");
    }
    return { provider, accountId, apiToken };
  }
  const apiKey = draft.apiKey?.trim() ?? "";
  if (!apiKey) {
    llmBadRequest("Paste a key to test.");
  }
  return { provider, apiKey };
}

function mergeModels(
  saved: LlmProviderModelsMap,
  request: LlmTestSuiteRequest,
): LlmProviderModelsMap {
  const overrides: Record<string, string> = {};
  for (const [capability, model] of Object.entries(request.models ?? {})) {
    const trimmed = typeof model === "string" ? model.trim() : "";
    if (trimmed && isLlmCapability(capability)) {
      overrides[capability] = trimmed;
    }
  }
  return {
    ...saved,
    [request.provider]: { ...(saved[request.provider] ?? {}), ...overrides },
  };
}

async function runForScope(params: {
  scope: LlmTestScope;
  request: LlmTestSuiteRequest;
  loadSaved: () => Promise<{
    credentialsList: LlmProviderCredentials[];
    models: LlmProviderModelsMap;
    envBacked: boolean;
    recordScope?: LlmTestScope;
  }>;
}): Promise<LlmTestSuiteResult> {
  const { request } = params;
  if (!isLlmProvider(request.provider)) {
    llmBadRequest(`Invalid provider: ${String(request.provider)}`);
  }
  for (const capability of request.capabilities ?? []) {
    if (!isLlmCapability(capability)) {
      llmBadRequest(`Invalid capability: ${String(capability)}`);
    }
  }

  const loaded: {
    credentialsList: LlmProviderCredentials[];
    models: LlmProviderModelsMap;
    envBacked: boolean;
    recordScope?: LlmTestScope;
  } = request.draft
    ? { credentialsList: [], models: {}, envBacked: false }
    : await params.loadSaved();

  let models = loaded.models;
  if (request.draft) {
    // A draft key still needs the saved models, so load them without requiring a saved key.
    try {
      models = (await params.loadSaved()).models;
    } catch {
      models = {};
    }
  }

  let credentials: LlmProviderCredentials;
  let credentialIndex: number | null = null;
  if (request.draft) {
    credentials = buildDraftCredentials(request.provider, request.draft);
  } else {
    const index = Number.isInteger(request.credentialIndex) ? (request.credentialIndex as number) : 0;
    if (index < 0 || index >= loaded.credentialsList.length) {
      llmBadRequest(`Key ${index + 1} is not saved for this provider.`);
    }
    credentials = loaded.credentialsList[index]!;
    credentialIndex = index;
  }

  const result = await runLlmProviderTestSuite({
    provider: request.provider,
    credentials,
    credentialIndex,
    models: mergeModels(models, request),
    capabilities: request.capabilities,
    draft: Boolean(request.draft),
    envBacked: loaded.envBacked,
  });

  // Runs with unsaved model edits do not describe what is saved, so they stay out of the history.
  const hasModelOverrides = Object.keys(request.models ?? {}).length > 0;
  if (!request.draft && !hasModelOverrides) {
    await recordLlmTestRun(loaded.recordScope ?? params.scope, result, credentials);
  }
  return result;
}

export function testAppLlmSuite(request: LlmTestSuiteRequest): Promise<LlmTestSuiteResult> {
  return runForScope({
    scope: "platform",
    request,
    loadSaved: () => loadAppProviderCredentialListForSuite(request.provider),
  });
}

export function testCompanyLlmSuite(
  tenantId: string,
  request: LlmTestSuiteRequest,
): Promise<LlmTestSuiteResult> {
  return runForScope({
    scope: tenantId,
    request,
    loadSaved: async () => {
      const loaded = await loadCompanyProviderCredentialListForSuite(tenantId, request.provider);
      return {
        ...loaded,
        recordScope: loaded.effectiveScope === "app" ? "platform" : tenantId,
      };
    },
  });
}
