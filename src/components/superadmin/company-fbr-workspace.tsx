"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import {
  ArrowUpRight,
  Check,
  FlaskConical,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { openCompanyErp } from "@/actions/platform";
import {
  useGlobalLoading,
  useLoadingRouter as useRouter,
} from "@/components/loading/loading-provider";
import { FbrScenarioPickerWidget } from "@/components/fbr-scenario-picker-dialog";
import type { FbrSandboxTestResult, FbrSettingsSaveInput } from "@/components/fbr-settings-form";
import { Input } from "@/components/ui/input";
import { FBR_SANDBOX_ENVIRONMENT } from "@/lib/fbr-constants";
import { mergeSandboxTokenInputs } from "@/lib/fbr-sandbox-credential";
import { FBR_DI_SCENARIO_CATALOG } from "@/lib/fbr-scenarios";
import { cn } from "@/lib/utils";

type Env = "sandbox" | "production";

export type CompanyFbrWorkspaceProps = {
  tenantId: string;
  initialEnvironment: Env;
  useSimulator: boolean;
  businessActivity: string;
  businessSector: string;
  statlCheckEnabled: boolean;
  assignedScenarios: string[];
  /** Per-scenario fiscalization state from real sandbox posts. */
  scenarioStatus: { id: string; fiscalized: boolean }[];
  refDataSyncedAt: string | null;
  sandboxTokenSaved: boolean;
  productionTokenSaved: boolean;
  sandboxTestingDoneAt: string | null;
  productionLiveAt: string | null;
  onSave: (input: FbrSettingsSaveInput) => Promise<void>;
  onTestSandbox: (input: { postCredential: string; validateCredential: string }) => Promise<FbrSandboxTestResult>;
  onSyncReference: () => Promise<{ provinces: number; uoms: number; saleTypeRates: number }>;
  onConfirmSandboxDone: () => Promise<void>;
  onConfirmProductionLive: (input: FbrSettingsSaveInput) => Promise<void>;
};

const CARD = "min-w-0 rounded-[22px] bg-card p-4 md:rounded-[var(--radius-card)] md:p-6";
const H2 = "text-base font-semibold text-foreground md:text-[17px]";
const SUB = "mt-1 text-[13px] leading-relaxed text-muted-foreground";
const BTN_BASE =
  "inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[14px] px-5 text-sm font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-60 md:h-10 md:rounded-full";
const BTN_INK = cn(BTN_BASE, "bg-[var(--color-ink-solid)] text-[var(--color-on-ink)] hover:bg-[#2B2B2B]");
const BTN_LINE = cn(
  BTN_BASE,
  "border border-[var(--color-control-border)] bg-card text-foreground hover:bg-[var(--color-field)]",
);
const INPUT = "h-11 rounded-[14px] bg-[var(--color-field)] text-sm";

function Pill({ tone, children }: { tone: "forest" | "lime" | "violet" | "amber" | "muted"; children: React.ReactNode }) {
  const tones = {
    forest: "bg-[var(--color-forest)]/12 text-[var(--color-forest)]",
    lime: "bg-[var(--color-lime)] text-[#1F3A14]",
    violet: "bg-[var(--color-violet-soft)] text-[#4A2BA8]",
    amber: "bg-amber-400/20 text-amber-900 dark:text-amber-200",
    muted: "bg-[var(--color-field)] text-muted-foreground",
  } as const;
  return (
    <span className={cn("inline-flex items-center rounded-full px-3 py-[3px] text-[12.5px] font-semibold", tones[tone])}>
      {children}
    </span>
  );
}

function sortScenarioIds(ids: string[]) {
  return [...ids].sort(
    (a, b) =>
      FBR_DI_SCENARIO_CATALOG.findIndex((row) => row.id === a) -
      FBR_DI_SCENARIO_CATALOG.findIndex((row) => row.id === b),
  );
}

