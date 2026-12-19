"use server";

import { requireSuperadmin } from "@/lib/auth/session";
import {
  getAppLlmSettingsView as loadAppView,
  patchAppLlmSettings as saveAppSettings,
  testAppLlmProviderConnection as testAppConnection,
  type AppLlmSettingsPatch,
} from "@/lib/llm/admin/app-llm-settings";
import {
  getCompanyLlmSettingsView as loadCompanyView,
  getCompanyLlmTestScope,
  patchCompanyLlmSettings as saveCompanySettings,
  testCompanyLlmProviderConnection as testCompanyConnection,
  type CompanyLlmSettingsPatch,
} from "@/lib/llm/admin/company-llm-settings";
import { clearLlmTestHistory, listLlmTestHistory } from "@/lib/llm/admin/llm-test-history";
import {
  assertLlmTestRateLimit,
  testAppLlmSuite as runAppSuite,
  testCompanyLlmSuite as runCompanySuite,
} from "@/lib/llm/admin/llm-test-suite-service";
import {
  isLlmProvider,
  type LlmCapability,
  type LlmProvider,
} from "@/lib/llm/config/llm-provider-fields";
import type {
  LlmTestHistory,
  LlmTestSuiteRequest,
  LlmTestSuiteResult,
} from "@/lib/llm/config/llm-test-types";
import { runUnscoped } from "@/lib/tenant-scope";

/** Production masks thrown server-action errors (React #441); return them as values. */
type ActionFailure = { ok: false; success: false; message: string };

function failure(error: unknown, fallback: string): ActionFailure {
  let message = error instanceof Error ? error.message : "";
  // Supabase errors are sometimes thrown as JSON strings: pull out the readable message.
  try {
    const parsed = JSON.parse(message) as { message?: string; details?: string };
    message = parsed.message ?? parsed.details ?? message;
  } catch {
    /* not JSON */
  }
  return { ok: false, success: false, message: message || fallback };
}

function providersWithSecretChanges(patch: AppLlmSettingsPatch): LlmProvider[] {
  return Object.keys(patch.providerSecrets ?? {}).filter(isLlmProvider);
}

export async function getAppLlmSettingsView() {
  await requireSuperadmin();
  return runUnscoped(() => loadAppView());
}

export async function patchAppLlmSettings(patch: AppLlmSettingsPatch) {
  const actor = await requireSuperadmin();
  try {
    // `await` matters: without it a rejected promise escapes this try/catch and the
    // production error mask replaces the real message.
    const view = await runUnscoped(() =>
      saveAppSettings({
        actorUserId: actor.id,
        patch,
      })
    );
    await clearLlmTestHistory("platform", providersWithSecretChanges(patch));
    return view;
  } catch (error) {
    return failure(error, "Could not save settings.");
  }
}

export async function testAppLlmCredential(
  provider: LlmProvider,
  credentialIndex: number
) {
  await requireSuperadmin();
  try {
    return await runUnscoped(() =>
      testAppConnection({
        provider,
        credentialIndex,
      })
    );
  } catch (error) {
    return failure(error, "Connection test failed.");
  }
}

export async function getCompanyLlmSettingsView(tenantId: string) {
  await requireSuperadmin();
  const target = tenantId.trim();
  if (!target) {
    throw new Error("tenantId is required");
  }
  return runUnscoped(() => loadCompanyView(target));
}

export async function patchCompanyLlmSettings(tenantId: string, patch: CompanyLlmSettingsPatch) {
  const actor = await requireSuperadmin();
  const target = tenantId.trim();
  if (!target) {
    throw new Error("tenantId is required");
  }
  try {
    const view = await runUnscoped(() =>
      saveCompanySettings({
        tenantId: target,
        actorUserId: actor.id,
        patch,
      })
    );
    await clearLlmTestHistory(target, providersWithSecretChanges(patch));
    return view;
  } catch (error) {
    return failure(error, "Could not save settings.");
  }
}

export async function testCompanyLlmCredential(
  tenantId: string,
  provider: LlmProvider,
  credentialIndex: number
) {
  await requireSuperadmin();
  const target = tenantId.trim();
  if (!target) {
    throw new Error("tenantId is required");
  }
  try {
    return await runUnscoped(() =>
      testCompanyConnection({
        tenantId: target,
        provider,
        credentialIndex,
      })
    );
  } catch (error) {
    return failure(error, "Connection test failed.");
  }
}

export type LlmSuiteActionResult = { ok: true; result: LlmTestSuiteResult } | ActionFailure;

/** Staged test: authenticate, confirm models, real probes, limits. Never saves anything. */
export async function testAppLlmSuite(request: LlmTestSuiteRequest): Promise<LlmSuiteActionResult> {
  const actor = await requireSuperadmin();
  try {
    assertLlmTestRateLimit(actor.id);
    const result = await runUnscoped(() => runAppSuite(request));
    return { ok: true, result };
  } catch (error) {
    return failure(error, "Test failed.");
  }
}

export async function testCompanyLlmSuite(
  tenantId: string,
  request: LlmTestSuiteRequest,
): Promise<LlmSuiteActionResult> {
  const actor = await requireSuperadmin();
  const target = tenantId.trim();
  if (!target) {
    return failure(new Error("tenantId is required"), "Test failed.");
  }
  try {
    assertLlmTestRateLimit(actor.id);
    const result = await runUnscoped(() => runCompanySuite(target, request));
    return { ok: true, result };
  } catch (error) {
    return failure(error, "Test failed.");
  }
}

export async function getAppLlmTestHistory(): Promise<LlmTestHistory> {
  await requireSuperadmin();
  return runUnscoped(() => listLlmTestHistory("platform"));
}

export async function getCompanyLlmTestHistory(tenantId: string): Promise<LlmTestHistory> {
  await requireSuperadmin();
  const target = tenantId.trim();
  if (!target) {
    return { available: false, latest: {}, recent: [] };
  }
  return runUnscoped(async () => {
    const scope = await getCompanyLlmTestScope(target);
    return listLlmTestHistory(scope);
  });
}

export type { LlmCapability, LlmProvider };
