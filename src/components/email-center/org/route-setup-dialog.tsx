"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { EMAIL_DIALOG_CLOSE_BUTTON, EmailProviderTile } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  getSmtpPreset,
  portForcesTls,
  presetForHost,
  presetToFormValues,
  type SmtpPreset,
  type SmtpPresetId,
} from "@/lib/email-center/smtp-presets";
import { SMTP_PRESET_COPY_KEYS } from "./smtp-preset-copy";
import { cn } from "@/lib/utils";


import * as Calls from "./connection-calls";
import type { ConnectionCallResult } from "./connection-calls";
import { DeliveryConfirmation, type DeliveryFeedback } from "./delivery-confirmation";
import {
  deliveryBlockMode,
  deliveryBlockVisible,
  deliveryStageWaiting,
  inboxToPersist,
  newInboxProblem,
  wrongInboxChangeAllowed,
} from "./delivery-flow";
import { isSmtpInstanceKey } from "@/lib/email-center/diagnostics/stages";
import { DiagnosticPanel } from "./diagnostic-panel";
import { GmailSendSetup } from "./gmail-send-setup";
import {
  resendFailureCopyKey,
  resendPrimaryLabelKey,
  saveThenVerify,
  shouldAutoVerifyResend,
  type ResendPhase,
} from "./resend-send-flow";
import { ResendSendSetup } from "./resend-send-setup";
import { SmtpSetup, type SmtpFormValues } from "./smtp-setup";
import { smtpFailureCopyKey, usesSmtpForm } from "./smtp-send-flow";
import {
  FIELD_INPUT,
  FIELD_LABEL,
  HealthBadge,
  InlineNotice,
  TOUCH_BUTTON,
  useEmailAction,
  useTr,
  type SecretMode,
} from "./org-primitives";
import {
  DELIVERY_CODE_PATTERN,
  ROUTE_TITLE_KEYS,
  activateBlockReasonKey,
  cooldownRemaining,
  deliveryCodeAutoSubmits,
  deliveryInboxRule,
  healthLabelFor,
  isSmtpRouteKey,
  providerForSendRoute,
  routeDescriptionKeyFor,
  routeTitleKeyFor,
  showDiagnostics,
  type OrgEmailView,
  type OrgRouteView,
  type SendRouteKey,
} from "./view-model";

const OUTLOOK_HOST = "smtp.office365.com";
const OUTLOOK_PORT = 587;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  routeKey: SendRouteKey;
  view: OrgEmailView;
  route: OrgRouteView | null;
  readOnly: boolean;
  /** Parent confirms replacing an active route before calling activation. */
  onActivate: () => void;
  /** SMTP provider preset picked from the add block. Sets host, port and TLS for a new SMTP setup. */
  smtpPreset?: SmtpPreset | null;
  /**
   * A new setup from an add-channel row. It opens blank (or on the chosen preset) and never
   * prefills from the saved SMTP settings, so Custom SMTP is not shown with another provider's login.
   */
  newSetup?: boolean;
};

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/**
 * Route setup dialog shell. Owns the form state and the save, verify and
 * delivery actions. The provider forms, the delivery block and the diagnostic
 * panel are separate components.
 */
