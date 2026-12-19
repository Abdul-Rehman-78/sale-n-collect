"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import {
  deriveKeyHealth,
  formatAge,
  formatMs,
  runKey,
  type ProviderHealth,
} from "@/components/superadmin/llm/llm-health";
import type { ProviderSecretSlotsDraft } from "@/components/superadmin/llm/llm-credential-slots";
import { LlmProviderLogo } from "@/components/superadmin/llm/llm-provider-logo";
import { SuiteResultView } from "@/components/superadmin/llm/llm-test-results";
import { CARD, SectionTitle, StatusChip } from "@/components/superadmin/llm/llm-ui-bits";
import type { LlmProviderKeyStatus } from "@/components/superadmin/llm/llm-settings-types";
import {
  DEFAULT_LLM_PROVIDER_MODELS,
  LLM_CAPABILITY_KEYS,
  LLM_CAPABILITY_LABELS,
  LLM_PROVIDER_LABELS,
  listLlmProvidersSupportingCapability,
  resolveProviderModel,
  type LlmCapability,
  type LlmProvider,
  type LlmProviderModelsMap,
} from "@/components/superadmin/llm/llm-ui-config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { LLM_TEST_ERROR_META } from "@/lib/llm/config/llm-test-errors";
import type { LlmDraftCredential, LlmTestSuiteResult } from "@/lib/llm/config/llm-test-types";
import { cn } from "@/lib/utils";

export type ProviderTabProps = {
  providers: Record<LlmProvider, LlmProviderKeyStatus>;
  listed: LlmProvider[];
  health: Record<LlmProvider, ProviderHealth>;
  selected: LlmProvider;
  onSelect: (provider: LlmProvider) => void;
  readOnly: boolean;
  disabled: boolean;
  slots: ProviderSecretSlotsDraft;
  providerModels: LlmProviderModelsMap;
  editedCapabilities: Set<LlmCapability>;
  runs: Record<string, LlmTestSuiteResult>;
  draftRuns: Record<string, LlmTestSuiteResult>;
  running: Record<string, boolean>;
  now: number;
  pullUpRail?: boolean;
  onUpdateSlot: (index: number, patch: Partial<{ apiKey: string; accountId: string; apiToken: string }>) => void;
  onRemoveSlot: (index: number) => void;
  onAddKey: (draft: LlmDraftCredential) => void;
  onTestDraft: (draft: LlmDraftCredential) => Promise<LlmTestSuiteResult | null>;
  onTestKey: (index: number) => void;
  onTestAllKeys: () => void;
  onClear: () => void;
  onModelChange: (capability: LlmCapability, value: string) => void;
};

function hasTypedSecret(slot: ProviderSecretSlotsDraft[number]) {
  return Boolean(slot.apiKey.trim() || slot.apiToken.trim());
}

