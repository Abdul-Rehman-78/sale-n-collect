"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, ExternalLink, Eye, EyeOff, Loader2 } from "lucide-react";

import { cancelInboundRouteRequestAction } from "@/actions/email-center/receiving-request";
import { requestInboundRouteAction } from "@/actions/email-center/org";
import { EMAIL_DIALOG_CLOSE_BUTTON } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import * as Calls from "./connection-calls";

/** Automatic status re-reads per waiting step (12s apart, so about one minute). "Refresh status" re-arms them. */
const RESEND_MAX_AUTO_REFRESHES = 5;
import { CopyField, FIELD_INPUT, FIELD_LABEL, InlineNotice, TOUCH_BUTTON, useEmailAction, useTr } from "./org-primitives";
import {
  RECEIVING_CHANNEL_LABEL_KEYS,
  approvedCopyKey,
  canCancelReceivingRequest,
  receivingCredentialCheckPassed,
  receivingCredentialFieldsShown,
  receivingFailureText,
  receivingNeedsCredentials,
  receivingProgressIndex,
  receivingSetupDone,
  receivingSetupStep,
  resendReceivingWebhookUrl,
  shouldVerifyOnEntry,
  validateReceivingSecrets,
  waitingWebhookCopy,
  webhookObservationStage,
  webhookTimedOut,
  webhookUrlLabelKey,
  type ReceivingChannel,
} from "./resend-receiving-model";
import {
  RESEND_PENDING_REFRESH_SECONDS,
  findRoute,
  isValidInboundAddress,
  type OrgEmailView,
  type OrgInboundRouteView,
  type ResendReceivingStage,
} from "./view-model";

const RESEND_KEYS_URL = "https://resend.com/api-keys";
const RECEIVING_CHANNELS: ReceivingChannel[] = ["resend_org", "resend_shared"];

/** Footer row: destructive action on the left, Close and the primary action on the right. Stacks on phones with the primary first. */
const FOOTER = "flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end";
const FOOTER_ACTION = cn(TOUCH_BUTTON, "w-full sm:w-auto");
const FOOTER_DESTRUCTIVE = cn(FOOTER_ACTION, "text-destructive hover:text-destructive sm:mr-auto");

export type ResendReceivingSetupProps = {
  /** The org email view (routes, providers, tenant and origin). */
  view: OrgEmailView;
  /** Request stage from resendReceivingStage(view.inboundRoutes). */
  stage: ResendReceivingStage;
  /** The live or newest inbound request for this company, or null. */
  route: OrgInboundRouteView | null;
  /** True when the company cannot change the setup (read-only). */
  readOnly: boolean;
  /** Closes the setup (Close, or Done when the route is ready). */
  onClose: () => void;
};

export type ResendReceivingDialogProps = Omit<ResendReceivingSetupProps, "onClose"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type CredentialMode = "keep" | "replace";
type Notice = { tone: "error" | "success"; text: string };
type Working = "save" | "verify" | null;

/**
 * Resend Receiving setup body. The steps follow salesflow's order: save the receiving key and
 * signing secret, check them, request an inbound address, wait for approval, then paste the
 * webhook endpoint and let the observation finish. Renders without a dialog shell so it can sit
 * inline or inside ResendReceivingDialog.
 */