export function RouteSetupDialog({
  open,
  onOpenChange,
  routeKey,
  view,
  route: savedRoute,
  readOnly,
  onActivate,
  smtpPreset = null,
  newSetup = false,
}: Props) {
  const t = useTr();
  const baseId = useId();
  // A new setup has no route yet, so none of the saved route's status, delivery or diagnostics shows.
  // A new setup has no route until its first save or verify; after that the saved route drives the dialog.
  const [savedOnce, setSavedOnce] = useState(false);
  const route = newSetup && !savedOnce ? null : savedRoute;
  const { run, loader } = useEmailAction();
  const health = route ? healthLabelFor(route.health) : "not_enabled";

  // Resend API key: stored key, replacement, or removal. Blank is never "keep".
  const resendStored = view.providers.resend?.hasApiKeys === true;
  const [apiKeyMode, setApiKeyMode] = useState<SecretMode>(resendStored ? "stored" : "replace");
  const [apiKey, setApiKey] = useState("");

  // SMTP. Custom SMTP and the Outlook tab share one saved SMTP record. Port 465 always keeps TLS on.
  // Outlook keeps its own saved settings. Custom SMTP and its presets share the main SMTP record.
  // Each SMTP mailbox shows its own saved settings; the fixed routes read their provider rows.
  const savedSmtp = newSetup ? null : isSmtpInstanceKey(routeKey) ? (route?.smtpSettings ?? null) : routeKey === "outlook_send" ? view.outlookSmtp : view.smtp;
  // The logo the user picked in this dialog. No logo is picked by default.
  const [pickedPreset, setPickedPreset] = useState<SmtpPresetId | null>(null);
  const smtpPrefill = usesSmtpForm(routeKey) ? savedSmtp : null;
  const [smtp, setSmtp] = useState<SmtpFormValues>(() => {
    // A preset the user picked starts the form on its host, port and TLS. Username and password still come from the saved record.
    const presetValues = smtpPreset ? presetToFormValues(smtpPreset) : null;
    const port = String(presetValues?.port ?? smtpPrefill?.port ?? (routeKey === "outlook_send" ? OUTLOOK_PORT : 587));
    return {
      host: presetValues?.host ?? smtpPrefill?.host ?? (routeKey === "outlook_send" ? OUTLOOK_HOST : ""),
      port,
      secure: presetValues ? presetValues.secure : smtpPrefill?.secure === true || portForcesTls(port),
      username: smtpPrefill?.username ?? "",
      passwordMode: smtpPrefill?.hasPassword ? "stored" : "replace",
      password: "",
    };
  });
  // Each route owns its From name, From email and Reply-To. A new or disconnected route starts blank.
  const [fromName, setFromName] = useState(route?.outboundIdentityName ?? "");
  const [fromEmail, setFromEmail] = useState(route?.outboundIdentityEmail ?? "");
  const [replyTo, setReplyTo] = useState(route?.replyToEmail ?? "");
  // Reply-To stays hidden until asked for, unless a value is already saved.
  const [replyOpen, setReplyOpen] = useState(() => Boolean(route?.replyToEmail));

  // Delivery confirmation. `deliveryInbox` is the draft in the field; the saved inbox comes from the route.
  // With no inbox saved yet, the From email is the default when it is a custom-domain address, so the user can send the code at once.
  const [deliveryInbox, setDeliveryInbox] = useState(
    () => route?.deliveryInboxEmail || (deliveryInboxRule(fromEmail).ok ? fromEmail.trim().toLowerCase() : ""),
  );
  const [inboxEditing, setInboxEditing] = useState(false);
  // Back from the delivery card to the sender form, to edit the From email. Set only from that Back action.
  const [senderEditing, setSenderEditing] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [sendingCode, setSendingCode] = useState(false);
  // A verify run (also the auto-verify when the dialog opens): the dialog shows its loader until it ends.
  const [verifying, setVerifying] = useState(false);
  // After a verify, the loader stays until the refreshed server view arrives, so the old form never flashes back.
  const [settling, setSettling] = useState(false);
  // A delivery code being confirmed: the modal loader covers the card until the result has settled.
  const [confirming, setConfirming] = useState(false);
  const latestViewRef = useRef(view);
  const settledViewRef = useRef(view);
  // Remove key: the confirm shows its button loader while it runs, and a removed key is not offered again.
  const [removingKey, setRemovingKey] = useState(false);
  const [keyRemoved, setKeyRemoved] = useState(false);
  const keyStored = resendStored && !keyRemoved;
  // Set once this dialog's verification succeeds: the body then shows only the activate choice.
  const [verifiedNow, setVerifiedNow] = useState(false);
  const [lastCodeSentAt, setLastCodeSentAt] = useState<number | null>(null);
  const now = useNow(1000);

  /** `fromVerify`: a failed check. The connection check card repeats it, so the banner is hidden while that card shows. */
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string; fromVerify?: boolean } | null>(null);

  // Resend send: one Save and verify button, a New key setup confirm, and one auto-verify per open.
  const [resendPhase, setResendPhase] = useState<ResendPhase>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const autoVerifyRanRef = useRef(false);
  const isResend = routeKey === "resend_send";
  /** Save and verify run as one action for Resend and SMTP. Activate stays a separate button. */
  const chainedSave = isResend || usesSmtpForm(routeKey);

  const usesForm = routeKey === "resend_send" || isSmtpRouteKey(routeKey) || routeKey === "outlook_send";
  const isGmail = routeKey === "gmail_send";
  const cooldown = cooldownRemaining(lastCodeSentAt, now);

  const waiting = deliveryStageWaiting(route);
  const savedInbox = route?.deliveryInboxEmail ?? "";
  const mode = deliveryBlockMode({ waiting, savedInbox, inboxEditing });
  const showDelivery = deliveryBlockVisible(route);
  const fromSenderInbox = !savedInbox && deliveryInboxRule(fromEmail).ok;
  // Label of the loader shown over the dialog body while a save-and-verify or a verify runs.
  const busyLabelKey =
    resendPhase !== null ? resendPrimaryLabelKey(resendPhase) : verifying || settling || confirming ? "emailOrg.route.verifying" : null;

  function validate(): string | null {
    if (routeKey === "resend_send" && apiKeyMode === "replace" && !apiKey.trim()) {
      return t("emailOrg.common.secretNotBlank");
    }
    if (usesSmtpForm(routeKey)) {
      const portNumber = Number(smtp.port);
      if (!smtp.host.trim()) return t("emailOrg.common.required");
      if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) return t("emailOrg.common.error");
      if (!smtp.username.trim()) return t("emailOrg.common.required");
      if (smtp.passwordMode === "replace" && !smtp.password) return t("emailOrg.common.secretNotBlank");
    }
    if (fromEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail.trim())) return t("emailOrg.common.invalidEmail");
    return null;
  }

  /** Saves the sender identity and the route draft. Returns true only when both saved. */
  async function saveDraft(): Promise<boolean> {
    const problem = validate();
    if (problem) {
      setNotice({ tone: "error", text: problem });
      return false;
    }
    // The route's own identity is saved with the route draft below. Blank values clear it on this route only.
    const common = {
      fromName: fromName.trim(),
      fromEmail: fromEmail.trim().toLowerCase(),
      replyTo: replyTo.trim().toLowerCase(),
      // While a code is waiting, the inbox only changes through Send code, never through Save draft.
      deliveryInboxEmail: waiting ? undefined : deliveryInbox.trim().toLowerCase() || undefined,
    };
    const draft: Calls.RouteDraft =
      routeKey === "resend_send"
        ? { ...common, resendApiKeys: Calls.secretAction(apiKeyMode, [apiKey.trim()]) }
        : usesSmtpForm(routeKey)
          ? {
              ...common,
              smtp: {
                host: smtp.host.trim(),
                port: Number(smtp.port),
                secure: smtp.secure,
                username: smtp.username.trim(),
                password: Calls.secretAction(smtp.passwordMode, smtp.password),
              },
            }
          : common;
    const result = await run(() => Calls.saveRouteDraft(routeKey, draft), { silent: true, quiet: true });
    if (result.ok) setSavedOnce(true);
    // Success needs no banner: the status badge and the check show the result. Only failures are announced here.
    setNotice(result.ok ? null : { tone: "error", text: result.message ?? t("emailOrg.route.failed") });
    if (result.ok) {
      setKeyRemoved(false);
      setApiKey("");
      setSmtp((current) => ({
        ...current,
        password: "",
        passwordMode: current.passwordMode === "replace" ? "stored" : current.passwordMode,
      }));
      setApiKeyMode((mode) => (mode === "replace" ? "stored" : mode));
    }
    return result.ok;
  }

  /** Runs verification. Resend failures show the Resend copy; the route itself returns to needs_verification. */
  const verify = useCallback(async () => {
    // The verify call also carries the failure code, which the shared run() result type does not show.
    setVerifying(true);
    const result: ConnectionCallResult = await run(() => Calls.verifyRoute(routeKey), { silent: true, quiet: true });
    setVerifying(false);
    setSavedOnce(true);
    settledViewRef.current = latestViewRef.current;
    setSettling(true);
    if (result.ok && result.status !== "waiting") setVerifiedNow(true);
    const failureCopy = result.ok
      ? null
      : routeKey === "resend_send"
        ? resendFailureCopyKey(result.code)
        : usesSmtpForm(routeKey)
          ? smtpFailureCopyKey(result.code)
          : null;
    setNotice(
      result.ok
        ? null
        : { tone: "error", text: failureCopy ? t(failureCopy) : (result.message ?? t("emailOrg.route.failed")), fromVerify: true },
    );
    return result;
  }, [run, routeKey, t]);

  /** Resend and SMTP: save the route and sender, then verify, in one action. */
  async function saveAndVerify() {
    await saveThenVerify({
      save: saveDraft,
      verify: async () => {
        await verify();
      },
      onPhase: setResendPhase,
    });
  }

  /** New key setup: removes the stored Resend key and resets the route to not configured. */
  async function removeResendKey() {
    setRemovingKey(true);
    const result = await run(() => Calls.saveRouteDraft("resend_send", { resendApiKeys: { action: "remove" } }), { silent: true, quiet: true });
    setRemovingKey(false);
    if (result.ok) {
      setKeyRemoved(true);
      setApiKey("");
      setApiKeyMode("replace");
      setNotice({ tone: "success", text: t("emailOrg.resend.reset.done") });
    } else {
      setNotice({ tone: "error", text: result.message ?? t("emailOrg.route.failed") });
    }
  }

  // Keep the latest server view for the settle check below.
  useEffect(() => {
    latestViewRef.current = view;
  }, [view]);

  // Clears the settling loader when the view changes after the verify, or after a fallback delay.
  useEffect(() => {
    if (!settling) return;
    if (view !== settledViewRef.current) {
      setSettling(false);
      return;
    }
    const timer = window.setTimeout(() => setSettling(false), 8000);
    return () => window.clearTimeout(timer);
  }, [settling, view]);

  // Auto-verify once when the dialog opens on a stored key that has not been verified yet.
  useEffect(() => {
    if (!open) {
      autoVerifyRanRef.current = false;
      return;
    }
    const due = shouldAutoVerifyResend({
      open,
      routeKey,
      readOnly,
      health: route?.health,
      hasStoredKey: keyStored,
      alreadyRan: autoVerifyRanRef.current,
    });
    if (!due) return;
    autoVerifyRanRef.current = true;
    void verify();
  }, [open, routeKey, readOnly, route?.health, keyStored, verify]);

  function requestInboxChange() {
    setCode("");
    setCodeError(null);
    setInboxError(null);
    setDeliveryInbox(savedInbox);
    setInboxEditing(true);
  }

  function keepCurrentInbox() {
    setInboxEditing(false);
    setDeliveryInbox(savedInbox);
    setInboxError(null);
  }

  /**
   * Sends a code. In enter and change modes the field is the target and is saved
   * only when it changed. In check mode the saved inbox is the target and nothing is saved.
   */
  async function sendCode() {
    const editingInbox = mode === "enterInbox" || mode === "change";
    // Enter mode with a valid From email sends to that address: the card shows no inbox field for it.
    const target = editingInbox
      ? (fromSenderInbox ? fromEmail.trim().toLowerCase() : deliveryInbox.trim().toLowerCase())
      : savedInbox;
    if (editingInbox) {
      const problem = newInboxProblem(target, savedInbox);
      if (problem) {
        setInboxError(t(problem));
        return;
      }
    }
    setInboxError(null);
    setCodeError(null);
    setCode("");
    const persist = editingInbox ? inboxToPersist(target, savedInbox) : undefined;
    // No full-screen loader: the send button shows its own spinner, and success is a toast.
    setSendingCode(true);
    const result = await run(() => Calls.resendDeliveryCode(routeKey, persist ?? ""), { silent: true, quiet: true });
    setSendingCode(false);
    if (result.ok) {
      setLastCodeSentAt(Date.now());
      setInboxEditing(false);
      toast.success(t("emailOrg.delivery.sent", { inbox: target || savedInbox }));
    } else {
      setCodeError(result.message ?? t("emailOrg.common.error"));
    }
  }

  async function confirmCode(value: string) {
    const typed = value.trim();
    if (!DELIVERY_CODE_PATTERN.test(typed)) {
      setCodeError(t("emailOrg.delivery.codeInvalid"));
      return;
    }
    setCodeError(null);
    setConfirming(true);
    const result = await run(() => Calls.confirmDeliveryCode(routeKey, typed), { silent: true, quiet: true });
    setConfirming(false);
    if (result.ok) {
      setCode("");
      setVerifiedNow(true);
      setNotice({ tone: "success", text: t("emailOrg.route.verified") });
      // The verified view arrives with the refresh; the loader stays until then.
      settledViewRef.current = latestViewRef.current;
      setSettling(true);
    } else {
      // A wrong code keeps its digits, so the user can correct one of them. Resend clears them.
      setCodeError(result.message ?? t("emailOrg.delivery.codeInvalid"));
    }
  }

  const activateReason = readOnly ? null : activateBlockReasonKey(route);
  const showPanel = showDiagnostics(route ?? { health: "not_configured", diagnosticStages: [] }) || Boolean(route?.failureCode);
  // While the code is awaited, the modal shows only the delivery confirmation card.
  const deliveryOnly = waiting && showDelivery && route !== null && !senderEditing;
  const verifiedOnly = verifiedNow && !readOnly && !waiting;

  // The stage message is already shown in the connection check, so it is not repeated here.
  const feedback: DeliveryFeedback | null = codeError ? { tone: "error", text: codeError } : null;

  // A provider preset names the dialog: the one opened from a preset row, or the saved SMTP host when it matches one.
  const providerPreset: SmtpPreset | null =
    smtpPreset ?? (isSmtpRouteKey(routeKey) ? (presetForHost(savedSmtp?.host ?? "") ?? null) : null);
  // The header names the provider the dialog is set up for: the fixed one, else the logo picked here.
  const headerPreset: SmtpPreset | null =
    providerPreset ?? (isSmtpRouteKey(routeKey) && pickedPreset ? (getSmtpPreset(pickedPreset) ?? null) : null);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="max-md:inset-0 max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:overflow-y-auto max-md:rounded-none sm:flex sm:max-h-[calc(100dvh-2rem)] sm:flex-col sm:overflow-hidden sm:max-w-lg"
          closeButtonClassName={EMAIL_DIALOG_CLOSE_BUTTON}
        >
          <DialogHeader>
            <div className="flex min-w-0 items-center gap-3">
              <EmailProviderTile
                provider={headerPreset?.provider ?? providerForSendRoute(routeKey)}
                host={headerPreset ? null : (savedSmtp?.host ?? null)}
                decorative
              />
              <DialogTitle className="flex min-w-0 flex-wrap items-center gap-2.5 text-lg">
                {/* A provider preset is named after its provider, not the generic route title. */}
                {headerPreset ? t(SMTP_PRESET_COPY_KEYS[headerPreset.id].label) : t(routeTitleKeyFor(routeKey))}
                <HealthBadge label={health} />
              </DialogTitle>
            </div>
            {/* The route description stays for screen readers; it is not shown. */}
            <DialogDescription className="sr-only">{t(routeDescriptionKeyFor(routeKey))}</DialogDescription>
          </DialogHeader>

          {/* On desktop only this middle part scrolls, so the title and the footer stay on screen. Its padding keeps the focus ring inside the scroll box. */}
          {verifiedOnly ? (
            <div className="grid gap-3">
              <InlineNotice tone="success">{t("emailOrg.route.verified")}</InlineNotice>
              <p className="text-sm text-muted-foreground">{t("emailOrg.route.verifiedActivateHint")}</p>
            </div>
          ) : (
          <div className="relative grid gap-4 sm:-mx-1.5 sm:-my-1.5 sm:min-h-0 sm:flex-1 sm:overflow-y-auto sm:px-1.5 sm:py-1.5">
            {!deliveryOnly && routeKey === "resend_send" ? (
              <ResendSendSetup
                readOnly={readOnly}
                apiKeyMode={apiKeyMode}
                onApiKeyModeChange={setApiKeyMode}
                apiKey={apiKey}
                onApiKeyChange={setApiKey}
                onRemove={() => setResetOpen(true)}
                keepAvailable={keyStored}
              />
            ) : null}

            {!deliveryOnly && usesForm && routeKey !== "resend_send" ? (
              <SmtpSetup
                readOnly={readOnly}
                values={smtp}
                onChange={(patch) => setSmtp((current) => ({ ...current, ...patch }))}
                showPresets={isSmtpRouteKey(routeKey) && !providerPreset}
                selectedPresetId={pickedPreset}
                onPresetPick={setPickedPreset}
                keepAvailable={Boolean(savedSmtp?.hasPassword)}
              />
            ) : null}

            {!deliveryOnly && isGmail ? (
              <GmailSendSetup
                readOnly={readOnly}
                connected={route !== null && route.health !== "not_configured"}
                accountEmail={route?.outboundIdentityEmail ?? ""}
              />
            ) : null}

            {!deliveryOnly && routeKey === "managed_send" ? <p className="text-sm text-muted-foreground">{t("emailOrg.route.managedHelp")}</p> : null}

            {deliveryOnly || isGmail ? null : (
              <div className="grid gap-3 md:grid-cols-2">
                <Field className="gap-1.5">
                  <FieldLabel htmlFor={`${baseId}-from-name`} className={FIELD_LABEL}>{t("emailOrg.route.fromName")}</FieldLabel>
                  <Input id={`${baseId}-from-name`} value={fromName} disabled={readOnly} onChange={(e) => setFromName(e.target.value)} className={FIELD_INPUT} />
                </Field>
                <Field className="gap-1.5">
                  <FieldLabel htmlFor={`${baseId}-from-email`} className={FIELD_LABEL}>{t("emailOrg.route.fromEmail")}</FieldLabel>
                  <Input
                    id={`${baseId}-from-email`}
                    type="email"
                    inputMode="email"
                    value={fromEmail}
                    disabled={readOnly}
                    onChange={(e) => setFromEmail(e.target.value)}
                    className={FIELD_INPUT}
                  />
                </Field>
                {replyOpen || replyTo ? (
                  <Field className="gap-1.5 md:col-span-2">
                    <FieldLabel htmlFor={`${baseId}-reply-to`} className={FIELD_LABEL}>{t("emailOrg.route.replyTo")}</FieldLabel>
                    <Input
                      id={`${baseId}-reply-to`}
                      type="email"
                      inputMode="email"
                      value={replyTo}
                      disabled={readOnly}
                      onChange={(e) => setReplyTo(e.target.value)}
                      className={FIELD_INPUT}
                    />
                  </Field>
                ) : readOnly ? null : (
                  <Button
                    type="button"
                    variant="ghost"
                    className={cn(TOUCH_BUTTON, "justify-start px-0 text-muted-foreground md:col-span-2")}
                    onClick={() => setReplyOpen(true)}
                  >
                    {t("emailOrg.route.addReplyTo")}
                  </Button>
                )}
              </div>
            )}

            {!deliveryOnly && notice && !(notice.fromVerify && showPanel && !waiting) ? (
              <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice>
            ) : null}

            {/* While the code is awaited, the delivery card carries the status, so the connection check is hidden. */}
            {showPanel && !waiting ? (
              <DiagnosticPanel
                stages={route?.diagnosticStages ?? []}
                failureCode={route?.failureCode ?? ""}
                health={route?.health ?? "not_configured"}
                onRepair={readOnly ? undefined : verify}
                condensed
              />
            ) : null}

            {showDelivery && route ? (
              <DeliveryConfirmation
                readOnly={readOnly}
                mode={mode}
                inboxFromSender={fromSenderInbox}
                onBack={deliveryOnly ? () => setSenderEditing(true) : undefined}
                autoSubmit={deliveryCodeAutoSubmits(routeKey)}
                changeAllowed={wrongInboxChangeAllowed(routeKey)}
                savedInbox={savedInbox}
                inbox={fromSenderInbox ? fromEmail : deliveryInbox}
                inboxError={inboxError}
                onInboxChange={(value) => {
                  setInboxError(null);
                  setDeliveryInbox(value);
                }}
                onRequestInboxChange={requestInboxChange}
                onKeepCurrentInbox={keepCurrentInbox}
                code={code}
                onCodeChange={setCode}
                onConfirmCode={confirmCode}
                onSendCode={sendCode}
                sending={sendingCode}
                cooldown={cooldown}
                feedback={feedback}
              />
            ) : null}

            {busyLabelKey ? (
              <div
                role="status"
                aria-live="polite"
                className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-2xl bg-card/85 text-sm font-medium text-muted-foreground"
              >
                <Loader2 aria-hidden className="size-5 animate-spin" />
                {t(busyLabelKey)}
              </div>
            ) : null}
          </div>
          )}

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:items-center">
            <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={() => onOpenChange(false)}>
              {verifiedOnly ? t("emailOrg.route.notNow") : t("emailOrg.common.cancel")}
            </Button>
            {verifiedOnly ? (
              <Button type="button" className={TOUCH_BUTTON} onClick={onActivate}>
                {t("emailOrg.route.activate")}
              </Button>
            ) : readOnly || deliveryOnly ? null : (
              <>
                {chainedSave ? (
                  <Button
                    type="button"
                    className={TOUCH_BUTTON}
                    disabled={resendPhase !== null}
                    onClick={() => void saveAndVerify()}
                  >
                    {t(resendPrimaryLabelKey(resendPhase))}
                  </Button>
                ) : (
                  <>
                    {isGmail ? null : (
                      <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={() => void saveDraft()}>
                        {t("emailOrg.route.saveDraft")}
                      </Button>
                    )}
                    {isGmail ? null : (
                      <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={!route} onClick={() => void verify()}>
                        {t("emailOrg.route.verify")}
                      </Button>
                    )}
                  </>
                )}
                {/* Activate appears once the route is verified; before that the footer shows only the save and verify actions. */}
                {activateReason === null ? (
                  <Button type="button" className={TOUCH_BUTTON} onClick={onActivate}>
                    {t("emailOrg.route.activate")}
                  </Button>
                ) : null}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {isResend ? (
        <ConfirmDialog
          open={resetOpen}
          onOpenChange={setResetOpen}
          title={t("emailOrg.resend.reset.title", { route: t(ROUTE_TITLE_KEYS.resend_send) })}
          description={t("emailOrg.resend.reset.description", { route: t(ROUTE_TITLE_KEYS.resend_send) })}
          confirmLabel={t("emailOrg.resend.reset.confirm")}
          cancelLabel={t("emailOrg.common.cancel")}
          confirmVariant="destructive"
          pending={removingKey}
          onConfirm={removeResendKey}
        />
      ) : null}
      {loader}
    </>
  );
}
