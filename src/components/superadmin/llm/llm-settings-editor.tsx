"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Play } from "lucide-react";
import { toast } from "sonner";

import {
  getAppLlmSettingsView,
  getAppLlmTestHistory,
  getCompanyLlmSettingsView,
  getCompanyLlmTestHistory,
  patchAppLlmSettings,
  patchCompanyLlmSettings,
  testAppLlmSuite,
  testCompanyLlmSuite,
} from "@/actions/llm-settings";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { SuperadminHeaderActions } from "@/components/superadmin/superadmin-header-actions";
import {
  buildCredentialsPatchFromSlots,
  buildSecretSlotDraftsFromStatus,
  canAddCredentialSlot,
  createEmptyCredentialSlot,
  createEmptySecretSlotDrafts,
  isProviderSecretSlotsDirty,
} from "@/components/superadmin/llm/llm-credential-slots";
import {
  buildIssues,
  deriveKeyHealth,
  deriveProviderHealth,
  formatAge,
  medianProbeLatency,
  runKey,
  type Issue,
  type KeyHealth,
  type ProviderHealth,
} from "@/components/superadmin/llm/llm-health";
import {
  LlmOverviewTab,
  type OverviewKpis,
  type ProviderCardModel,
} from "@/components/superadmin/llm/llm-overview-tab";
import { LlmProviderTab } from "@/components/superadmin/llm/llm-provider-tab";
import { LlmRoutingTab } from "@/components/superadmin/llm/llm-routing-tab";
import { LlmSettingsSkeleton } from "@/components/superadmin/llm/llm-settings-skeleton";
import { CARD } from "@/components/superadmin/llm/llm-ui-bits";
import type {
  AppLlmSettingsPatch,
  AppLlmSettingsView,
  CompanyLlmSettingsPatch,
  CompanyLlmSettingsView,
  LlmProviderKeyStatus,
} from "@/components/superadmin/llm/llm-settings-types";
import {
  buildCapabilityPatch,
  extractCompanySettingsView,
  extractSettingsView,
  isCapabilityDirty,
  providerModelsEqualForProvider,
  sanitizeProviderModels,
} from "@/components/superadmin/llm/llm-settings-utils";
import {
  LLM_CAPABILITY_KEYS,
  LLM_PROVIDER_KEYS,
  LLM_PROVIDER_LABELS,
  listLlmProvidersSupportingCapability,
  providerSupportsPurchaseImport,
  resolveAllCapabilityPriorities,
  resolveConfiguredCapabilityPriorities,
  type LlmCapability,
  type LlmProvider,
  type LlmProviderModelsMap,
} from "@/components/superadmin/llm/llm-ui-config";
import { LLM_TEST_ERROR_META } from "@/lib/llm/config/llm-test-errors";
import type {
  LlmDraftCredential,
  LlmTestHistory,
  LlmTestHistoryEntry,
  LlmTestSuiteRequest,
  LlmTestSuiteResult,
} from "@/lib/llm/config/llm-test-types";
import { cn } from "@/lib/utils";

type TabId = "overview" | "providers" | "routing";
type SaveKey = "all" | "defaults";

export type LlmSettingsEditorProps =
  | {
      variant: "platform";
      initialView?: AppLlmSettingsView;
      initialHistory?: LlmTestHistory;
      initialNow?: number;
    }
  | {
      variant: "company";
      tenantId: string;
      defaultsSlot?: HTMLElement | null;
      initialView?: CompanyLlmSettingsView;
      initialHistory?: LlmTestHistory;
      initialNow?: number;
    };

const TEST_CONCURRENCY = 3;

function PlatformDefaultsToggle({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label="Use platform defaults"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors before:absolute before:-inset-y-2 before:inset-x-0 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-[var(--color-forest)] dark:bg-primary" : "bg-muted-foreground/35",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute start-0.5 top-0.5 size-6 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-5 rtl:-translate-x-5" : "translate-x-0",
        )}
      />
    </button>
  );
}

function isConfiguredStatus(status: LlmProviderKeyStatus | undefined): boolean {
  return Boolean(status?.configured || status?.envBacked);
}

function savedKeyCount(status: LlmProviderKeyStatus | undefined): number {
  if (!status) return 0;
  if (status.configured) return Math.max(1, status.credentialCount || 1);
  return status.envBacked ? 1 : 0;
}

function typedSecret(slot: { apiKey: string; apiToken: string } | undefined): boolean {
  return Boolean(slot && (slot.apiKey.trim() || slot.apiToken.trim()));
}

function resolvePrioritiesForView(view: AppLlmSettingsView) {
  const configured = (provider: LlmProvider) => isConfiguredStatus(view.providers[provider]);
  return resolveConfiguredCapabilityPriorities(view.capabilityPriorities ?? {}, configured);
}