export function CompanyFbrWorkspace(props: CompanyFbrWorkspaceProps) {
  const {
    tenantId,
    productionTokenSaved,
    sandboxTokenSaved,
    sandboxTestingDoneAt,
    productionLiveAt,
    refDataSyncedAt,
  } = props;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [environment, setEnvironment] = useState<Env>(props.initialEnvironment);
  const [sandboxConfirmed, setSandboxConfirmed] = useState(props.initialEnvironment === "sandbox");
  const [scenarios, setScenarios] = useState<string[]>(() =>
    sortScenarioIds(props.assignedScenarios.filter((id) => FBR_DI_SCENARIO_CATALOG.some((r) => r.id === id))),
  );
  const [testResult, setTestResult] = useState<FbrSandboxTestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [startingTest, setStartingTest] = useState(false);
  const [markingDone, setMarkingDone] = useState(false);
  const [activating, setActivating] = useState(false);
  useGlobalLoading(startingTest, "loading.openingCompany");

  const formRef = useRef<HTMLFormElement>(null);
  const postRef = useRef<HTMLInputElement>(null);
  const validateRef = useRef<HTMLInputElement>(null);
  const prodTokenRef = useRef<HTMLInputElement>(null);

  const isProd = environment === "production";
  const isSandbox = !isProd;

  const doneMap = useMemo(() => new Map(props.scenarioStatus.map((s) => [s.id, s.fiscalized])), [props.scenarioStatus]);
  const passedScenarioIds = useMemo(
    () => props.scenarioStatus.filter((s) => s.fiscalized).map((s) => s.id),
    [props.scenarioStatus],
  );
  const passed = scenarios.filter((id) => doneMap.get(id)).length;
  const sandboxSignedOff = Boolean(sandboxTestingDoneAt) || (scenarios.length > 0 && passed === scenarios.length);

  function buildPayload(overrides?: Partial<FbrSettingsSaveInput>): FbrSettingsSaveInput | null {
    const formEl = formRef.current;
    if (!formEl) return null;
    const fd = new FormData(formEl);
    let sandboxToken = "";
    try {
      sandboxToken = mergeSandboxTokenInputs(
        String(fd.get("sandboxPostCredential") || ""),
        String(fd.get("sandboxValidateCredential") || ""),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid sandbox credentials");
      return null;
    }
    return {
      environment,
      useSimulator: fd.get("useSimulator") === "on",
      sandboxToken,
      productionToken: String(fd.get("productionToken") || ""),
      businessActivity: String(fd.get("businessActivity") || ""),
      businessSector: String(fd.get("businessSector") || ""),
      assignedScenarios: scenarios.join(","),
      statlCheckEnabled: fd.get("statlCheckEnabled") === "on",
      ...overrides,
    };
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSandbox && scenarios.length === 0) {
      toast.error("Select at least one sandbox scenario.");
      return;
    }
    if (isSandbox && !sandboxConfirmed) {
      toast.error("Confirm sandbox testing before saving.");
      return;
    }
    const payload = buildPayload();
    if (!payload) return;
    start(async () => {
      try {
        await props.onSave(payload);
        toast.success("FBR settings saved");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Save failed");
      }
    });
  }

  async function testSandbox() {
    setTestResult(null);
    setTesting(true);
    try {
      setTestResult(
        await props.onTestSandbox({
          postCredential: postRef.current?.value ?? "",
          validateCredential: validateRef.current?.value ?? "",
        }),
      );
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Sandbox connection test failed",
        details: "",
      });
    } finally {
      setTesting(false);
    }
  }

  function sync() {
    start(async () => {
      try {
        const r = await props.onSyncReference();
        toast.success(`Synced: ${r.provinces} provinces, ${r.uoms} UOMs, ${r.saleTypeRates} rates`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Sync failed");
      }
    });
  }

  async function startTesting() {
    setStartingTest(true);
    try {
      const result = await openCompanyErp(tenantId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      router.push("/docs/sale_invoice/new");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open company ERP.");
    } finally {
      setStartingTest(false);
    }
  }

  async function markDone() {
    setMarkingDone(true);
    try {
      await props.onConfirmSandboxDone();
      toast.success("Sandbox testing marked done");
      router.refresh({ feedback: "silent" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update sandbox status");
    } finally {
      setMarkingDone(false);
    }
  }

  async function activateProduction() {
    const pasted = prodTokenRef.current?.value?.trim() ?? "";
    if (!productionTokenSaved && !pasted) {
      toast.error("Paste a production bearer token, then activate.");
      return;
    }
    const payload = buildPayload({ environment: "production", ...(pasted ? { productionToken: pasted } : {}) });
    if (!payload) return;
    setActivating(true);
    try {
      await props.onConfirmProductionLive(payload);
      toast.success("Production active — staff invoices will post to PRAL production.");
      router.refresh({ feedback: "silent" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not activate production");
    } finally {
      setActivating(false);
    }
  }

  function chooseEnv(next: Env) {
    setEnvironment(next);
    if (next === "production") setSandboxConfirmed(true);
    else setSandboxConfirmed(props.initialEnvironment === "sandbox");
  }

  const steps = [
    {
      label: "Sandbox testing",
      note: sandboxTestingDoneAt
        ? `Signed off ${sandboxTestingDoneAt}`
        : scenarios.length
          ? `${passed} of ${scenarios.length} scenarios passed`
          : "No scenarios assigned",
      state: sandboxSignedOff ? "done" : "current",
    },
    {
      label: "Production token",
      note: productionTokenSaved ? "Saved on the server" : "Not saved yet",
      state: productionTokenSaved ? "done" : sandboxSignedOff ? "current" : "pending",
    },
    {
      label: "Production live",
      note: productionLiveAt ? `Confirmed ${productionLiveAt}` : "Not activated yet",
      state: productionLiveAt ? "done" : "pending",
    },
  ] as const;

  const stats = [
    {
      k: "Token",
      v: isProd ? (productionTokenSaved ? "Saved" : "Missing") : sandboxTokenSaved ? "Saved" : "Missing",
      n: isProd ? "Production bearer" : "Sandbox post + validate",
    },
    {
      k: "Scenarios",
      v: scenarios.length ? `${passed} / ${scenarios.length}` : "None",
      n: "Passed in sandbox",
    },
    { k: "Reference data", v: refDataSyncedAt ? refDataSyncedAt.slice(0, 10) : "Never", n: "Last sync" },
    { k: "STATL check", v: props.statlCheckEnabled ? "On" : "Off", n: "Before submission" },
  ];

  const checks = isProd
    ? [
        { label: "Production token saved", done: productionTokenSaved },
        { label: "Sandbox scenarios passed", done: sandboxSignedOff },
        { label: productionLiveAt ? `Production confirmed ${productionLiveAt}` : "Production confirmed", done: Boolean(productionLiveAt) },
        { label: "Reference data synced", done: Boolean(refDataSyncedAt) },
      ]
    : [
        { label: "Sandbox token saved", done: sandboxTokenSaved },
        {
          label: scenarios.length
            ? `All assigned scenarios passed (${passed} of ${scenarios.length})`
            : "Scenarios assigned",
          done: sandboxSignedOff,
        },
        { label: "Reference data synced", done: Boolean(refDataSyncedAt) },
        { label: "Production token saved", done: productionTokenSaved },
      ];
  const doneCount = checks.filter((c) => c.done).length;
  const ready = isProd && Boolean(productionLiveAt);

  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-4 md:gap-5">
      {/* Status overview */}
      <section className={cn(CARD, "flex flex-col gap-5 md:gap-6")}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="hidden size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-violet-soft)] text-[#131313] md:inline-flex">
              <ShieldCheck className="size-[22px]" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold text-foreground md:text-lg">FBR Digital Invoicing</h2>
              <p className="text-[13px] text-muted-foreground">PRAL connection for this company</p>
            </div>
          </div>
          <div
            role="group"
            aria-label="Active environment"
            className="flex w-full gap-1 rounded-2xl bg-[var(--color-field)] p-1 md:inline-flex md:w-fit md:rounded-full"
          >
            {(["sandbox", "production"] as const).map((env) => (
              <button
                key={env}
                type="button"
                aria-pressed={environment === env}
                onClick={() => chooseEnv(env)}
                className={cn(
                  "inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-xl px-[18px] text-sm transition-colors md:h-10 md:flex-none md:rounded-full",
                  environment === env
                    ? "bg-[var(--color-ink-solid)] font-semibold text-[var(--color-on-ink)]"
                    : "font-medium text-muted-foreground hover:bg-card",
                )}
              >
                {env === "sandbox" ? "Sandbox" : "Production"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          {isSandbox ? (
            <div className="flex w-full flex-wrap gap-2.5 md:w-auto">
              {sandboxConfirmed ? (
                <>
                  <button
                    type="button"
                    className={cn(BTN_INK, "max-md:w-full")}
                    disabled={startingTest || pending}
                    onClick={() => void startTesting()}
                  >
                    {startingTest ? "Opening…" : "START TESTING"}
                    <ArrowUpRight className="size-4" aria-hidden />
                  </button>
                  {!sandboxTestingDoneAt ? (
                    <button
                      type="button"
                      className={cn(BTN_LINE, "border-[var(--color-forest)]/40 text-[var(--color-forest)] max-md:w-full")}
                      disabled={markingDone || pending || !sandboxTokenSaved}
                      onClick={() => void markDone()}
                    >
                      {markingDone ? "Saving…" : "Sandbox testing done"}
                    </button>
                  ) : null}
                </>
              ) : (
                <button type="button" className={cn(BTN_INK, "max-md:w-full")} onClick={() => setSandboxConfirmed(true)}>
                  Confirm sandbox testing
                </button>
              )}
            </div>
          ) : null}
        </div>

        <ol className="grid gap-3 md:grid-cols-3" aria-label="Go-live progress">
          {steps.map((s) => (
            <li key={s.label} className="flex items-start gap-3 rounded-2xl bg-[var(--color-field)] p-3.5">
              <span
                className={cn(
                  "inline-flex size-[26px] shrink-0 items-center justify-center rounded-full",
                  s.state === "done" && "bg-[var(--color-forest)] text-white",
                  s.state === "current" && "bg-[var(--color-violet-soft)]",
                  s.state === "pending" && "border-[1.5px] border-dashed border-[var(--color-control-border)] bg-card",
                )}
              >
                {s.state === "done" ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : null}
                {s.state === "current" ? <span className="size-2 rounded-full bg-[#5B38C8]" /> : null}
              </span>
              <div className="min-w-0">
                <div className="text-[14.5px] font-semibold text-foreground">{s.label}</div>
                <div className="mt-0.5 text-[13px] text-muted-foreground">{s.note}</div>
              </div>
            </li>
          ))}
        </ol>

        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          {stats.map((t) => (
            <div key={t.k} className="min-w-0 rounded-2xl bg-[var(--color-field)] px-4 py-3.5">
              <div className="text-[13px] text-muted-foreground">{t.k}</div>
              <div className="mt-0.5 truncate text-xl font-semibold tracking-tight tabular-nums text-foreground md:text-[22px]">
                {t.v}
              </div>
              <div className="mt-0.5 text-[12.5px] text-muted-foreground">{t.n}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-start gap-4 md:gap-5">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4 md:gap-5">
          {/* Hidden inputs keep both credential sets in the form regardless of environment */}
          {isProd ? (
            <section className={cn(CARD, "flex flex-col gap-4")}>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className={H2}>Production bearer token</h2>
                  {productionTokenSaved ? <Pill tone="forest">Token saved</Pill> : null}
                  {productionLiveAt ? <Pill tone="lime">Production live</Pill> : null}
                </div>
              </div>
              <div>
                <label htmlFor="productionToken" className="mb-1.5 block text-[13px] font-semibold text-foreground">
                  Bearer token
                </label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute top-1/2 left-3.5 size-[17px] -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    ref={prodTokenRef}
                    id="productionToken"
                    name="productionToken"
                    type="password"
                    autoComplete="off"
                    placeholder={productionTokenSaved ? "Token on file — paste token to replace" : "Paste PRAL production token"}
                    className={cn(INPUT, "pl-10 font-mono text-xs")}
                  />
                </div>
              </div>
              {productionLiveAt ? (
                <div className="flex items-center gap-2.5 rounded-2xl bg-[var(--color-lime)]/50 px-3.5 py-3 text-[13.5px] text-[#2F4A1A] dark:text-foreground">
                  <Check className="size-[18px] shrink-0" aria-hidden />
                  Production confirmed on {productionLiveAt}. Nothing further to activate.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    className={cn(BTN_INK, "w-fit max-md:w-full")}
                    disabled={activating || pending}
                    onClick={() => void activateProduction()}
                  >
                    {activating ? "Activating…" : "Activate production invoicing"}
                  </button>
                  <p className="text-xs text-muted-foreground">
                    Saves your token, switches this company to PRAL production, and marks production live in one step.
                  </p>
                </div>
              )}
            </section>
          ) : (
            <>
              <section className={cn(CARD, "flex flex-col gap-5")}>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className={H2}>PRAL sandbox APIs</h2>
                    {sandboxTokenSaved ? (
                      <Pill tone="forest">Token saved</Pill>
                    ) : (
                      <Pill tone="amber">Not configured</Pill>
                    )}
                  </div>
                  <p className={SUB}>{FBR_SANDBOX_ENVIRONMENT.tokenHint}</p>
                </div>

                <div className="flex items-start gap-2.5 rounded-[14px] border border-amber-500/25 bg-amber-400/12 px-3.5 py-2.5 text-[13px] leading-relaxed text-amber-950 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
                  <span>
                    Sandbox is on. You can run PRAL scenarios from this company&apos;s <strong>Sale invoice</strong> tab.
                    Company staff still post to production.
                  </span>
                </div>

                <div className="flex flex-col gap-4">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label htmlFor="sandboxPostCredential" className="text-[13px] font-semibold text-foreground">
                        {FBR_SANDBOX_ENVIRONMENT.postLabel}
                      </label>
                      <span className="shrink-0 rounded-md bg-[var(--color-field)] px-2 py-0.5 text-[11.5px] font-semibold text-muted-foreground">
                        Post
                      </span>
                    </div>
                    <div className="relative">
                      <KeyRound
                        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden
                      />
                      <Input
                        ref={postRef}
                        id="sandboxPostCredential"
                        name="sandboxPostCredential"
                        autoComplete="off"
                        placeholder={
                          sandboxTokenSaved
                            ? "Token on file — paste token or link to replace"
                            : "Paste token or link from PRAL"
                        }
                        className={cn(INPUT, "pl-10 font-mono text-xs")}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label htmlFor="sandboxValidateCredential" className="text-[13px] font-semibold text-foreground">
                        {FBR_SANDBOX_ENVIRONMENT.validateLabel}
                      </label>
                      <span className="shrink-0 rounded-md bg-[var(--color-field)] px-2 py-0.5 text-[11.5px] font-semibold text-muted-foreground">
                        Validate
                      </span>
                    </div>
                    <div className="relative">
                      <KeyRound
                        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden
                      />
                      <Input
                        ref={validateRef}
                        id="sandboxValidateCredential"
                        name="sandboxValidateCredential"
                        autoComplete="off"
                        placeholder={
                          sandboxTokenSaved
                            ? "Token on file — paste token or link to replace"
                            : "Paste token or link from PRAL"
                        }
                        className={cn(INPUT, "pl-10 font-mono text-xs")}
                      />
                    </div>
                  </div>
                </div>

                <label
                  className={cn(
                    "flex items-center justify-between gap-4 rounded-[14px] bg-[var(--color-field)] px-4 py-3",
                    sandboxTokenSaved ? "cursor-not-allowed opacity-70" : "cursor-pointer",
                  )}
                >
                  <span>
                    <span className="block text-[13.5px] font-semibold text-foreground">
                      Use simulator when no token is configured
                    </span>
                    <span className="mt-0.5 block text-[12.5px] text-muted-foreground">
                      {sandboxTokenSaved
                        ? "Off while a sandbox token is saved."
                        : "Runs demo sandbox responses until a PRAL security token is pasted above."}
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    name="useSimulator"
                    defaultChecked={props.useSimulator}
                    disabled={sandboxTokenSaved}
                    className="size-5 shrink-0 accent-[var(--color-forest)]"
                  />
                </label>

                <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[12.5px] text-muted-foreground">
                      Verify your token or API link against PRAL before testing invoices.
                    </p>
                    <button
                      type="button"
                      className={cn(
                        BTN_LINE,
                        "max-md:w-full transition-[color,background-color,border-color,transform] active:scale-[0.96]",
                      )}
                      disabled={testing}
                      onClick={() => void testSandbox()}
                    >
                      <FlaskConical className="size-4" aria-hidden />
                      {testing ? "Testing…" : "Test sandbox token or link"}
                    </button>
                  </div>

                  {testResult ? (
                    <div
                      role="status"
                      className={cn(
                        "flex items-start gap-2.5 rounded-[14px] border px-3.5 py-3 text-[13px] leading-relaxed",
                        testResult.ok
                          ? "border-[var(--color-forest)]/25 bg-[var(--color-lime)]/45 text-[#1F3A14] dark:text-foreground"
                          : "border-destructive/20 bg-destructive/10 text-destructive",
                      )}
                    >
                      {testResult.ok ? (
                        <Check className="mt-0.5 size-4 shrink-0" strokeWidth={2.5} aria-hidden />
                      ) : (
                        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                      )}
                      <div className="min-w-0 flex-1">
                        <strong>{testResult.ok ? "Sandbox test passed." : "Sandbox test failed."}</strong>{" "}
                        <span className="[overflow-wrap:anywhere]">{testResult.message}</span>
                        {testResult.details ? (
                          <pre className="mt-2.5 rounded-[10px] bg-card/80 p-3 font-mono text-xs whitespace-pre-wrap text-foreground">
                            {testResult.details}
                          </pre>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              </section>

              <section className={cn(CARD, "flex flex-col gap-4")}>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className={H2}>Assigned scenarios</h2>
                    <Pill tone="violet">
                      {passed} of {scenarios.length} passed
                    </Pill>
                  </div>
                  <p className={SUB}>
                    Each scenario must be fiscalized in sandbox before this company can go live (SN001–SN028 available).
                  </p>
                </div>
                {scenarios.length ? (
                  <div className="grid grid-cols-3 gap-2 md:grid-cols-5">
                    {scenarios.map((id) => {
                      const done = doneMap.get(id) === true;
                      return (
                        <div
                          key={id}
                          className={cn(
                            "flex h-[42px] items-center justify-center gap-1.5 rounded-[14px] text-[13.5px] font-semibold tabular-nums",
                            done
                              ? "bg-[var(--color-lime)] text-[#1F3A14]"
                              : "border border-dashed border-[var(--color-control-border)] bg-[var(--color-field)] text-muted-foreground",
                          )}
                        >
                          {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : null}
                          {id}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                <FbrScenarioPickerWidget
                  selectedScenarios={scenarios}
                  onChange={setScenarios}
                  passedScenarios={passedScenarioIds}
                />
              </section>
            </>
          )}

          <section className={cn(CARD, "flex flex-col gap-4")}>
            <div>
              <h2 className={H2}>Business profile</h2>
            </div>
            <div className="grid gap-3.5 md:grid-cols-2">
              <div>
                <label htmlFor="businessActivity" className="mb-1.5 block text-[13px] font-semibold text-foreground">
                  Business activity
                </label>
                <Input id="businessActivity" name="businessActivity" defaultValue={props.businessActivity} className={INPUT} />
              </div>
              <div>
                <label htmlFor="businessSector" className="mb-1.5 block text-[13px] font-semibold text-foreground">
                  Business sector
                </label>
                <Input id="businessSector" name="businessSector" defaultValue={props.businessSector} className={INPUT} />
              </div>
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl bg-[var(--color-field)] px-4 py-3.5">
              <span>
                <span className="block text-[14.5px] font-semibold text-foreground">STATL registration check</span>
                <span className="mt-0.5 block text-[13px] text-muted-foreground">
                  Verify the buyer&apos;s registration status before an invoice is submitted.
                </span>
              </span>
              <input
                type="checkbox"
                name="statlCheckEnabled"
                defaultChecked={props.statlCheckEnabled}
                className="size-[22px] shrink-0 accent-[var(--color-forest)]"
              />
            </label>
          </section>
        </div>

        <aside className="flex min-w-0 max-w-[380px] flex-[1_1_320px] flex-col gap-4 max-md:max-w-none max-md:basis-full md:gap-5">
          <section className={cn(CARD, ready && "bg-[var(--color-lime)] dark:bg-[var(--color-lime)]/20")}>
            <div className="flex items-baseline justify-between gap-2.5">
              <h2 className={H2}>{ready ? "Ready to invoice" : "Go-live checklist"}</h2>
              <span className="text-[13px] font-semibold tabular-nums">
                {doneCount} of {checks.length}
              </span>
            </div>
            <div className="mt-3.5 h-1.5 overflow-hidden rounded-full bg-foreground/10">
              <div
                className={cn("h-full rounded-full", ready ? "bg-[var(--color-forest)]" : "bg-[#5B38C8]")}
                style={{ width: `${Math.round((doneCount / checks.length) * 100)}%` }}
              />
            </div>
            <ul className="mt-3">
              {checks.map((c) => (
                <li key={c.label} className="flex items-start gap-2.5 py-1.5 text-sm leading-snug">
                  <span
                    className={cn(
                      "mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full",
                      c.done
                        ? "bg-[var(--color-forest)] text-white"
                        : "border-[1.5px] border-dashed border-[var(--color-control-border)] bg-card",
                    )}
                  >
                    {c.done ? <Check className="size-3" strokeWidth={3.2} aria-hidden /> : null}
                  </span>
                  <span>{c.label}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className={cn(CARD, "flex flex-col gap-3.5")}>
            <div>
              <h2 className={H2}>Reference data</h2>
              <p className={SUB}>Last synced: {refDataSyncedAt || "Never"}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["Provinces", "UOMs", "HS codes", "Sale type rates", "SRO schedules"].map((t) => (
                <span key={t} className="rounded-full bg-[var(--color-field)] px-3 py-[3px] text-[12.5px] text-foreground">
                  {t}
                </span>
              ))}
            </div>
            <button type="button" className={cn(BTN_LINE, "max-md:w-full")} disabled={pending} onClick={sync}>
              <RefreshCw className="size-4" aria-hidden />
              Sync FBR reference data
            </button>
          </section>

          <section className={cn(CARD, "flex flex-col gap-2.5")}>
            <button type="submit" className={cn(BTN_INK, "h-12 w-full md:h-12")} disabled={pending}>
              {pending ? "Saving…" : "Save FBR settings"}
            </button>
            <p className="text-center text-[12.5px] text-muted-foreground">Applies to this company only.</p>
          </section>
        </aside>
      </div>
    </form>
  );
}
