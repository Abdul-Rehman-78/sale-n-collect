"use client";

import { useGlobalLoading } from "@/components/loading/loading-provider";

import { useMemo, useRef, useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { toast } from "sonner";
import { openCompanyErp } from "@/actions/platform";
import { saveFbrSettings, syncFbrReferenceDataAction, testFbrSandboxCredentials } from "@/actions/fbr";
import { FormDropdown } from "@/components/ui/dropdown-01";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FBR_SANDBOX_ENVIRONMENT } from "@/lib/fbr-constants";
import { mergeSandboxTokenInputs } from "@/lib/fbr-sandbox-credential";
import { FBR_DI_SCENARIO_CATALOG } from "@/lib/fbr-scenarios";
import { FbrScenarioPickerWidget } from "@/components/fbr-scenario-picker-dialog";
import type { FbrConfig } from "@/types/database";

export type FbrSettingsSaveInput = {
  environment: string;
  useSimulator: boolean;
  sandboxToken: string;
  productionToken: string;
  businessActivity: string;
  businessSector: string;
  assignedScenarios: string;
  statlCheckEnabled: boolean;
};

export type FbrSandboxTestResult = { ok: boolean; message: string; details: string };

function sortScenarioIds(ids: string[]) {
  return [...ids].sort(
    (a, b) =>
      FBR_DI_SCENARIO_CATALOG.findIndex((row) => row.id === a) -
      FBR_DI_SCENARIO_CATALOG.findIndex((row) => row.id === b)
  );
}

function TokenSavedPill() {
  return (
    <span
      className="inline-flex items-center rounded-full bg-[var(--color-forest)]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--color-forest)]"
    >
      Token saved
    </span>
  );
}