export function LlmProviderTab(props: ProviderTabProps) {
  const pullUpRail = props.pullUpRail ?? true;
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <ProviderDetail key={props.selected} {...props} />
      <nav
        aria-label="Providers"
        className={cn(
          CARD,
          "order-first flex gap-1 overflow-x-auto p-2 lg:order-none lg:sticky lg:top-6 lg:w-72 lg:shrink-0 lg:flex-col lg:p-3",
          pullUpRail && "lg:-mt-11",
        )}
      >
        {props.listed.map((provider) => {
          const health = props.health[provider];
          return (
            <button
              key={provider}
              type="button"
              aria-current={provider === props.selected ? "true" : undefined}
              onClick={() => props.onSelect(provider)}
              className={cn(
                "flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold transition-colors",
                provider === props.selected ? "bg-[var(--color-nav-active,#E4DEFB)] text-neutral-900" : "text-foreground hover:bg-[var(--color-field)]",
              )}
            >
              <LlmProviderLogo provider={provider} />
              <span className="min-w-0 flex-1 truncate">{LLM_PROVIDER_LABELS[provider]}</span>
              <StatusChip tone={health.tone} dot={false} className="hidden shrink-0 lg:inline-flex">
                {health.label}
              </StatusChip>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function ProviderDetail(props: ProviderTabProps) {
  const { selected: provider, providers, slots, readOnly, disabled, now } = props;
  const status = providers[provider];
  const [selectedKey, setSelectedKey] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);

  const envOnly = Boolean(status?.envBacked && !status?.configured);
  const rows = envOnly
    ? [{ index: 0, slot: slots[0]!, typed: false }]
    : slots
        .map((slot, index) => ({ index, slot, typed: hasTypedSecret(slot) }))
        .filter((row) => row.slot.wasConfigured || row.typed);
  const savedCount = status?.credentialCount ?? 0;
  const structureChanged = !envOnly && status?.configured && slots.length < savedCount;
  const isFirecrawl = provider === "firecrawl";
  const capabilities = LLM_CAPABILITY_KEYS.filter((capability) =>
    listLlmProvidersSupportingCapability(capability).includes(provider),
  );

  const activeIndex = rows.some((row) => row.index === selectedKey) ? selectedKey : (rows[0]?.index ?? 0);
  const activeRow = rows.find((row) => row.index === activeIndex);
  const activeKey = runKey(provider, activeIndex);
  const activeRun = activeRow?.typed ? props.draftRuns[activeKey] : props.runs[activeKey];
  const activeRunning = Boolean(props.running[activeKey]);
  const providerHealth = props.health[provider];
  const anyRunning = rows.some((row) => props.running[runKey(provider, row.index)]);

  return (
    <div className="min-w-0 flex-1 space-y-4">
      <section className={cn(CARD, "flex flex-wrap items-center gap-4 p-5 sm:p-6")}>
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-field)]">
          <LlmProviderLogo provider={provider} size="md" />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold tracking-tight text-foreground">{LLM_PROVIDER_LABELS[provider]}</h2>
            <StatusChip tone={providerHealth.tone}>{providerHealth.label}</StatusChip>
            {status?.envBacked ? <StatusChip tone="warn" dot={false}>Using environment key</StatusChip> : null}
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Serves {capabilities.length} {capabilities.length === 1 ? "capability" : "capabilities"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!readOnly && status?.configured ? (
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={props.onClear}>
              Clear keys
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            disabled={anyRunning || rows.length === 0 || Boolean(structureChanged)}
            onClick={props.onTestAllKeys}
          >
            {anyRunning ? (
              <>
                <Spinner className="mr-2 size-4" aria-hidden />
                Testing…
              </>
            ) : (
              "Run full test"
            )}
          </Button>
        </div>
      </section>

      <section className={cn(CARD, "p-5 sm:p-6")} aria-labelledby="llm-vault">
        <SectionTitle
          title="Key vault"
          hint="Tried top to bottom. A failing key is skipped until it works again."
        />
        {rows.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-[var(--color-border-subtle)] px-4 py-6 text-center text-sm text-muted-foreground">
            No key saved for {LLM_PROVIDER_LABELS[provider]} yet.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--color-border-subtle)]">
            {rows.map((row, position) => {
              const key = runKey(provider, row.index);
              const run = row.typed ? props.draftRuns[key] : props.runs[key];
              const isRunning = Boolean(props.running[key]);
              const health = row.typed && !run ? { tone: "mute" as const, label: "Unsaved key", mark: "–" } : deriveKeyHealth(run, now, isRunning);
              const latency = run?.probes.filter((p) => p.status === "pass" && p.ms !== null).map((p) => p.ms as number) ?? [];
              const typedHint = run?.keyHint ? `••••••••${run.keyHint}` : "••••••••••••••";
              return (
                <li key={row.index} className="py-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="w-28 shrink-0">
                      <p className="text-sm font-semibold text-foreground">
                        {position === 0 ? "Primary" : `Fallback ${position}`}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {envOnly ? "Environment" : row.typed ? "New, not saved" : "Saved"}
                      </p>
                    </div>
                    <div className="min-w-0 flex-1 basis-44">
                      <p className="truncate font-mono text-[13px] text-foreground">
                        {envOnly ? "From server environment" : row.typed ? "Replaces the saved key on Save" : typedHint}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {run ? `Tested ${formatAge(run.ranAt, now)}` : "Never tested"}
                      </p>
                    </div>
                    <StatusChip tone={health.tone}>{health.label}</StatusChip>
                    <p className="w-16 text-sm font-semibold tabular-nums text-foreground">
                      {latency.length ? formatMs(Math.min(...latency)) : "–"}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={activeIndex === row.index ? "default" : "outline"}
                        onClick={() => setSelectedKey(row.index)}
                      >
                        Inspect
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isRunning || (!row.typed && Boolean(structureChanged))}
                        onClick={() => {
                          setSelectedKey(row.index);
                          props.onTestKey(row.index);
                        }}
                      >
                        {isRunning ? <Spinner className="size-3.5" aria-hidden /> : "Test"}
                      </Button>
                      {!readOnly && !envOnly ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={disabled}
                            onClick={() => setEditing(editing === row.index ? null : row.index)}
                          >
                            Replace
                          </Button>
                          {position > 0 ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={disabled}
                              aria-label={`Remove fallback ${position}`}
                              onClick={() => props.onRemoveSlot(row.index)}
                            >
                              Remove
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                  {editing === row.index && !readOnly ? (
                    <SecretInputs
                      provider={provider}
                      idPrefix={`replace-${row.index}`}
                      value={{ apiKey: row.slot.apiKey, accountId: row.slot.accountId, apiToken: row.slot.apiToken }}
                      onChange={(patch) => props.onUpdateSlot(row.index, patch)}
                      className="mt-3"
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {structureChanged ? (
          <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">
            A key was removed. Save changes before testing so results map to the right key.
          </p>
        ) : null}

        {!readOnly && !envOnly ? (
          <AddKeyPanel
            key={rows.length}
            provider={provider}
            disabled={disabled}
            atLimit={slots.length >= 10 && rows.length >= 10}
            onAddKey={props.onAddKey}
            onTestDraft={props.onTestDraft}
          />
        ) : null}
      </section>

      <section className={cn(CARD, "p-5 sm:p-6")} aria-labelledby="llm-suite">
        <SectionTitle
          title="Test suite"
          hint="Four stages with real requests per model. Testing never saves anything."
          right={
            rows.length > 1 ? (
              <div className="flex flex-wrap gap-1.5">
                {rows.map((row, position) => (
                  <Button
                    key={row.index}
                    type="button"
                    size="sm"
                    variant={activeIndex === row.index ? "default" : "outline"}
                    onClick={() => setSelectedKey(row.index)}
                  >
                    {position === 0 ? "Key 1 · Primary" : `Key ${position + 1}`}
                  </Button>
                ))}
              </div>
            ) : null
          }
        />
        {rows.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Add a key to run the suite.</p>
        ) : (
          <>
            <SuiteResultView result={activeRun} running={activeRunning} />
            {!activeRunning ? (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={Boolean(!activeRow?.typed && structureChanged)}
                  onClick={() => props.onTestKey(activeIndex)}
                >
                  {activeRun ? "Run again" : "Run suite"}
                </Button>
                {activeRun ? (
                  <p className="text-xs text-muted-foreground">
                    {activeRun.draft ? "Unsaved key · " : ""}Ran {formatAge(activeRun.ranAt, now)} in {formatMs(activeRun.durationMs)}
                  </p>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </section>

      {!isFirecrawl ? (
        <section className={cn(CARD, "p-5 sm:p-6")} aria-labelledby="llm-models">
          <SectionTitle
            title="Models by capability"
            hint="Status follows the key selected above. Edit a model, then run the suite to verify it before saving."
          />
          <ul className="mt-2 divide-y divide-[var(--color-border-subtle)]">
            {capabilities.map((capability) => {
              const value = props.providerModels[provider]?.[capability] ?? "";
              const defaultModel = DEFAULT_LLM_PROVIDER_MODELS[provider][capability];
              const resolved = resolveProviderModel(provider, capability, props.providerModels);
              const probe = activeRun?.probes.find((p) => p.capabilities.includes(capability));
              const edited = props.editedCapabilities.has(capability);
              const meta = probe?.errorClass ? LLM_TEST_ERROR_META[probe.errorClass] : null;
              return (
                <li key={capability} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <p className="w-full text-sm font-semibold text-foreground sm:w-60">{LLM_CAPABILITY_LABELS[capability]}</p>
                  <div className="min-w-0 flex-1 basis-56">
                    {readOnly ? (
                      <p className="font-mono text-[13px] text-foreground">{resolved ?? "Not set"}</p>
                    ) : (
                      <Input
                        aria-label={`Model for ${LLM_CAPABILITY_LABELS[capability]}`}
                        value={value}
                        disabled={disabled}
                        placeholder={defaultModel ?? "Optional"}
                        className="font-mono text-[13px]"
                        onChange={(event) => props.onModelChange(capability, event.target.value)}
                      />
                    )}
                  </div>
                  <StatusChip tone="mute" dot={false} className="hidden sm:inline-flex">
                    {value.trim() ? "custom" : "default"}
                  </StatusChip>
                  <div className="w-44 shrink-0">
                    {edited ? (
                      <StatusChip tone="warn" dot={false}>Edited, retest</StatusChip>
                    ) : probe?.status === "pass" ? (
                      <StatusChip tone="ok">Verified · {formatMs(probe.ms)}</StatusChip>
                    ) : probe?.status === "fail" ? (
                      <StatusChip tone={meta?.tone === "warn" ? "warn" : "bad"}>
                        {meta?.label ?? "Failed"}
                        {probe.httpStatus ? ` · ${probe.httpStatus}` : ""}
                      </StatusChip>
                    ) : (
                      <StatusChip tone="mute" dot={false}>Not probed</StatusChip>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function SecretInputs({
  provider,
  idPrefix,
  value,
  onChange,
  className,
}: {
  provider: LlmProvider;
  idPrefix: string;
  value: LlmDraftCredential;
  onChange: (patch: Partial<{ apiKey: string; accountId: string; apiToken: string }>) => void;
  className?: string;
}) {
  const [reveal, setReveal] = useState(false);
  const type = reveal ? "text" : "password";
  const toggle = (
    <Button
      type="button"
      size="sm"
      variant="outline"
      aria-label={reveal ? "Hide key" : "Show key"}
      onClick={() => setReveal((current) => !current)}
    >
      {reveal ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
    </Button>
  );

  if (provider === "cloudflare_workers_ai") {
    return (
      <div className={cn("grid gap-2 sm:grid-cols-2", className)}>
        <div>
          <label htmlFor={`${idPrefix}-account`} className="mb-1 block text-xs font-medium text-muted-foreground">
            Account ID
          </label>
          <Input
            id={`${idPrefix}-account`}
            autoComplete="off"
            value={value.accountId ?? ""}
            onChange={(event) => onChange({ accountId: event.target.value })}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-token`} className="mb-1 block text-xs font-medium text-muted-foreground">
            API token
          </label>
          <div className="flex gap-2">
            <Input
              id={`${idPrefix}-token`}
              type={type}
              autoComplete="new-password"
              value={value.apiToken ?? ""}
              onChange={(event) => onChange({ apiToken: event.target.value })}
            />
            {toggle}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={cn("flex gap-2", className)}>
      <label htmlFor={`${idPrefix}-key`} className="sr-only">
        API key
      </label>
      <Input
        id={`${idPrefix}-key`}
        type={type}
        autoComplete="new-password"
        placeholder="Paste the new API key"
        value={value.apiKey ?? ""}
        onChange={(event) => onChange({ apiKey: event.target.value })}
      />
      {toggle}
    </div>
  );
}

function AddKeyPanel({
  provider,
  disabled,
  atLimit,
  onAddKey,
  onTestDraft,
}: {
  provider: LlmProvider;
  disabled: boolean;
  atLimit: boolean;
  onAddKey: (draft: LlmDraftCredential) => void;
  onTestDraft: (draft: LlmDraftCredential) => Promise<LlmTestSuiteResult | null>;
}) {
  const [draft, setDraft] = useState<LlmDraftCredential>({ apiKey: "", accountId: "", apiToken: "" });
  const [result, setResult] = useState<LlmTestSuiteResult | null>(null);
  const [testing, setTesting] = useState(false);
  const isCloudflare = provider === "cloudflare_workers_ai";
  const ready = isCloudflare
    ? Boolean(draft.accountId?.trim() && draft.apiToken?.trim())
    : Boolean(draft.apiKey?.trim());

  if (atLimit) {
    return <p className="mt-4 text-sm text-muted-foreground">This provider is at its limit of 10 keys.</p>;
  }

  const failed = result?.probes.find((probe) => probe.status === "fail");
  const failMeta = failed?.errorClass ? LLM_TEST_ERROR_META[failed.errorClass] : null;
  const authFail = result?.stages.find((stage) => stage.id === "auth" && stage.status === "fail");
  const passed = result?.probes.filter((probe) => probe.status === "pass").length ?? 0;

  return (
    <div className="mt-4 rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)]/30 p-4">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <p className="text-sm font-semibold text-foreground">Add a key</p>
        <p className="text-sm text-muted-foreground">Test it first. Nothing is saved until you save changes.</p>
      </div>
      <SecretInputs
        provider={provider}
        idPrefix={`add-${provider}`}
        value={draft}
        onChange={(patch) => {
          setDraft((current) => ({ ...current, ...patch }));
          setResult(null);
        }}
        className="mt-3"
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!ready || testing || disabled}
          onClick={async () => {
            setTesting(true);
            setResult(null);
            try {
              setResult(await onTestDraft(draft));
            } finally {
              setTesting(false);
            }
          }}
        >
          {testing ? (
            <>
              <Spinner className="mr-2 size-3.5" aria-hidden />
              Testing…
            </>
          ) : (
            "Test before saving"
          )}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!ready || testing || disabled}
          onClick={() => {
            onAddKey(draft);
            setDraft({ apiKey: "", accountId: "", apiToken: "" });
            setResult(null);
          }}
        >
          {result && result.summary === "fail" ? "Add anyway" : "Add to vault"}
        </Button>
        <p aria-live="polite" className={cn("text-sm font-medium", result?.summary === "pass" ? "text-emerald-800 dark:text-emerald-300" : "text-destructive")}>
          {result
            ? result.summary === "pass"
              ? `Key works: ${passed} of ${result.probes.length} probes passed in ${formatMs(result.durationMs)}.`
              : authFail
                ? `${authFail.detail}.`
                : `${failMeta?.label ?? "Some probes failed"}${failed ? `: ${failed.detail}` : ""}`
            : ""}
        </p>
      </div>
    </div>
  );
}