export function LlmSettingsEditor(props: LlmSettingsEditorProps) {
  const tenantId = props.variant === "company" ? props.tenantId.trim() : "";
  const initialView = props.initialView;
  const initialCompanyView = props.variant === "company" ? props.initialView : undefined;
  const initialHistory = props.initialHistory;
  const scopeKey = `${props.variant}:${tenantId}`;
  const hydratedScopeRef = useRef<string | null>(initialView ? scopeKey : null);

  const [loading, setLoading] = useState(!initialView);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<SaveKey | null>(null);
  const [providers, setProviders] = useState<Record<LlmProvider, LlmProviderKeyStatus> | null>(
    () => initialView?.providers ?? null,
  );
  const [useAppDefaults, setUseAppDefaults] = useState(
    () => initialCompanyView?.useAppDefaults ?? true,
  );
  const [initialUseAppDefaults, setInitialUseAppDefaults] = useState(
    () => initialCompanyView?.useAppDefaults ?? true,
  );
  const [capabilityPriorities, setCapabilityPriorities] = useState(() =>
    initialView ? resolvePrioritiesForView(initialView) : resolveAllCapabilityPriorities({}),
  );
  const [initialCapabilityPriorities, setInitialCapabilityPriorities] = useState(() =>
    initialView ? resolvePrioritiesForView(initialView) : resolveAllCapabilityPriorities({}),
  );
  const [providerModels, setProviderModels] = useState<LlmProviderModelsMap>(
    () => initialView?.providerModels ?? {},
  );
  const [initialProviderModels, setInitialProviderModels] = useState<LlmProviderModelsMap>(
    () => initialView?.providerModels ?? {},
  );
  const [secretDrafts, setSecretDrafts] = useState(() =>
    initialView ? buildSecretSlotDraftsFromStatus(initialView.providers) : createEmptySecretSlotDrafts(),
  );
  const [clearConfirmProvider, setClearConfirmProvider] = useState<LlmProvider | null>(null);
  const [removeConfirm, setRemoveConfirm] = useState<{ provider: LlmProvider; slotIndex: number } | null>(null);
  const [clearPending, setClearPending] = useState(false);
  const [providersPendingSetup, setProvidersPendingSetup] = useState<Set<LlmProvider>>(() => new Set());

  const [tab, setTab] = useState<TabId>("overview");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabIdPrefix = useId();
  const [selectedProvider, setSelectedProvider] = useState<LlmProvider | null>(null);
  const [runs, setRuns] = useState<Record<string, LlmTestSuiteResult>>(
    () => initialHistory?.latest ?? {},
  );
  const [draftRuns, setDraftRuns] = useState<Record<string, LlmTestSuiteResult>>({});
  const [running, setRunning] = useState<Record<string, boolean>>({});
  const [history, setHistory] = useState<{ available: boolean; recent: LlmTestHistoryEntry[] }>(() => ({
    available: initialHistory?.available ?? true,
    recent: initialHistory?.recent ?? [],
  }));
  const [localEvents, setLocalEvents] = useState<LlmTestHistoryEntry[]>([]);
  const [testAllProgress, setTestAllProgress] = useState<{ done: number; total: number } | null>(null);
  const [now, setNow] = useState(() => props.initialNow ?? Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const isSaving = savingKey !== null;
  const readOnly = props.variant === "company" && useAppDefaults;
  const useAppDefaultsDirty = useAppDefaults !== initialUseAppDefaults;
  const busy = Object.values(running).some(Boolean) || testAllProgress !== null;

  const isConfigured = useCallback(
    (provider: LlmProvider) => isConfiguredStatus(providers?.[provider]),
    [providers],
  );

  const applyAppView = useCallback((view: AppLlmSettingsView) => {
    const resolved = resolvePrioritiesForView(view);
    setProviders(view.providers);
    setCapabilityPriorities(resolved);
    setInitialCapabilityPriorities(resolved);
    setProviderModels(view.providerModels ?? {});
    setInitialProviderModels(view.providerModels ?? {});
    setSecretDrafts(buildSecretSlotDraftsFromStatus(view.providers));
    setDraftRuns({});
    setProvidersPendingSetup(new Set());
  }, []);

  const applyCompanyView = useCallback(
    (view: CompanyLlmSettingsView) => {
      applyAppView(view);
      setUseAppDefaults(view.useAppDefaults);
      setInitialUseAppDefaults(view.useAppDefaults);
    },
    [applyAppView],
  );

  const loadHistory = useCallback(async () => {
    try {
      const result =
        props.variant === "platform" ? await getAppLlmTestHistory() : await getCompanyLlmTestHistory(tenantId);
      setRuns(result.latest);
      setHistory({ available: result.available, recent: result.recent });
      setLocalEvents([]);
    } catch {
      setHistory({ available: false, recent: [] });
    }
  }, [props.variant, tenantId]);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      if (props.variant === "platform") {
        const [rawView] = await Promise.all([getAppLlmSettingsView(), loadHistory()]);
        applyAppView(extractSettingsView(rawView));
      } else {
        if (!tenantId) {
          throw new Error("Company is required.");
        }
        const [rawView] = await Promise.all([getCompanyLlmSettingsView(tenantId), loadHistory()]);
        applyCompanyView(extractCompanySettingsView(rawView));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load AI provider settings.";
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [applyAppView, applyCompanyView, loadHistory, props.variant, tenantId]);

  useEffect(() => {
    if (hydratedScopeRef.current === scopeKey) {
      if (!initialHistory) void loadHistory();
      return;
    }
    hydratedScopeRef.current = null;
    void reload();
  }, [initialHistory, loadHistory, reload, scopeKey]);

  function dropRunsFor(changed: LlmProvider[]) {
    if (!changed.length) return;
    const drop = new Set<string>(changed);
    setRuns((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => !drop.has(key.split(":")[0]!))));
  }

  async function patchView(patch: AppLlmSettingsPatch | CompanyLlmSettingsPatch, key: SaveKey) {
    setSavingKey(key);
    try {
      const result =
        props.variant === "platform"
          ? await patchAppLlmSettings(patch)
          : await patchCompanyLlmSettings(tenantId, patch as CompanyLlmSettingsPatch);

      if ((result as { ok?: boolean })?.ok === false) {
        throw new Error((result as { message?: string }).message ?? "Could not save settings.");
      }

      if (props.variant === "company") {
        applyCompanyView(extractCompanySettingsView(result));
        if (key === "defaults") {
          await loadHistory();
        }
      } else {
        applyAppView(extractSettingsView(result));
      }
      dropRunsFor([
        ...(Object.keys(patch.providerSecrets ?? {}) as LlmProvider[]),
        ...(Object.keys(patch.providerModels ?? {}) as LlmProvider[]),
      ]);
      toast.success("AI provider settings saved");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save settings.");
      return false;
    } finally {
      setSavingKey(null);
    }
  }

  function isProviderDirty(provider: LlmProvider): boolean {
    if (!providers) return false;
    return (
      isProviderSecretSlotsDirty(provider, secretDrafts[provider], providers) ||
      !providerModelsEqualForProvider(provider, providerModels, initialProviderModels)
    );
  }

  function providerModelsDirty(provider: LlmProvider): boolean {
    return !providerModelsEqualForProvider(provider, providerModels, initialProviderModels);
  }

  function buildProviderPatch(provider: LlmProvider): AppLlmSettingsPatch {
    const patch: AppLlmSettingsPatch = {};
    const credentialsPatch = buildCredentialsPatchFromSlots(provider, secretDrafts[provider], providers!);
    if (credentialsPatch) {
      patch.providerSecrets = { [provider]: credentialsPatch };
    }
    if (providerModelsDirty(provider)) {
      patch.providerModels = sanitizeProviderModels({ [provider]: providerModels[provider] ?? {} });
    }
    return patch;
  }

  const dirtyProviders = providers ? LLM_PROVIDER_KEYS.filter((provider) => isProviderDirty(provider)) : [];
  const dirtyCapabilities = LLM_CAPABILITY_KEYS.filter((capability) =>
    isCapabilityDirty(capability, capabilityPriorities, initialCapabilityPriorities),
  );
  const changeCount = dirtyProviders.length + dirtyCapabilities.length;

  async function saveAll() {
    const patch: AppLlmSettingsPatch = {};
    for (const provider of dirtyProviders) {
      const next = buildProviderPatch(provider);
      if (next.providerSecrets) patch.providerSecrets = { ...patch.providerSecrets, ...next.providerSecrets };
      if (next.providerModels) patch.providerModels = { ...patch.providerModels, ...next.providerModels };
    }
    for (const capability of dirtyCapabilities) {
      patch.capabilityPriorities = {
        ...patch.capabilityPriorities,
        ...buildCapabilityPatch(capability, capabilityPriorities).capabilityPriorities,
      };
    }
    if (!patch.providerSecrets && !patch.providerModels && !patch.capabilityPriorities) {
      toast.info("Nothing to save yet. Finish the key fields first.");
      return;
    }
    await patchView(patch, "all");
  }

  function buildUseAppDefaultsPatch(): CompanyLlmSettingsPatch {
    const patch: CompanyLlmSettingsPatch = { useAppDefaults };
    if (!useAppDefaults && initialUseAppDefaults) {
      patch.capabilityPriorities = capabilityPriorities;
      patch.providerModels = providerModels;
    }
    return patch;
  }

  /* ---------- testing ---------- */

  async function callSuite(request: LlmTestSuiteRequest): Promise<LlmTestSuiteResult | null> {
    try {
      const response =
        props.variant === "platform"
          ? await testAppLlmSuite(request)
          : await testCompanyLlmSuite(tenantId, request);
      if (!response.ok) {
        toast.error(response.message);
        return null;
      }
      return response.result;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Test failed.");
      return null;
    }
  }

  function noteEvent(result: LlmTestSuiteResult) {
    if (result.draft || result.credentialIndex === null) return;
    setLocalEvents((prev) =>
      [
        {
          provider: result.provider,
          credentialIndex: result.credentialIndex as number,
          summary: result.summary,
          durationMs: result.durationMs,
          ranAt: result.ranAt,
        },
        ...prev,
      ].slice(0, 12),
    );
  }

  async function testKey(
    provider: LlmProvider,
    index: number,
    options: { quiet?: boolean } = {},
  ): Promise<LlmTestSuiteResult | null> {
    const slot = secretDrafts[provider]?.[index];
    const key = runKey(provider, index);
    const draft: LlmDraftCredential | undefined = typedSecret(slot)
      ? provider === "cloudflare_workers_ai"
        ? { accountId: slot!.accountId, apiToken: slot!.apiToken }
        : { apiKey: slot!.apiKey }
      : undefined;
    const models = providerModelsDirty(provider)
      ? sanitizeProviderModels({ [provider]: providerModels[provider] ?? {} })[provider] ?? {}
      : undefined;

    setRunning((prev) => ({ ...prev, [key]: true }));
    try {
      const result = await callSuite({
        provider,
        credentialIndex: draft ? undefined : index,
        draft,
        models: models && Object.keys(models).length ? models : undefined,
      });
      if (!result) return null;
      if (draft) {
        setDraftRuns((prev) => ({ ...prev, [key]: result }));
      } else {
        setRuns((prev) => ({ ...prev, [key]: result }));
        noteEvent(result);
      }
      if (!options.quiet) {
        const label = `${LLM_PROVIDER_LABELS[provider]} key ${index + 1}`;
        if (result.summary === "pass") {
          toast.success(`${label} passed`);
        } else {
          const failed = result.probes.find((probe) => probe.status === "fail");
          const meta = failed?.errorClass ? LLM_TEST_ERROR_META[failed.errorClass] : null;
          toast.error(`${label}: ${meta?.label ?? "test failed"}`);
        }
      }
      return result;
    } finally {
      setRunning((prev) => ({ ...prev, [key]: false }));
    }
  }

  async function testDraftKey(provider: LlmProvider, draft: LlmDraftCredential) {
    const key = `${provider}:draft`;
    setRunning((prev) => ({ ...prev, [key]: true }));
    try {
      const models = providerModelsDirty(provider)
        ? sanitizeProviderModels({ [provider]: providerModels[provider] ?? {} })[provider]
        : undefined;
      return await callSuite({ provider, draft, models: models && Object.keys(models).length ? models : undefined });
    } finally {
      setRunning((prev) => ({ ...prev, [key]: false }));
    }
  }

  function savedKeyTargets(only?: LlmProvider): Array<{ provider: LlmProvider; index: number }> {
    if (!providers) return [];
    const targets: Array<{ provider: LlmProvider; index: number }> = [];
    for (const provider of LLM_PROVIDER_KEYS) {
      if (only && provider !== only) continue;
      if (!providerSupportsPurchaseImport(provider) || !isConfigured(provider)) continue;
      const status = providers[provider];
      const count = savedKeyCount(status);
      // A removed key shifts positions, so wait for a save before testing this provider.
      if (status?.configured && secretDrafts[provider].length < count) continue;
      for (let index = 0; index < count; index += 1) {
        targets.push({ provider, index });
      }
    }
    return targets;
  }

  async function testMany(targets: Array<{ provider: LlmProvider; index: number }>) {
    if (!targets.length || testAllProgress) {
      if (!targets.length) toast.info("No saved keys to test.");
      return;
    }
    setTestAllProgress({ done: 0, total: targets.length });
    const queue = [...targets];
    const results: LlmTestSuiteResult[] = [];
    let done = 0;
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const result = await testKey(next.provider, next.index, { quiet: true });
        if (result) results.push(result);
        done += 1;
        setTestAllProgress({ done, total: targets.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(TEST_CONCURRENCY, targets.length) }, worker));
    setTestAllProgress(null);
    const passed = results.filter((result) => result.summary === "pass").length;
    const failed = results.filter((result) => result.summary === "fail").length;
    const partial = results.length - passed - failed;
    const text = `Tested ${results.length} of ${targets.length} keys: ${passed} passed${
      partial ? `, ${partial} partly working` : ""
    }${failed ? `, ${failed} failing` : ""}`;
    if (failed || partial || results.length < targets.length) toast.warning(text);
    else toast.success(text);
  }

  /* ---------- editing ---------- */

  function updateCredentialSlot(
    provider: LlmProvider,
    slotIndex: number,
    patch: Partial<{ apiKey: string; accountId: string; apiToken: string }>,
  ) {
    setSecretDrafts((prev) => {
      const slots = [...prev[provider]];
      const current = slots[slotIndex];
      if (!current) return prev;
      slots[slotIndex] = { ...current, ...patch };
      return { ...prev, [provider]: slots };
    });
  }

  function addKeyToVault(provider: LlmProvider, draft: LlmDraftCredential) {
    setSecretDrafts((prev) => {
      const list = [...prev[provider]];
      const filled = {
        apiKey: draft.apiKey ?? "",
        accountId: draft.accountId ?? "",
        apiToken: draft.apiToken ?? "",
        wasConfigured: false,
      };
      const emptyAt = list.findIndex(
        (slot) => !slot.wasConfigured && !slot.apiKey.trim() && !slot.apiToken.trim() && !slot.accountId.trim(),
      );
      if (emptyAt >= 0) {
        list[emptyAt] = filled;
      } else if (canAddCredentialSlot(list)) {
        list.push(filled);
      } else {
        return prev;
      }
      return { ...prev, [provider]: list };
    });
    toast.success("Key added. Save changes to store it.");
  }

  function removeSlot(provider: LlmProvider, slotIndex: number) {
    const slot = secretDrafts[provider]?.[slotIndex];
    if (slot && !slot.wasConfigured) {
      setSecretDrafts((prev) => {
        const slots = prev[provider].filter((_, index) => index !== slotIndex);
        return { ...prev, [provider]: slots.length ? slots : [createEmptyCredentialSlot()] };
      });
      return;
    }
    setRemoveConfirm({ provider, slotIndex });
  }

  function moveProviderPriority(capability: LlmCapability, index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    setCapabilityPriorities((prev) => {
      const list = [...prev[capability]];
      if (targetIndex < 0 || targetIndex >= list.length) return prev;
      [list[index], list[targetIndex]] = [list[targetIndex]!, list[index]!];
      return { ...prev, [capability]: list };
    });
  }

  function handleModelChange(provider: LlmProvider, capability: LlmCapability, value: string) {
    setProviderModels((prev) => ({
      ...prev,
      [provider]: { ...(prev[provider] ?? {}), [capability]: value },
    }));
  }

  function addProviderPendingSetup(provider: LlmProvider) {
    setProvidersPendingSetup((prev) => new Set(prev).add(provider));
    setSecretDrafts((prev) =>
      prev[provider]?.length ? prev : { ...prev, [provider]: [createEmptyCredentialSlot()] },
    );
    setSelectedProvider(provider);
    setTab("providers");
  }

  function openProvider(provider: LlmProvider) {
    setSelectedProvider(provider);
    setTab("providers");
  }

  /* ---------- derived view models ---------- */

  const model = useMemo(() => {
    if (!providers) return null;
    const keyHealthFor = (provider: LlmProvider): KeyHealth[] => {
      const count = savedKeyCount(providers[provider]);
      return Array.from({ length: count }, (_, index) => {
        const key = runKey(provider, index);
        return deriveKeyHealth(runs[key], now, Boolean(running[key]));
      });
    };

    const configuredList = LLM_PROVIDER_KEYS.filter(
      (provider) => providerSupportsPurchaseImport(provider) && isConfiguredStatus(providers[provider]),
    );
    const health = Object.fromEntries(
      LLM_PROVIDER_KEYS.map((provider) => [
        provider,
        isConfiguredStatus(providers[provider])
          ? deriveProviderHealth(keyHealthFor(provider))
          : ({ tone: "mute", label: "Not set up" } satisfies ProviderHealth),
      ]),
    ) as Record<LlmProvider, ProviderHealth>;

    const cards: ProviderCardModel[] = configuredList.map((provider) => {
      const providerRuns = Array.from({ length: savedKeyCount(providers[provider]) }, (_, index) => runs[runKey(provider, index)]).filter(
        (run): run is LlmTestSuiteResult => Boolean(run),
      );
      const newest = [...providerRuns].sort((a, b) => Date.parse(b.ranAt) - Date.parse(a.ranAt))[0];
      let note = "Run a test to verify this provider.";
      if (newest) {
        const failed = newest.probes.find((probe) => probe.status === "fail");
        const authFail = newest.stages.find((stage) => stage.id === "auth" && stage.status === "fail");
        if (authFail) note = authFail.detail;
        else if (failed) note = failed.detail;
        else if (newest.limits.creditsRemaining !== undefined)
          note = `${newest.limits.creditsRemaining.toLocaleString("en-US")} credits left`;
        else if (newest.limits.requestsRemaining !== undefined)
          note = newest.limits.requestsLimit !== undefined
            ? `${newest.limits.requestsRemaining.toLocaleString("en-US")} of ${newest.limits.requestsLimit.toLocaleString("en-US")} requests left`
            : `${newest.limits.requestsRemaining.toLocaleString("en-US")} requests left`;
        else note = newest.stages.find((stage) => stage.id === "models")?.detail ?? "Key accepted";
      }
      const capabilityCount = LLM_CAPABILITY_KEYS.filter((capability) =>
        listLlmProvidersSupportingCapability(capability).includes(provider),
      ).length;
      return {
        provider,
        keyHealth: keyHealthFor(provider),
        health: health[provider],
        p50: medianProbeLatency(providerRuns),
        lastRanAt: newest?.ranAt,
        note,
        serves: `${capabilityCount} ${capabilityCount === 1 ? "capability" : "capabilities"}`,
        capabilityCount,
      };
    });

    const allKeyHealth = cards.flatMap((card) => card.keyHealth);
    const latestRuns = Object.entries(runs)
      .filter(([key]) => {
        const [provider, index] = key.split(":");
        return configuredList.includes(provider as LlmProvider) && Number(index) < savedKeyCount(providers[provider as LlmProvider]);
      })
      .map(([, run]) => run);
    const newestRun = [...latestRuns].sort((a, b) => Date.parse(b.ranAt) - Date.parse(a.ranAt))[0];
    const passed = latestRuns.filter((run) => run.summary === "pass").length;
    const failed = latestRuns.filter((run) => run.summary === "fail").length;

    const kpis: OverviewKpis = {
      healthyKeys: allKeyHealth.filter((item) => item.tone === "ok").length,
      totalKeys: allKeyHealth.length,
      keyTones: allKeyHealth.map((item) => item.tone),
      covered: LLM_CAPABILITY_KEYS.filter((capability) => capabilityPriorities[capability].length >= 1).length,
      redundant: LLM_CAPABILITY_KEYS.filter((capability) => capabilityPriorities[capability].length >= 2).length,
      totalCapabilities: LLM_CAPABILITY_KEYS.length,
      medianMs: medianProbeLatency(latestRuns),
      lastCheck: newestRun?.ranAt,
      lastCheckDetail: latestRuns.length
        ? `${latestRuns.length} keys probed · ${passed} passed · ${failed} failed`
        : "No test has run yet",
    };

    const issues = buildIssues({
      providers: LLM_PROVIDER_KEYS.map((provider) => ({
        provider,
        configured: isConfiguredStatus(providers[provider]),
        keyCount: savedKeyCount(providers[provider]),
      })),
      runs,
      chains: capabilityPriorities,
      now,
      historyAvailable: history.available,
    });

    const notSet = LLM_PROVIDER_KEYS.filter(
      (provider) => providerSupportsPurchaseImport(provider) && !isConfiguredStatus(providers[provider]),
    ).map((provider) => ({
      provider,
      capabilityCount: LLM_CAPABILITY_KEYS.filter((capability) =>
        listLlmProvidersSupportingCapability(capability).includes(provider),
      ).length,
    }));

    const listed = LLM_PROVIDER_KEYS.filter(
      (provider) =>
        providerSupportsPurchaseImport(provider) &&
        (isConfiguredStatus(providers[provider]) || providersPendingSetup.has(provider)),
    );

    return { health, cards, kpis, issues, notSet, listed, configuredList };
  }, [providers, runs, running, now, capabilityPriorities, history.available, providersPendingSetup]);

  const recent = useMemo(() => {
    const seen = new Set<string>();
    return [...localEvents, ...history.recent]
      .sort((a, b) => Date.parse(b.ranAt) - Date.parse(a.ranAt))
      .filter((entry) => {
        const id = `${entry.provider}:${entry.credentialIndex}:${entry.ranAt}`;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .slice(0, 8)
      .map((entry) => ({
        id: `${entry.provider}:${entry.credentialIndex}:${entry.ranAt}`,
        title: `${LLM_PROVIDER_LABELS[entry.provider]} key ${entry.credentialIndex + 1} ${
          entry.summary === "pass" ? "passed" : entry.summary === "partial" ? "partly working" : "failed"
        }`,
        meta: `${formatAge(entry.ranAt, now)} · ${(entry.durationMs / 1000).toFixed(1)} s`,
        tone: (entry.summary === "pass" ? "ok" : entry.summary === "partial" ? "warn" : "bad") as "ok" | "warn" | "bad",
      }));
  }, [localEvents, history.recent, now]);

  function handleIssueAction(issue: Issue) {
    const action = issue.action;
    if (action.kind === "open-provider") {
      openProvider(action.provider);
    } else if (action.kind === "open-routing") {
      setTab("routing");
    } else if (action.kind === "test-provider") {
      void testMany(savedKeyTargets(action.provider));
    } else {
      openProvider(action.provider);
      void testKey(action.provider, action.index);
    }
  }

  if (loading) {
    return (
      <LlmSettingsSkeleton
        variant={props.variant}
        tab={tab}
        defaultsSlot={props.variant === "company" ? props.defaultsSlot : null}
      />
    );
  }

  if (loadError || !providers || !model) {
    return (
      <section className={cn(CARD, "p-5")}>
        <p className="text-sm text-destructive">{loadError ?? "Could not load AI provider settings."}</p>
        <Button type="button" variant="outline" className="mt-3" onClick={() => void reload()}>
          Retry
        </Button>
      </section>
    );
  }

  const selected =
    selectedProvider && model.listed.includes(selectedProvider) ? selectedProvider : (model.listed[0] ?? null);
  const editedCapabilities = new Set<LlmCapability>(
    selected
      ? LLM_CAPABILITY_KEYS.filter((capability) => {
          const current = providerModels[selected]?.[capability]?.trim() ?? "";
          const initial = initialProviderModels[selected]?.[capability]?.trim() ?? "";
          return current !== initial;
        })
      : [],
  );

  const tabs: Array<{ id: TabId; label: string; badge?: number }> = [
    { id: "overview", label: "Overview", badge: model.issues.length || undefined },
    { id: "providers", label: "Providers & keys" },
    { id: "routing", label: "Routing" },
  ];

  function handleProviderTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const target = tabs[nextIndex];
    if (target) setTab(target.id);
    tabRefs.current[nextIndex]?.focus();
  }

  const providerTabs = (
    <div
      role="tablist"
      aria-label="AI provider sections"
      className={cn(
        "scrollbar-hide flex w-fit max-w-full shrink-0 gap-1 overflow-x-auto rounded-full p-1",
        props.variant === "company"
          ? "border border-[var(--color-border-subtle)] bg-card shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
          : "bg-[var(--color-field)]",
      )}
    >
      {tabs.map((item, index) => {
        const active = tab === item.id;
        return (
          <button
            key={item.id}
            ref={(element) => {
              tabRefs.current[index] = element;
            }}
            id={`${tabIdPrefix}-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => setTab(item.id)}
            onKeyDown={(event) => handleProviderTabKeyDown(event, index)}
            className={cn(
              "flex h-10 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-[background-color,color,border-color,transform] active:scale-[0.96] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "border-foreground bg-foreground text-background forced-colors:border-[Highlight]"
                : "border-transparent text-muted-foreground hover:bg-[var(--color-field)] hover:text-foreground",
            )}
          >
            {item.label}
            {item.badge ? (
              <span
                className={cn(
                  "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs font-bold tabular-nums",
                  active
                    ? "bg-amber-300 text-amber-950"
                    : "bg-amber-200 text-amber-950 dark:bg-amber-400/25 dark:text-amber-200",
                )}
              >
                {item.badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );

  const providerActions = (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        disabled={busy}
        className="h-10 shrink-0 rounded-full px-4 transition-transform active:scale-[0.96]"
        onClick={() => void testMany(savedKeyTargets())}
      >
        {testAllProgress ? (
          <>
            <Spinner className="mr-2 size-4" aria-hidden />
            Testing {Math.min(testAllProgress.done + 1, testAllProgress.total)} of {testAllProgress.total}…
          </>
        ) : (
          <>
            <Play className="mr-1.5 size-3.5" aria-hidden />
            Test all keys
          </>
        )}
      </Button>
    </div>
  );

  const companyDefaultsHint = readOnly
    ? "Inherits platform AI settings. Turn off to configure company overrides."
    : useAppDefaultsDirty
      ? "Save to enable company-specific overrides."
      : "Using company-specific provider overrides.";
  const defaultsSlot = props.variant === "company" ? props.defaultsSlot ?? null : null;

  const platformDefaultsPill =
    props.variant === "company" ? (
      <div
        title={companyDefaultsHint}
        className="inline-flex w-full items-center justify-between gap-3 rounded-[20px] border border-[var(--color-border-subtle)] bg-card py-1.5 pl-4 pr-1.5 sm:w-auto sm:justify-start"
      >
        <span className="whitespace-nowrap text-sm font-semibold text-foreground">
          Use Platform Defaults
        </span>
        <div className="flex shrink-0 items-center gap-2.5">
          <PlatformDefaultsToggle checked={useAppDefaults} disabled={isSaving} onChange={setUseAppDefaults} />
          <Button
            type="button"
            size="sm"
            className="h-11 rounded-[14px] px-4 text-sm font-semibold transition-transform active:scale-[0.96] sm:h-10"
            disabled={isSaving || !useAppDefaultsDirty}
            onClick={() => void patchView(buildUseAppDefaultsPatch(), "defaults")}
          >
            {savingKey === "defaults" ? (
              <>
                <Spinner className="mr-2 size-4" aria-hidden />
                Saving…
              </>
            ) : (
              "Save"
            )}
          </Button>
        </div>
      </div>
    ) : null;

  return (
    <div className="flex flex-col gap-5 pb-24 sm:gap-5">
      {platformDefaultsPill
        ? defaultsSlot
          ? createPortal(platformDefaultsPill, defaultsSlot)
          : platformDefaultsPill
        : null}

      {props.variant === "platform" ? (
        <SuperadminHeaderActions>
          <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2">
            {providerTabs}
            {providerActions}
          </div>
        </SuperadminHeaderActions>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {providerTabs}
          {providerActions}
        </div>
      )}

      {!history.available ? (
        <p className="rounded-xl bg-amber-500/10 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200">
          Test history is not stored yet because the LlmTestRun table is missing. Tests still work; results just
          reset when you reload.
        </p>
      ) : null}

      {tab === "overview" ? (
        <div role="tabpanel" aria-labelledby={`${tabIdPrefix}-tab-overview`}>
          <LlmOverviewTab
            kpis={model.kpis}
            issues={model.issues}
            recent={recent}
            cards={model.cards}
            notSet={model.notSet}
            now={now}
            readOnly={readOnly}
            busy={busy}
            onIssueAction={handleIssueAction}
            onTestProvider={(provider) => void testMany(savedKeyTargets(provider))}
            onOpenProvider={openProvider}
            onAddProvider={addProviderPendingSetup}
          />
        </div>
      ) : null}

      {tab === "providers" ? (
        <div role="tabpanel" aria-labelledby={`${tabIdPrefix}-tab-providers`}>
          {selected ? (
            <LlmProviderTab
              providers={providers}
              listed={model.listed}
              health={model.health}
              selected={selected}
              onSelect={setSelectedProvider}
              readOnly={readOnly}
              disabled={isSaving}
              slots={secretDrafts[selected]}
              providerModels={providerModels}
              editedCapabilities={editedCapabilities}
              runs={runs}
              draftRuns={draftRuns}
              running={running}
              now={now}
              pullUpRail={props.variant === "platform"}
              onUpdateSlot={(index, patch) => updateCredentialSlot(selected, index, patch)}
              onRemoveSlot={(index) => removeSlot(selected, index)}
              onAddKey={(draft) => addKeyToVault(selected, draft)}
              onTestDraft={(draft) => testDraftKey(selected, draft)}
              onTestKey={(index) => void testKey(selected, index)}
              onTestAllKeys={() => void testMany(savedKeyTargets(selected))}
              onClear={() => setClearConfirmProvider(selected)}
              onModelChange={(capability, value) => handleModelChange(selected, capability, value)}
            />
          ) : (
            <section className={cn(CARD, "p-8 text-center")}>
              <p className="text-sm font-medium text-foreground">No providers configured yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {readOnly ? "The platform has not saved any provider keys." : "Add a provider from the Overview tab to enter an API key."}
              </p>
            </section>
          )}
        </div>
      ) : null}

      {tab === "routing" ? (
        <div role="tabpanel" aria-labelledby={`${tabIdPrefix}-tab-routing`}>
          <LlmRoutingTab
            chains={capabilityPriorities}
            health={model.health}
            configured={model.configuredList}
            readOnly={readOnly}
            disabled={isSaving}
            dirty={(capability) => dirtyCapabilities.includes(capability)}
            onMove={moveProviderPriority}
          />
        </div>
      ) : null}

      {changeCount > 0 && !readOnly ? (
        <div
          role="region"
          aria-label="Unsaved changes"
          className="sticky bottom-4 z-20 mx-auto flex w-fit max-w-full items-center gap-3 rounded-full bg-foreground py-2 pl-5 pr-2 text-background shadow-xl"
        >
          <span className="text-sm font-semibold">
            {changeCount} unsaved {changeCount === 1 ? "change" : "changes"}
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-background hover:bg-background/15 hover:text-background"
            disabled={isSaving}
            onClick={() => void reload()}
          >
            Discard
          </Button>
          <Button
            type="button"
            size="sm"
            className="bg-lime-300 text-neutral-900 hover:bg-lime-200"
            disabled={isSaving}
            onClick={() => void saveAll()}
          >
            {savingKey === "all" ? (
              <>
                <Spinner className="mr-2 size-4" aria-hidden />
                Saving…
              </>
            ) : (
              "Save changes"
            )}
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={clearConfirmProvider != null}
        onOpenChange={(open) => {
          if (!clearPending && !open) setClearConfirmProvider(null);
        }}
        title={
          clearConfirmProvider
            ? `Clear ${LLM_PROVIDER_LABELS[clearConfirmProvider]} credentials?`
            : "Clear credentials?"
        }
        description="Stored API keys for this provider will be removed. Features will stop using this provider until new credentials are saved."
        confirmLabel="Clear credentials"
        confirmVariant="destructive"
        pending={clearPending}
        onConfirm={async () => {
          if (!clearConfirmProvider) return;
          setClearPending(true);
          try {
            const ok = await patchView({ providerSecrets: { [clearConfirmProvider]: null } }, "all");
            if (ok) setClearConfirmProvider(null);
          } finally {
            setClearPending(false);
          }
        }}
      />

      <ConfirmDialog
        open={removeConfirm != null}
        onOpenChange={(open) => {
          if (!open) setRemoveConfirm(null);
        }}
        title="Remove this key?"
        description="The key is removed from the draft. Save changes to apply it."
        confirmLabel="Remove key"
        confirmVariant="destructive"
        onConfirm={() => {
          if (!removeConfirm) return;
          const { provider, slotIndex } = removeConfirm;
          setSecretDrafts((prev) => {
            const slots = prev[provider].filter((_, index) => index !== slotIndex);
            return { ...prev, [provider]: slots.length > 0 ? slots : [createEmptyCredentialSlot()] };
          });
          setRemoveConfirm(null);
        }}
      />
    </div>
  );
}