export function FbrSettingsForm({
  config,
  assignedScenarios,
  refDataSyncedAt,
  sandboxTokenConfigured,
  productionTokenConfigured = Boolean(config.productionToken?.trim()),
  onSave,
  onTestSandbox,
  onSyncReference,
  staffProductionOnly = false,
  requireSandboxEnableConfirm = false,
  companyTenantId,
  sandboxTestingDoneAt = null,
  productionLiveAt = null,
  onConfirmSandboxDone,
  onConfirmProductionLive,
}: {
  config: FbrConfig;
  assignedScenarios: string[];
  refDataSyncedAt: string | null;
  sandboxTokenConfigured: boolean;
  productionTokenConfigured?: boolean;
  onSave?: (input: FbrSettingsSaveInput) => Promise<void>;
  onTestSandbox?: (input: { postCredential: string; validateCredential: string }) => Promise<FbrSandboxTestResult>;
  onSyncReference?: () => Promise<{ provinces: number; uoms: number; saleTypeRates: number }>;
  /** Company ERP: production token and business fields only (sandbox is platform-managed). */
  staffProductionOnly?: boolean;
  /** Superadmin: must confirm before saving sandbox testing for the company. */
  requireSandboxEnableConfirm?: boolean;
  /** Platform company FBR tab: open ERP sale invoice after **START TESTING**. */
  companyTenantId?: string;
  sandboxTestingDoneAt?: string | null;
  productionLiveAt?: string | null;
  onConfirmSandboxDone?: () => Promise<void>;
  onConfirmProductionLive?: (input: FbrSettingsSaveInput) => Promise<void>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [startingTest, setStartingTest] = useState(false);
  useGlobalLoading(startingTest, "loading.openingCompany");
  const [environment, setEnvironment] = useState(
    staffProductionOnly ? "production" : config.environment
  );
  const [sandboxTestingConfirmed, setSandboxTestingConfirmed] = useState(
    requireSandboxEnableConfirm ? config.environment === "sandbox" : true
  );
  const initialScenarios = useMemo(
    () =>
      sortScenarioIds(
        assignedScenarios.filter((id) => FBR_DI_SCENARIO_CATALOG.some((row) => row.id === id))
      ),
    [assignedScenarios]
  );
  const [selectedScenarios, setSelectedScenarios] = useState<string[]>(initialScenarios);
  const [sandboxTestResult, setSandboxTestResult] = useState<{
    ok: boolean;
    message: string;
    details: string;
  } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const postCredentialRef = useRef<HTMLInputElement>(null);
  const validateCredentialRef = useRef<HTMLInputElement>(null);
  const productionTokenRef = useRef<HTMLInputElement>(null);
  const [testingSandbox, setTestingSandbox] = useState(false);
  const [confirmingSandboxDone, setConfirmingSandboxDone] = useState(false);
  const [confirmingProductionLive, setConfirmingProductionLive] = useState(false);

  const isPlatformCompanyTab = Boolean(requireSandboxEnableConfirm && companyTenantId);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!staffProductionOnly && environment === "sandbox" && selectedScenarios.length === 0) {
      toast.error("Select at least one sandbox scenario.");
      return;
    }
    if (requireSandboxEnableConfirm && environment === "sandbox" && !sandboxTestingConfirmed) {
      toast.error("Confirm sandbox testing before saving.");
      return;
    }
    const fd = new FormData(e.currentTarget);
    let sandboxToken = "";
    try {
      sandboxToken = mergeSandboxTokenInputs(
        String(fd.get("sandboxPostCredential") || ""),
        String(fd.get("sandboxValidateCredential") || "")
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid sandbox credentials");
      return;
    }
    const payload: FbrSettingsSaveInput = {
      environment: staffProductionOnly
        ? "production"
        : String(fd.get("environment") || environment || "sandbox"),
      useSimulator: fd.get("useSimulator") === "on",
      sandboxToken,
      productionToken: String(fd.get("productionToken") || ""),
      businessActivity: String(fd.get("businessActivity") || ""),
      businessSector: String(fd.get("businessSector") || ""),
      assignedScenarios: selectedScenarios.join(","),
      statlCheckEnabled: fd.get("statlCheckEnabled") === "on",
    };
    start(async () => {
      try {
        if (onSave) await onSave(payload);
        else await saveFbrSettings(payload);
        toast.success("FBR settings saved");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Save failed");
      }
    });
  }

  function onTestSandboxCredentials() {
    setSandboxTestResult(null);
    setTestingSandbox(true);
    void (async () => {
      try {
        const credentials = {
          postCredential: postCredentialRef.current?.value ?? "",
          validateCredential: validateCredentialRef.current?.value ?? "",
        };
        const result = onTestSandbox
          ? await onTestSandbox(credentials)
          : await testFbrSandboxCredentials(credentials);
        setSandboxTestResult(result);
      } catch (err) {
        setSandboxTestResult({
          ok: false,
          message: err instanceof Error ? err.message : "Sandbox connection test failed",
          details: "",
        });
      } finally {
        setTestingSandbox(false);
      }
    })();
  }

  function onSync() {
    start(async () => {
      try {
        const result = onSyncReference ? await onSyncReference() : await syncFbrReferenceDataAction();
        toast.success(
          `Synced: ${result.provinces} provinces, ${result.uoms} UOMs, ${result.saleTypeRates} rates`
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Sync failed");
      }
    });
  }

  const isSandbox = !staffProductionOnly && environment === "sandbox";
  const isProduction = !staffProductionOnly && environment === "production";

  async function markSandboxTestingDone() {
    if (!onConfirmSandboxDone) return;
    setConfirmingSandboxDone(true);
    try {
      await onConfirmSandboxDone();
      toast.success("Sandbox testing marked done");
      router.refresh({ feedback: "silent" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update sandbox status");
    } finally {
      setConfirmingSandboxDone(false);
    }
  }

  function buildSavePayloadFromForm(
    formEl: HTMLFormElement,
    overrides?: Partial<FbrSettingsSaveInput>
  ): FbrSettingsSaveInput {
    const fd = new FormData(formEl);
    let sandboxToken = "";
    try {
      sandboxToken = mergeSandboxTokenInputs(
        String(fd.get("sandboxPostCredential") || ""),
        String(fd.get("sandboxValidateCredential") || "")
      );
    } catch {
      sandboxToken = "";
    }
    return {
      environment: staffProductionOnly
        ? "production"
        : String(overrides?.environment ?? fd.get("environment") ?? environment ?? "sandbox"),
      useSimulator: fd.get("useSimulator") === "on",
      sandboxToken: overrides?.sandboxToken ?? sandboxToken,
      productionToken: String((overrides?.productionToken ?? fd.get("productionToken")) || ""),
      businessActivity: String(fd.get("businessActivity") || ""),
      businessSector: String(fd.get("businessSector") || ""),
      assignedScenarios: selectedScenarios.join(","),
      statlCheckEnabled: fd.get("statlCheckEnabled") === "on",
      ...overrides,
    };
  }

  async function activateProductionInvoicing() {
    if (!onConfirmProductionLive) return;
    const formEl = formRef.current;
    if (!formEl) return;

    const pastedToken = productionTokenRef.current?.value?.trim() ?? "";
    const hasToken = productionTokenConfigured || pastedToken.length > 0;
    if (!hasToken) {
      toast.error("Paste a production bearer token, then activate.");
      return;
    }

    setConfirmingProductionLive(true);
    try {
      if (environment !== "production") {
        setEnvironment("production");
      }
      const payload = buildSavePayloadFromForm(formEl, {
        environment: "production",
        ...(pastedToken ? { productionToken: pastedToken } : {}),
      });
      await onConfirmProductionLive(payload);
      toast.success("Production active — staff invoices will post to PRAL production.");
      router.refresh({ feedback: "silent" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not activate production");
    } finally {
      setConfirmingProductionLive(false);
    }
  }

  async function startSandboxTesting() {
    const target = companyTenantId?.trim();
    if (!target) return;
    setStartingTest(true);
    try {
      const result = await openCompanyErp(target);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      router.push("/docs/sale_invoice/new");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open company ERP.");
    } finally {
      setStartingTest(false);
    }
  }

  function onEnvironmentChange(value: string) {
    setEnvironment(value);
    if (!requireSandboxEnableConfirm) return;
    if (value === "production") {
      setSandboxTestingConfirmed(true);
      return;
    }
    if (value === "sandbox" && config.environment !== "sandbox") {
      setSandboxTestingConfirmed(false);
    }
    if (value === "sandbox" && config.environment === "sandbox") {
      setSandboxTestingConfirmed(true);
    }
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <form ref={formRef} onSubmit={onSubmit} className="rounded-xl border bg-white p-4 dark:bg-card">
        <FieldGroup>
          {staffProductionOnly ? (
            <div className="rounded-xl border border-[var(--color-border-subtle)] bg-white p-4 text-sm text-[var(--color-ink)] dark:bg-card">
              <p className="font-medium">Production invoicing</p>
              <p className="mt-2 text-[var(--color-muted-on-field)]">
                Sale invoices in this company always post to FBR production. Sandbox testing and PRAL scenarios are
                configured in Amekit Sales and Collect Platform for your company.
              </p>
            </div>
          ) : (
            <Field>
              <FieldLabel htmlFor="environment">Active environment</FieldLabel>
              <FormDropdown
                name="environment"
                id="environment"
                value={environment}
                aria-label="Active environment"
                options={[
                  { value: "sandbox", label: "Sandbox" },
                  { value: "production", label: "Production" },
                ]}
                onChange={onEnvironmentChange}
              />
            </Field>
          )}

          {requireSandboxEnableConfirm && isSandbox ? (
            <div
              className={`rounded-xl border p-4 text-sm ${
                sandboxTestingConfirmed
                  ? "border-[var(--color-forest)]/35 bg-[var(--color-forest)]/8"
                  : "border-amber-500/40 bg-amber-500/10"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-[var(--color-ink)]">Sandbox</p>
                {sandboxTestingDoneAt ? (
                  <span className="inline-flex rounded-full bg-[var(--color-forest)]/15 px-2.5 py-0.5 text-xs font-semibold text-[var(--color-forest)]">
                    Sandbox done
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-[var(--color-muted-on-field)]">
                When enabled, superadmin can run PRAL sandbox scenarios from the company{" "}
                <strong>Sale invoice</strong> tab. Company staff always post to production.
              </p>
              {sandboxTestingConfirmed ? (
                <div className="mt-3 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="font-medium text-[var(--color-ink)]">Sandbox testing is enabled for this company.</p>
                    {companyTenantId ? (
                      <Button
                        type="button"
                        size="sm"
                        className="font-semibold tracking-wide"
                        disabled={startingTest || pending}
                        onClick={() => void startSandboxTesting()}
                      >
                        {startingTest ? "Opening…" : "START TESTING"}
                      </Button>
                    ) : null}
                  </div>
                  {isPlatformCompanyTab && onConfirmSandboxDone ? (
                    sandboxTestingDoneAt ? (
                      <p className="text-xs text-[var(--color-muted-on-field)]">
                        Marked done on {sandboxTestingDoneAt}.
                      </p>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-fit border-[var(--color-forest)]/40 font-semibold"
                        disabled={
                          confirmingSandboxDone || pending || !sandboxTokenConfigured
                        }
                        onClick={() => void markSandboxTestingDone()}
                      >
                        {confirmingSandboxDone ? "Saving…" : "Sandbox testing done"}
                      </Button>
                    )
                  ) : null}
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3"
                  onClick={() => setSandboxTestingConfirmed(true)}
                >
                  Confirm sandbox testing
                </Button>
              )}
            </div>
          ) : null}

          {isSandbox ? (
            <>
              <div className="rounded-xl border border-[var(--color-forest)]/25 bg-[var(--color-field)] p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold text-[var(--color-ink)]">PRAL sandbox APIs</h2>
                  {sandboxTokenConfigured ? <TokenSavedPill /> : null}
                </div>
                <p className="mt-2 text-[var(--color-muted-on-field)]">{FBR_SANDBOX_ENVIRONMENT.tokenHint}</p>
                <div className="mt-4 space-y-4">
                  <Field>
                    <FieldLabel htmlFor="sandboxPostCredential">{FBR_SANDBOX_ENVIRONMENT.postLabel}</FieldLabel>
                    <p className="mb-1.5 text-xs font-medium text-[var(--color-muted-on-field)]">Token or link</p>
                    <Input
                      ref={postCredentialRef}
                      id="sandboxPostCredential"
                      name="sandboxPostCredential"
                      defaultValue=""
                      placeholder={
                        sandboxTokenConfigured
                          ? "Token on file — paste token or link to replace"
                          : "Paste token or link from PRAL (post API)"
                      }
                      autoComplete="off"
                      className="font-mono text-xs"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="sandboxValidateCredential">{FBR_SANDBOX_ENVIRONMENT.validateLabel}</FieldLabel>
                    <p className="mb-1.5 text-xs font-medium text-[var(--color-muted-on-field)]">Token or link</p>
                    <Input
                      ref={validateCredentialRef}
                      id="sandboxValidateCredential"
                      name="sandboxValidateCredential"
                      defaultValue=""
                      placeholder={
                        sandboxTokenConfigured
                          ? "Token on file — paste token or link to replace"
                          : "Paste token or link from PRAL (validate API)"
                      }
                      autoComplete="off"
                      className="font-mono text-xs"
                    />
                  </Field>
                </div>
                {sandboxTokenConfigured ? (
                  <p className="mt-3 text-xs font-medium text-[var(--color-ink)]">
                    Sandbox security token is saved on the server. Paste a new token or link in either field to replace
                    it.
                  </p>
                ) : null}
              </div>

              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  name="useSimulator"
                  defaultChecked={config.useSimulator}
                  disabled={sandboxTokenConfigured}
                />
                Use simulator when no token configured (demo mode)
                {sandboxTokenConfigured ? (
                  <span className="text-muted-foreground">— disabled while sandbox token is saved</span>
                ) : null}
              </label>

              <div>
                <FieldLabel>Assigned sandbox scenarios (SN001–SN028)</FieldLabel>
                <div className="mt-2">
                  <FbrScenarioPickerWidget
                    selectedScenarios={selectedScenarios}
                    onChange={setSelectedScenarios}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="mt-4"
                  disabled={testingSandbox}
                  onClick={onTestSandboxCredentials}
                >
                  {testingSandbox ? "Testing…" : "Test sandbox token or link"}
                </Button>
              </div>
            </>
          ) : isProduction || staffProductionOnly ? (
            staffProductionOnly ? (
              <div className="rounded-xl border border-[var(--color-forest)]/25 bg-[var(--color-field)] p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold text-[var(--color-ink)]">Production bearer token</h2>
                  {productionTokenConfigured ? <TokenSavedPill /> : null}
                </div>
                <p className="mt-2 text-[var(--color-muted-on-field)]">
                  Shared for your company (one token per tenant). Amekit Sales and Collect Platform may have already
                  saved it — you only need to paste a token here if your administrator asks you to
                  update it.
                </p>
                <Field className="mt-4">
                  <FieldLabel htmlFor="productionToken">Production bearer token</FieldLabel>
                  <Input
                    id="productionToken"
                    name="productionToken"
                    type="password"
                    defaultValue={config.productionToken}
                    placeholder={
                      productionTokenConfigured
                        ? "Token on file — paste token to replace"
                        : "Paste PRAL production token"
                    }
                    autoComplete="off"
                    className="font-mono text-xs"
                  />
                </Field>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--color-forest)]/25 bg-[var(--color-field)] p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold text-[var(--color-ink)]">Production</h2>
                  {productionTokenConfigured ? <TokenSavedPill /> : null}
                  {productionLiveAt ? (
                    <span className="inline-flex rounded-full bg-lime-400/25 px-2.5 py-0.5 text-xs font-semibold text-[var(--color-ink)]">
                      Production live
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-[var(--color-muted-on-field)]">
                  Company staff sale invoices always post to FBR production. Paste the PRAL production bearer token
                  and activate when DI is live.
                </p>
                <Field className="mt-4">
                  <FieldLabel htmlFor="productionToken">Production bearer token</FieldLabel>
                  <Input
                    ref={productionTokenRef}
                    id="productionToken"
                    name="productionToken"
                    type="password"
                    defaultValue={config.productionToken}
                    placeholder={
                      productionTokenConfigured
                        ? "Token on file — paste token to replace"
                        : "Paste PRAL production token"
                    }
                    autoComplete="off"
                    className="font-mono text-xs"
                  />
                </Field>
                {isPlatformCompanyTab && onConfirmProductionLive ? (
                  <div className="mt-4 space-y-2">
                    {productionLiveAt ? (
                      <p className="text-xs text-[var(--color-muted-on-field)]">
                        Production confirmed on {productionLiveAt}.
                      </p>
                    ) : (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          className="font-semibold"
                          disabled={confirmingProductionLive || pending}
                          onClick={() => void activateProductionInvoicing()}
                        >
                          {confirmingProductionLive ? "Activating…" : "Activate production invoicing"}
                        </Button>
                        <p className="text-xs text-[var(--color-muted-on-field)]">
                          Saves your token, switches this company to PRAL production, and marks production live in one
                          step.
                        </p>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            )
          ) : null}

          <Field>
            <FieldLabel htmlFor="businessActivity">Business activity</FieldLabel>
            <Input id="businessActivity" name="businessActivity" defaultValue={config.businessActivity} />
          </Field>
          <Field>
            <FieldLabel htmlFor="businessSector">Business sector</FieldLabel>
            <Input id="businessSector" name="businessSector" defaultValue={config.businessSector} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox name="statlCheckEnabled" defaultChecked={config.statlCheckEnabled} />
            Enable STATL registration check before submission
          </label>
        </FieldGroup>
        <Button type="submit" className="mt-4" disabled={pending}>
          Save FBR settings
        </Button>
      </form>

      {isSandbox && sandboxTestResult ? (
        <div
          role="status"
          className={`rounded-xl border p-4 text-sm ${
            sandboxTestResult.ok
              ? "border-[var(--color-forest)]/35 bg-[var(--color-forest)]/8 text-[var(--color-ink)]"
              : "border-destructive/35 bg-destructive/5 text-destructive"
          }`}
        >
          <p className="font-semibold">{sandboxTestResult.ok ? "Sandbox test passed" : "Sandbox test failed"}</p>
          <p className="mt-2 [overflow-wrap:anywhere]">{sandboxTestResult.message}</p>
          {sandboxTestResult.details ? (
            <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-border/60 bg-card/80 p-3 font-mono text-xs text-[var(--color-ink)]">
              {sandboxTestResult.details}
            </pre>
          ) : null}
        </div>
      ) : null}

      <details className="rounded-xl border bg-white p-4 dark:bg-card">
        <summary className="cursor-pointer font-semibold text-[var(--color-ink)]">Reference data sync</summary>
        <p className="mb-3 mt-3 text-sm text-muted-foreground">
          Last synced: {refDataSyncedAt || "Never"} — provinces, UOMs, HS codes, sale type rates, SRO schedules.
        </p>
        <Button type="button" variant="outline" disabled={pending} onClick={onSync}>
          Sync FBR reference data
        </Button>
      </details>
    </div>
  );
}