export function ResendReceivingSetup({ view, stage, route, readOnly, onClose }: ResendReceivingSetupProps) {
  const t = useTr();
  const router = useRouter();
  const { run, loader } = useEmailAction();
  const [refreshing, startRefresh] = useTransition();

  const receiving = view.providers.resend_receiving;
  const receivingRoute = findRoute(view.routes, "resend_receiving");
  const health = receivingRoute?.health ?? null;
  const approved = stage === "approved" && route !== null;
  const done = receivingSetupDone({ approved, routeActive: route?.active === true, health });
  const webhookStage = webhookObservationStage(receivingRoute?.diagnosticStages ?? []);
  const timedOut = approved && webhookTimedOut(health, webhookStage);
  const hasStoredKey = receiving?.hasApiKeys === true;
  const hasStoredSecret = receiving?.hasWebhookSecret === true;
  const failureCode = receivingRoute?.failureCode ?? "";
  const credentialCheckPassed = receivingCredentialCheckPassed(receivingRoute?.diagnosticStages ?? []);
  const step = receivingSetupStep({ stage, done, health, hasStoredKey, failureCode, credentialCheckPassed });
  const progress = receivingProgressIndex(step);
  // Shared routes verify with the platform key and secret after approval, so the company's keys are not asked for then.
  const credentialFields = receivingCredentialFieldsShown(route?.channel ?? null);
  const keysNeeded = credentialFields && receivingNeedsCredentials({ hasStoredKey, health, failureCode });
  const webhookEndpoint = route
    ? resendReceivingWebhookUrl(route.channel, view.origin, view.tenantId)
    : resendReceivingWebhookUrl("resend_org", view.origin, view.tenantId);

  // Request form.
  const [channel, setChannel] = useState<ReceivingChannel>("resend_org");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requested, setRequested] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  // Credentials.
  const [keyMode, setKeyMode] = useState<CredentialMode>(hasStoredKey ? "keep" : "replace");
  const [key, setKey] = useState("");
  const [secretMode, setSecretMode] = useState<CredentialMode>(hasStoredSecret ? "keep" : "replace");
  const [secret, setSecret] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [working, setWorking] = useState<Working>(null);

  // Automatic status refresh is capped: after RESEND_MAX_AUTO_REFRESHES re-reads the page stops
  // polling on its own, so a dialog left open does not re-render the server tree forever.
  // "Refresh status" always works and re-arms the automatic refresh.
  const [tick, setTick] = useState(0);
  const [autoRefreshes, setAutoRefreshes] = useState(0);
  const polling = step === "pending" || step === "webhook" || step === "checking";
  const autoPolling = polling && autoRefreshes < RESEND_MAX_AUTO_REFRESHES;
  useEffect(() => {
    if (!autoPolling) return;
    const id = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(id);
  }, [autoPolling]);
  useEffect(() => {
    if (autoPolling && tick > 0 && tick % RESEND_PENDING_REFRESH_SECONDS === 0) {
      setAutoRefreshes((count) => count + 1);
      router.refresh();
    }
  }, [tick, autoPolling, router]);
  const secondsLeft = RESEND_PENDING_REFRESH_SECONDS - (tick % RESEND_PENDING_REFRESH_SECONDS);

  function refreshStatus() {
    setTick(0);
    setAutoRefreshes(0);
    startRefresh(() => router.refresh());
  }

  // The check runs once on entry to a step that needs it: the key check after the keys are saved,
  // and the approved route's check. A timed-out run is not restarted silently.
  const entryStartedRef = useRef(false);
  const autoVerify =
    !readOnly &&
    (step === "verify" ||
      shouldVerifyOnEntry({
        approved,
        readOnly,
        hasStoredCredentials: !credentialFields || (hasStoredKey && hasStoredSecret),
        health,
        timedOut,
        done,
      }));
  useEffect(() => {
    if (!autoVerify || entryStartedRef.current) return;
    entryStartedRef.current = true;
    setWorking("verify");
    void Calls.verifyRoute("resend_receiving").then((result) => {
      setWorking(null);
      setNotice(result.ok ? null : { tone: "error", text: result.message ?? t("emailOrg.route.failed") });
      router.refresh();
    });
  }, [autoVerify, router, t]);

  async function requestAddress() {
    setRequestError(null);
    const normalized = address.trim().toLowerCase();
    if (!isValidInboundAddress(normalized)) {
      setRequestError(t("emailOrg.receiving.resend.invalidAddress"));
      return;
    }
    const result = await run(() => requestInboundRouteAction({ address: normalized, channel }));
    if (result.ok) {
      setAddress("");
      setRequested(result.message ?? null);
    } else {
      setRequestError(result.message ?? t("emailOrg.common.error"));
    }
  }

  async function cancelRequest(): Promise<void> {
    if (!route) return;
    await run(() => cancelInboundRouteRequestAction({ routeId: route.id }));
  }

  /** Saves the keys that were typed (or keeps the stored ones), then runs the key check. */
  async function saveAndVerify() {
    setFormError(null);
    if (!credentialFields) {
      // Shared route: nothing to save. Verify runs with the platform credentials.
      await verifyAgain();
      return;
    }
    const keyReplace = !hasStoredKey || keyMode === "replace";
    const secretReplace = !hasStoredSecret || secretMode === "replace";
    const valid = validateReceivingSecrets({ keyReplace, key, secretReplace, secret });
    if (!valid.ok) {
      setFormError(t(valid.messageKey));
      return;
    }
    setWorking("save");
    const saved = await run(
      () =>
        Calls.saveRouteDraft("resend_receiving", {
          receiving: {
            apiKey: Calls.secretAction(keyReplace ? "replace" : "stored", key.trim()),
            webhookSecret: Calls.secretAction(secretReplace ? "replace" : "stored", secret.trim()),
          },
        }),
      { silent: true, quiet: true },
    );
    if (!saved.ok) {
      setWorking(null);
      setNotice({ tone: "error", text: saved.message ?? t("emailOrg.common.error") });
      return;
    }
    setKey("");
    setSecret("");
    setKeyMode("keep");
    setSecretMode("keep");
    setWorking("verify");
    const verified = await run(() => Calls.verifyRoute("resend_receiving"), { silent: true, quiet: true });
    setWorking(null);
    setNotice(verified.ok ? null : { tone: "error", text: verified.message ?? t("emailOrg.route.failed") });
  }

  async function verifyAgain() {
    setNotice(null);
    setWorking("verify");
    const result = await run(() => Calls.verifyRoute("resend_receiving"), { silent: true, quiet: true });
    setWorking(null);
    if (!result.ok) setNotice({ tone: "error", text: result.message ?? t("emailOrg.route.failed") });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    if (step === "request") void requestAddress();
    else if (step === "credentials" || (step === "webhook" && keysNeeded)) void saveAndVerify();
    else if (step === "verify") void verifyAgain();
  }

  const canCancel = canCancelReceivingRequest(stage, readOnly) && route !== null;
  const busy = working !== null;
  const failure = !approved && failureCode ? receivingFailureText(failureCode) : approved && !timedOut && receivingRoute ? receivingFailureText(receivingRoute.failureCode) : null;
  const failureText = failure ? ("key" in failure ? t(failure.key) : failure.text) : null;
  const waiting = approved && !done ? waitingWebhookCopy({ health, stage: webhookStage }) : null;
  const waitingText = waiting ? (waiting.message ?? t(waiting.key ?? "emailOrg.receiving.resend.waitingWebhook")) : null;

  const closeButton = (
    <Button type="button" variant="outline" className={FOOTER_ACTION} onClick={onClose}>
      {t("emailOrg.receiving.resend.close")}
    </Button>
  );
  const refreshButton = (
    <Button type="button" variant="outline" className={FOOTER_ACTION} disabled={refreshing} onClick={refreshStatus}>
      {refreshing ? t("emailOrg.receiving.resend.refreshing") : t("emailOrg.receiving.resend.refreshStatus")}
    </Button>
  );
  const cancelRequestButton = canCancel ? (
    <Button type="button" variant="outline" className={FOOTER_DESTRUCTIVE} onClick={() => setCancelOpen(true)}>
      {t("emailOrg.receiving.resend.cancelSetup")}
    </Button>
  ) : null;

  let body: ReactNode = null;
  let actions: ReactNode = null;

  if (readOnly && step !== "done" && step !== "pending" && step !== "webhook") {
    body = <p className="text-sm text-muted-foreground">{t("emailOrg.receiving.resend.readOnlyCopy")}</p>;
    actions = closeButton;
  } else if (step === "done") {
    body = (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-[var(--color-success-soft)] text-[var(--color-success-ink)]">
          <Check className="size-6" aria-hidden />
        </span>
        <p className="text-base font-semibold">{t("emailOrg.receiving.resend.doneTitle")}</p>
        {route ? <p className="max-w-full text-sm break-all text-muted-foreground [overflow-wrap:anywhere]">{route.address}</p> : null}
      </div>
    );
    actions = (
      <Button type="button" className={FOOTER_ACTION} onClick={onClose}>
        {t("emailOrg.receiving.resend.done")}
      </Button>
    );
  } else if (step === "pending" && route) {
    body = (
      <div className="min-w-0 space-y-3 rounded-xl bg-[var(--color-field)] p-3">
        <p className="text-sm font-medium">{t("emailOrg.receiving.resend.pendingTitle")}</p>
        <p className="min-w-0 text-sm font-medium break-all [overflow-wrap:anywhere]">{route.address}</p>
        <p className="text-sm text-muted-foreground">{t("emailOrg.receiving.resend.pendingCopy")}</p>
        {autoPolling ? <p className="text-xs text-muted-foreground tabular-nums">{t("emailOrg.receiving.resend.refreshIn", { seconds: secondsLeft })}</p> : null}
      </div>
    );
    actions = (
      <>
        {cancelRequestButton}
        {closeButton}
        {refreshButton}
      </>
    );
  } else if (step === "webhook" && route) {
    body = (
      <div className="min-w-0 space-y-4">
        <div className="min-w-0 space-y-1 rounded-xl bg-[var(--color-success-soft)] px-3 py-2 text-[var(--color-success-ink)]">
          <p className="text-sm font-semibold">{t("emailOrg.receiving.resend.routeApproved")}</p>
          <p className="text-sm break-all [overflow-wrap:anywhere]">{route.address}</p>
        </div>
        <div className="min-w-0 space-y-3">
          <p className="text-sm text-muted-foreground">{t(approvedCopyKey(route.channel))}</p>
          <CopyField label={t(webhookUrlLabelKey(route.channel))} value={webhookEndpoint} />
          {working === "verify" ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {t("emailOrg.receiving.resend.checkingWebhook")}
            </p>
          ) : waitingText ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              {waitingText}
            </p>
          ) : null}
          {timedOut ? <InlineNotice tone="error">{t("emailOrg.receiving.resend.timedOut")}</InlineNotice> : null}
          {failureText ? <InlineNotice tone="error">{failureText}</InlineNotice> : null}
        </div>
        {!readOnly && keysNeeded ? (
          <div className="min-w-0 space-y-4">
            <CredentialFields
              hasStoredKey={hasStoredKey}
              hasStoredSecret={hasStoredSecret}
              keyMode={keyMode}
              setKeyMode={setKeyMode}
              secretMode={secretMode}
              setSecretMode={setSecretMode}
              keyValue={key}
              setKeyValue={setKey}
              secretValue={secret}
              setSecretValue={setSecret}
            />
            {formError ? <InlineNotice tone="error">{formError}</InlineNotice> : null}
          </div>
        ) : null}
        {notice ? <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice> : null}
      </div>
    );
    actions = (
      <>
        {closeButton}
        {!done ? refreshButton : null}
        {timedOut && !readOnly ? (
          <Button type="button" variant="outline" className={FOOTER_ACTION} disabled={busy} onClick={verifyAgain}>
            {t("emailOrg.common.verifyAgain")}
          </Button>
        ) : null}
        {!readOnly && keysNeeded ? (
          <Button type="submit" className={FOOTER_ACTION} disabled={busy}>
            {working === "save" || working === "verify" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {t("emailOrg.receiving.resend.verify")}
          </Button>
        ) : null}
      </>
    );
  } else if (step === "checking") {
    body = (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t("emailOrg.receiving.resend.checkingKey")}
      </p>
    );
    actions = (
      <>
        {closeButton}
        {refreshButton}
      </>
    );
  } else if (step === "verify") {
    body = (
      <div className="min-w-0 space-y-3">
        <p className="text-sm text-muted-foreground">{t("emailOrg.receiving.resend.keysSavedVerify")}</p>
        {working === "verify" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t("emailOrg.receiving.resend.checkingKey")}
          </p>
        ) : null}
        {notice ? <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice> : null}
      </div>
    );
    actions = (
      <>
        {closeButton}
        <Button type="submit" className={FOOTER_ACTION} disabled={busy}>
          {working === "verify" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {t("emailOrg.common.verifyAgain")}
        </Button>
      </>
    );
  } else if (step === "credentials") {
    body = (
      <div className="min-w-0 space-y-5">
        <CredentialFields
          hasStoredKey={hasStoredKey}
          hasStoredSecret={hasStoredSecret}
          keyMode={keyMode}
          setKeyMode={setKeyMode}
          secretMode={secretMode}
          setSecretMode={setSecretMode}
          keyValue={key}
          setKeyValue={setKey}
          secretValue={secret}
          setSecretValue={setSecret}
          keyHelp={t("emailOrg.receiving.resend.keysHelp")}
          keyAction={
            <a
              href={RESEND_KEYS_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground md:min-h-0"
            >
              {t("emailOrg.receiving.resend.getKey")}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          }
          between={
            <div className="min-w-0 space-y-2">
              <CopyField label={t("emailOrg.receiving.resend.endpointLabel")} value={webhookEndpoint} />
              <p className="text-xs leading-5 text-muted-foreground">{t("emailOrg.receiving.resend.endpointHelp")}</p>
            </div>
          }
          secretHelp={t("emailOrg.receiving.resend.secretHelp")}
        />
        {failureText ? <InlineNotice tone="error">{failureText}</InlineNotice> : null}
        {formError ? <InlineNotice tone="error">{formError}</InlineNotice> : null}
        {notice ? <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice> : null}
      </div>
    );
    actions = (
      <>
        {closeButton}
        <Button type="submit" className={FOOTER_ACTION} disabled={busy}>
          {working === "save" || working === "verify" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {working === "save" ? t("emailOrg.common.saving") : working === "verify" ? t("emailOrg.receiving.resend.checkingKey") : t("emailOrg.receiving.resend.verify")}
        </Button>
      </>
    );
  } else {
    // request (stage none, rejected, or revoked)
    body = (
      <div className="min-w-0 space-y-4">
        <p className="text-sm text-muted-foreground">{t("emailOrg.receiving.resend.addressHelp")}</p>
        {stage === "rejected" || stage === "revoked" ? (
          <InlineNotice tone="error">
            {t(stage === "rejected" ? "emailOrg.receiving.resend.rejectedTitle" : "emailOrg.receiving.resend.revokedTitle")}
            {route?.reviewReason ? ` · ${t("emailOrg.receiving.resend.reason", { reason: route.reviewReason })}` : ""}
          </InlineNotice>
        ) : null}
        {requestError ? <InlineNotice tone="error">{requestError}</InlineNotice> : null}
        {requested ? <InlineNotice tone="success">{requested}</InlineNotice> : null}
        <Field className="min-w-0 gap-1.5">
          <FieldLabel className={FIELD_LABEL} htmlFor="email-receiving-address">
            {t("emailOrg.receiving.resend.address")}
          </FieldLabel>
          <Input
            id="email-receiving-address"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={address}
            placeholder={t("emailOrg.receiving.resend.addressPlaceholder")}
            onChange={(event) => setAddress(event.target.value)}
            className={FIELD_INPUT}
          />
        </Field>
        <div className="min-w-0">
          <button
            type="button"
            aria-expanded={advancedOpen}
            aria-controls="email-receiving-advanced"
            onClick={() => setAdvancedOpen((value) => !value)}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground md:min-h-8"
          >
            {advancedOpen ? t("emailOrg.receiving.resend.hideAdvanced") : t("emailOrg.receiving.resend.advanced")}
            <ChevronDown className={cn("size-4 transition-transform", advancedOpen && "rotate-180")} aria-hidden />
          </button>
          {advancedOpen ? (
            <div id="email-receiving-advanced" className="mt-2 min-w-0">
              <Field className="min-w-0 gap-1.5">
                <FieldLabel className={FIELD_LABEL}>{t("emailOrg.receiving.resend.channel")}</FieldLabel>
                <ErpDropdown
                  value={channel}
                  onChange={(value) => setChannel(value as ReceivingChannel)}
                  options={RECEIVING_CHANNELS.map((value) => ({ value, label: t(RECEIVING_CHANNEL_LABEL_KEYS[value]) }))}
                  aria-label={t("emailOrg.receiving.resend.channel")}
                  size="lg"
                  matchTriggerWidth
                  className="w-full"
                />
              </Field>
            </div>
          ) : null}
        </div>
      </div>
    );
    actions = (
      <>
        {closeButton}
        <Button type="submit" className={FOOTER_ACTION} disabled={busy || !address.trim()}>
          {t("emailOrg.receiving.resend.request")}
        </Button>
      </>
    );
  }

  return (
    <>
      <form className="min-w-0 space-y-5" onSubmit={onSubmit} noValidate>
        <ReceivingProgress index={progress} />

        {body}

        <div className={FOOTER}>{actions}</div>
      </form>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={t("emailOrg.receiving.resend.cancelTitle")}
        description={t("emailOrg.receiving.resend.cancelDescription", { address: route?.address ?? "" })}
        confirmLabel={t("emailOrg.receiving.resend.cancelSetup")}
        cancelLabel={t("emailOrg.common.cancel")}
        confirmVariant="destructive"
        onConfirm={cancelRequest}
      />
      {loader}
    </>
  );
}

/** Three-step progress: keys, address, webhook. The current step is marked for assistive tech. */
function ReceivingProgress({ index }: { index: 0 | 1 | 2 | 3 }) {
  const t = useTr();
  const labels = [
    t("emailOrg.receiving.resend.stepKeys"),
    t("emailOrg.receiving.resend.stepAddress"),
    t("emailOrg.receiving.resend.stepWebhook"),
  ];
  return (
    <ol aria-label={t("emailOrg.receiving.resend.progress")} className="grid grid-cols-3 gap-2">
      {labels.map((label, position) => {
        const complete = index > position;
        const current = index === position;
        return (
          <li
            key={label}
            aria-current={current ? "step" : undefined}
            className="flex min-w-0 flex-col gap-1.5"
          >
            <span
              aria-hidden
              className={cn(
                "h-1 rounded-full transition-colors",
                complete ? "bg-foreground" : current ? "bg-foreground/60" : "bg-[var(--color-field)]",
              )}
            />
            <span
              className={cn(
                "flex min-w-0 items-center gap-1.5 text-xs font-medium",
                complete || current ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] tabular-nums",
                  complete ? "bg-foreground text-background" : "border border-border",
                )}
                aria-hidden
              >
                {complete ? <Check className="size-2.5" /> : position + 1}
              </span>
              <span className="truncate">{label}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The receiving key and signing secret, each with Keep current / Replace when one is saved. */
function CredentialFields({
  hasStoredKey,
  hasStoredSecret,
  keyMode,
  setKeyMode,
  secretMode,
  setSecretMode,
  keyValue,
  setKeyValue,
  secretValue,
  setSecretValue,
  keyHelp,
  keyAction,
  between,
  secretHelp,
}: {
  hasStoredKey: boolean;
  hasStoredSecret: boolean;
  keyMode: CredentialMode;
  setKeyMode: (mode: CredentialMode) => void;
  secretMode: CredentialMode;
  setSecretMode: (mode: CredentialMode) => void;
  keyValue: string;
  setKeyValue: (value: string) => void;
  secretValue: string;
  setSecretValue: (value: string) => void;
  keyHelp?: string;
  keyAction?: ReactNode;
  /** Rendered between the key and the signing secret (the webhook endpoint in the keys step). */
  between?: ReactNode;
  secretHelp?: string;
}) {
  const t = useTr();
  return (
    <div className="min-w-0 space-y-5">
      <CredentialField
        id="email-receiving-key"
        label={t("emailOrg.receiving.resend.receivingKey")}
        hasStored={hasStoredKey}
        mode={keyMode}
        onModeChange={(next) => {
          setKeyValue("");
          setKeyMode(next);
        }}
        value={keyValue}
        onValueChange={setKeyValue}
        placeholder={t("emailOrg.route.keyPlaceholder")}
        storedLabel={t("emailOrg.common.usingStoredKey")}
        helper={keyHelp}
        action={keyAction}
      />
      {between}
      <CredentialField
        id="email-receiving-secret"
        label={t("emailOrg.receiving.resend.webhookSecretLabel")}
        hasStored={hasStoredSecret}
        mode={secretMode}
        onModeChange={(next) => {
          setSecretValue("");
          setSecretMode(next);
        }}
        value={secretValue}
        onValueChange={setSecretValue}
        placeholder={t("emailOrg.receiving.resend.secretPlaceholder")}
        storedLabel={t("emailOrg.receiving.resend.usingStoredSecret")}
        helper={secretHelp}
      />
    </div>
  );
}

/**
 * A stored secret is never shown back. Keep current keeps it; Replace opens an input. A blank input
 * is never treated as keep. The value can be revealed while typing.
 */
function CredentialField({
  id,
  label,
  hasStored,
  mode,
  onModeChange,
  value,
  onValueChange,
  placeholder,
  storedLabel,
  helper,
  action,
}: {
  id: string;
  label: string;
  hasStored: boolean;
  mode: CredentialMode;
  onModeChange: (next: CredentialMode) => void;
  value: string;
  onValueChange: (next: string) => void;
  placeholder: string;
  storedLabel: string;
  helper?: string;
  action?: ReactNode;
}) {
  const t = useTr();
  const [revealed, setRevealed] = useState(false);
  const replacing = !hasStored || mode === "replace";
  const options: Array<{ value: CredentialMode; label: string }> = [
    { value: "keep", label: t("emailOrg.common.keepCurrent") },
    { value: "replace", label: t("emailOrg.common.replace") },
  ];
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className={FIELD_LABEL}>
          {label}
        </label>
        <div className="flex min-w-0 items-center gap-3">
          {action}
          {hasStored ? (
          <div role="group" aria-label={label} className="inline-flex rounded-full bg-[var(--color-field)] p-0.5">
            {options.map((option) => {
              const pressed = mode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => {
                    if (option.value !== mode) onModeChange(option.value);
                  }}
                  className={cn(
                    "min-h-11 rounded-full px-3 text-xs font-medium transition-colors md:min-h-7",
                    pressed ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          ) : null}
        </div>
      </div>
      {replacing ? (
        <div className="relative">
          <Input
            id={id}
            type={revealed ? "text" : "password"}
            autoComplete="new-password"
            spellCheck={false}
            value={value}
            placeholder={placeholder}
            onChange={(event) => onValueChange(event.target.value)}
            className={cn(FIELD_INPUT, "w-full pr-11")}
          />
          <button
            type="button"
            aria-label={revealed ? t("emailOrg.receiving.resend.hideValue") : t("emailOrg.receiving.resend.showValue")}
            onClick={() => setRevealed((value) => !value)}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            {revealed ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
      ) : (
        <p className="flex items-center gap-2 rounded-xl bg-[var(--color-field)] px-3 py-2 text-sm text-muted-foreground">
          <Check className="size-4 text-[var(--color-success-ink)]" aria-hidden />
          {storedLabel}
        </p>
      )}
      {helper ? <p className="text-xs leading-5 text-muted-foreground">{helper}</p> : null}
    </div>
  );
}

/** Dialog shell around ResendReceivingSetup. Same props as before, plus open and onOpenChange. */
export function ResendReceivingDialog({ open, onOpenChange, view, stage, route, readOnly }: ResendReceivingDialogProps) {
  const t = useTr();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-md:inset-0 max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:overflow-y-auto max-md:rounded-none sm:max-w-lg"
        closeButtonClassName={EMAIL_DIALOG_CLOSE_BUTTON}
      >
        <DialogHeader>
          <DialogTitle>{t("emailOrg.receiving.resend.setupTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{t("emailOrg.receiving.resend.subtitle")}</DialogDescription>
        </DialogHeader>
        <ResendReceivingSetup
          view={view}
          stage={stage}
          route={route}
          readOnly={readOnly}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
