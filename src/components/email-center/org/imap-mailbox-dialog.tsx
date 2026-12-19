"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { verifyConnectionAction } from "@/actions/email-center/connections";
import { saveImapMailboxAction } from "@/actions/email-center/org";
import { EMAIL_DIALOG_CLOSE_BUTTON, EmailProviderTile } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  IMAP_PORT,
  IMAP_PRESETS,
  getImapPreset,
  imapPresetIdForHost,
  suggestedImapHostForSmtpHost,
  type ImapPresetId,
} from "@/lib/email-center/imap-presets";
import { cn } from "@/lib/utils";

import {
  FIELD_INPUT,
  FIELD_LABEL,
  InlineNotice,
  SecretField,
  TOUCH_BUTTON,
  useEmailAction,
  useTr,
  type SecretMode,
} from "./org-primitives";
import {
  IMAP_PRESET_COPY_KEYS,
  imapVerifyView,
  initialImapSetupMode,
  isAtImapMailboxLimit,
  isImapLimitServerMessage,
  validateImapDraft,
  type ImapSetupMode,
  type ImapVerifyView,
} from "./imap-setup-model";
import { MAX_IMAP_MAILBOXES_UI, reusableSmtpLogins, smtpLogins, type OrgEmailView, type OrgMailboxView, type SmtpLogin } from "./view-model";

export type ImapMailboxSetupProps = {
  /** The saved mailbox being edited, or null to add a new one. */
  mailbox: OrgMailboxView | null;
  view: OrgEmailView;
  /** Closes the setup. Used by Cancel, and by Done after a verified run. */
  onClose: () => void;
  /**
   * Preset row the new-mailbox setup was opened from. Hostinger, GoDaddy and Outlook fill host, port and TLS.
   * Custom, or no value, keeps the default (host suggested from the SMTP login). Ignored when editing.
   */
  initialPresetId?: ImapPresetId;
  /** Tells the dialog header which provider the user picked or reused. */
  onProviderChange?: (id: ImapPresetId) => void;
};

/**
 * The provider a mailbox setup is for: the saved mailbox's host, the row it opened from, or the saved SMTP host.
 * Custom when no provider applies.
 */
function imapBrandFor(
  mailbox: OrgMailboxView | null,
  initialPresetId: ImapPresetId | undefined,
  smtpHost: string,
): ImapPresetId {
  if (mailbox) return imapPresetIdForHost(mailbox.host);
  if (initialPresetId) return initialPresetId;
  return imapPresetIdForHost(smtpHost);
}

/** The check email is read every 5 seconds, for up to a minute. */
const CHECK_POLL_INTERVAL_MS = 5000;
const CHECK_POLL_LIMIT = 12;

const OPTION_CARD =
  "flex min-h-11 w-full min-w-0 flex-col items-start rounded-xl border border-border bg-card px-3 py-3 text-start transition-colors hover:bg-[var(--color-field)]";

/**
 * Custom IMAP mailbox setup. Save and verify saves the mailbox first, then runs
 * the verify while this panel stays open, so the result (and the IMAP-only
 * challenge, when it applies) is shown in place. Reuse sends no password from
 * the client: the server reads the stored SMTP login.
 */
export function ImapMailboxSetup({ mailbox, view, onClose, initialPresetId, onProviderChange }: ImapMailboxSetupProps) {
  const t = useTr();
  const baseId = useId();
  const router = useRouter();
  // The save and verify run inside this modal: its loader covers the body, not the whole page.
  const { run } = useEmailAction();
  const [saving, setSaving] = useState(false);

  const isNew = mailbox === null;
  // Every saved SMTP send login is a candidate: the fixed SMTP route and each SMTP send mailbox.
  const smtpHost = smtpLogins(view)[0]?.host ?? "";
  const brand = imapBrandFor(mailbox, initialPresetId, smtpHost);
  // Every ready send login that belongs to this provider (Custom accepts any) and no mailbox receives through yet.
  const reuseOptions = reusableSmtpLogins(view, mailbox?.instanceId ?? null, (host) => brand === "custom" || imapPresetIdForHost(host) === brand);
  const [reuseKey, setReuseKey] = useState<string | null>(null);
  const reuseLogin = reuseOptions.find((option) => option.key === reuseKey) ?? reuseOptions[0] ?? null;
  const reuseAvailable = reuseOptions.length > 0;
  const [savedId, setSavedId] = useState<string | null>(mailbox?.instanceId ?? null);
  const atLimit = !savedId && isAtImapMailboxLimit({ isNew, mailboxCount: view.mailboxes.length, max: MAX_IMAP_MAILBOXES_UI });

  // A vendor preset row (not Custom) pre-fills host, port and TLS for a new mailbox only.
  const startPreset =
    !mailbox && initialPresetId && initialPresetId !== "custom" ? getImapPreset(initialPresetId) : undefined;
  const [mode, setMode] = useState<ImapSetupMode>(() => initialImapSetupMode({ isNew, smtpLoginAvailable: reuseAvailable }));
  const [, setPresetId] = useState<ImapPresetId>(() =>
    mailbox ? imapPresetIdForHost(mailbox.host) : startPreset ? startPreset.id : imapPresetIdForHost(smtpHost),
  );
  // A Custom setup starts blank: the SMTP login's vendor host is only suggested for vendor setups.
  const defaultHost = mailbox?.host ?? startPreset?.host ?? (brand === "custom" ? "" : (suggestedImapHostForSmtpHost(smtpHost) ?? ""));
  // The provider the user picked in the picker. Starts empty, so no logo is highlighted until a choice is made.
  const [chosenProvider, setChosenProvider] = useState<ImapPresetId | null>(null);
  const [host, setHost] = useState<string>(() => defaultHost);
  const [port, setPort] = useState<string>(() => String(mailbox?.port ?? startPreset?.port ?? IMAP_PORT));
  const [secure, setSecure] = useState<boolean>(mailbox?.secure ?? startPreset?.secure ?? true);
  const [username, setUsername] = useState<string>(mailbox?.username ?? "");
  const [passwordMode, setPasswordMode] = useState<SecretMode>(mailbox?.hasPassword ? "stored" : "replace");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  // After a finished verify the loader stays until the refreshed server view arrives.
  const [settling, setSettling] = useState(false);
  const latestViewRef = useRef(view);
  const settledViewRef = useRef(view);
  const [result, setResult] = useState<ImapVerifyView | null>(null);

  function applyPreset(id: ImapPresetId) {
    const preset = getImapPreset(id);
    if (!preset) return;
    setPresetId(id);
    setChosenProvider(id);
    onProviderChange?.(id);
    setPort(String(preset.port));
    setSecure(preset.secure);
    if (preset.host) {
      setHost(preset.host);
    } else {
      setHost((current) => (IMAP_PRESETS.some((item) => item.host === current) ? "" : current));
    }
    setError(null);
  }

  function chooseReuse(option: SmtpLogin) {
    setReuseKey(option.key);
    const reusePreset = imapPresetIdForHost(option.host);
    setMode("reuse");
    setPresetId(reusePreset);
    onProviderChange?.(reusePreset);
    setHost(suggestedImapHostForSmtpHost(option.host) ?? getImapPreset(reusePreset)?.host ?? "");
    setPort(String(IMAP_PORT));
    setSecure(true);
    setError(null);
  }

  function chooseManual() {
    setMode("manual");
    setHost(defaultHost);
    setUsername("");
    setPasswordMode("replace");
    setPassword("");
    setError(null);
  }

  /** One verify run. A silent run (the check poll) keeps the current view until its result arrives. */
  async function verifyMailbox(instanceId: string, silent = false) {
    if (!silent) {
      setVerifying(true);
      setResult(null);
    } else {
      pollInFlight.current = true;
    }
    let view: ImapVerifyView;
    try {
      view = imapVerifyView(await verifyConnectionAction({ connectionKey: `imap_mailbox:${instanceId}` }));
    } catch {
      view = { kind: "failed", message: t("emailOrg.common.error") };
    }
    pollInFlight.current = false;
    setResult(view);
    if (!silent) {
      setVerifying(false);
      // A finished verify refreshes the page; a waiting check does not, so its state shows at once.
      if (view.kind !== "challenge") {
        settledViewRef.current = latestViewRef.current;
        setSettling(true);
      }
    }
    if (view.kind !== "challenge") router.refresh();
  }

  useEffect(() => {
    latestViewRef.current = view;
  }, [view]);

  // Clears the settling loader when the view changes, or after a fallback delay.
  useEffect(() => {
    if (!settling) return;
    if (view !== settledViewRef.current) {
      setSettling(false);
      return;
    }
    const timer = window.setTimeout(() => setSettling(false), 8000);
    return () => window.clearTimeout(timer);
  }, [settling, view]);

  // While the check email is awaited, the mailbox is read again every few seconds, until it arrives or the poll limit is reached.
  const [pollCount, setPollCount] = useState(0);
  const pollInFlight = useRef(false);
  const awaitingCheck = result?.kind === "challenge";
  const pollLimitReached = pollCount >= CHECK_POLL_LIMIT;
  useEffect(() => {
    if (!awaitingCheck || pollLimitReached || !savedId || verifying || pollInFlight.current) return;
    const timer = window.setTimeout(() => {
      setPollCount((count) => count + 1);
      void verifyMailbox(savedId, true);
    }, CHECK_POLL_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  });

  async function saveAndVerify() {
    setError(null);
    setResult(null);
    const problem = validateImapDraft({ mode, host, port, username, passwordMode, password });
    if (problem) {
      setError(t(problem));
      return;
    }
    let instanceId: string | undefined;
    setSaving(true);
    const saved = await run(
      async () => {
        // Reuse sends no login from the client: the server reads the stored SMTP username and password.
        const reuse = mode === "reuse";
        const outcome = await saveImapMailboxAction({
          instanceId: savedId ?? undefined,
          host: host.trim(),
          port: Number(port),
          secure,
          username: reuse ? "" : username,
          passwordMode: passwordMode === "stored" ? "keep" : "replace",
          password: reuse ? "" : password,
          reuseSmtpLogin: reuse,
          reuseSmtpKey: reuse ? reuseLogin?.key : undefined,
        });
        instanceId = outcome.ok ? outcome.instanceId : undefined;
        return outcome;
      },
      { silent: true, quiet: true },
    );
    setSaving(false);
    if (!saved.ok) {
      setError(
        isImapLimitServerMessage(saved.message)
          ? t("emailOrg.receiving.imap.limit", { max: MAX_IMAP_MAILBOXES_UI })
          : (saved.message ?? t("emailOrg.common.error")),
      );
      return;
    }
    if (!instanceId) {
      setError(t("emailOrg.common.error"));
      return;
    }
    setSavedId(instanceId);
    setPassword("");
    setPasswordMode((current) => (current === "replace" ? "stored" : current));
    setPollCount(0);
    await verifyMailbox(instanceId);
  }

  const showChoose = mode === "choose";
  const sending = saving || verifying;
  const busyLabel = saving ? "emailOrg.common.saving" : verifying || settling ? "emailOrg.route.verifying" : null;

  return (
    <>
      <div className="relative min-w-0 space-y-4">
        {busyLabel ? (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-2xl bg-card text-sm font-medium text-muted-foreground"
          >
            <Loader2 aria-hidden className="size-5 animate-spin" />
            {t(busyLabel)}
          </div>
        ) : null}
        {atLimit ? <InlineNotice tone="info">{t("emailOrg.receiving.imap.limit", { max: MAX_IMAP_MAILBOXES_UI })}</InlineNotice> : null}

        {awaitingCheck ? null : showChoose ? (
          <div className="min-w-0 space-y-3">
            {/* One suggestion per ready send login for this provider. Only Custom names each login's provider. */}
            {reuseOptions.map((option) => {
              const vendor = imapPresetIdForHost(option.host);
              const showProvider = brand === "custom" && vendor !== "custom";
              return (
                <button
                  key={option.key}
                  type="button"
                  className={cn(OPTION_CARD, showProvider && "flex-row items-center gap-3")}
                  onClick={() => chooseReuse(option)}
                >
                  {showProvider ? <EmailProviderTile provider={vendor} decorative /> : null}
                  <span className="flex min-w-0 flex-1 flex-col items-start">
                    <span className="text-sm font-semibold">
                      {showProvider ? t(IMAP_PRESET_COPY_KEYS[vendor].label) : t("emailOrg.imap.choose.reuse")}
                    </span>
                    <span className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                      {t("emailOrg.imap.choose.reuseHelp", { username: option.username })}
                    </span>
                  </span>
                </button>
              );
            })}
            <Button type="button" variant="outline" className={cn(TOUCH_BUTTON, "w-full")} onClick={chooseManual}>
              {t("emailOrg.imap.choose.manual")}
            </Button>
          </div>
        ) : (
          <div className="min-w-0 space-y-3">
            {mode === "reuse" ? (
              <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl bg-[var(--color-field)] px-3 py-2">
                <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
                  {t("emailOrg.imap.choose.reuseHelp", { username: reuseLogin?.username ?? "" })}
                </p>
                <Button type="button" variant="ghost" className={cn(TOUCH_BUTTON, "h-auto shrink-0 px-2")} onClick={chooseManual}>
                  {t("emailOrg.imap.reuseBack")}
                </Button>
              </div>
            ) : null}

            {/* A vendor setup has its provider already, so the picker is only shown for Custom. */}
            {brand === "custom" ? (
              <div role="group" aria-label={t("emailOrg.imap.provider")} className="grid min-w-0 grid-cols-4 gap-2">
                {IMAP_PRESETS.filter((preset) => preset.id !== "custom").map((preset) => {
                  const selected = chosenProvider === preset.id;
                  const name = t(IMAP_PRESET_COPY_KEYS[preset.id].label);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-label={name}
                      aria-pressed={selected}
                      title={name}
                      onClick={() => applyPreset(preset.id)}
                      className={cn(
                        "flex min-h-16 min-w-0 items-center justify-center rounded-xl border px-3 transition-colors",
                        selected
                          ? "border-[var(--color-forest)] bg-[var(--color-field)] ring-1 ring-[var(--color-forest)]"
                          : "border-border bg-card hover:bg-[var(--color-field)]",
                      )}
                    >
                      <EmailProviderTile provider={preset.id} decorative />
                    </button>
                  );
                })}
              </div>
            ) : null}

            <Field className="min-w-0 gap-1.5">
              <FieldLabel htmlFor={`${baseId}-imap-host`} className={FIELD_LABEL}>{t("emailOrg.receiving.imap.host")}</FieldLabel>
              <Input
                id={`${baseId}-imap-host`}
                value={host}
                onChange={(e) => setHost(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                className={FIELD_INPUT}
              />
            </Field>
            <div className="flex min-w-0 flex-wrap items-end gap-x-5 gap-y-3">
              <Field className="w-32 min-w-0 gap-1.5">
                <FieldLabel htmlFor={`${baseId}-imap-port`} className={FIELD_LABEL}>{t("emailOrg.receiving.imap.port")}</FieldLabel>
                <Input
                  id={`${baseId}-imap-port`}
                  inputMode="numeric"
                  value={port}
                  onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))}
                  className={FIELD_INPUT}
                />
              </Field>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={secure}
                  onChange={(e) => setSecure(e.target.checked)}
                  className="size-4 accent-[var(--color-forest)]"
                />
                {t("emailOrg.receiving.imap.secure")}
              </label>
            </div>

            {mode === "manual" ? (
              <>
                <Field className="min-w-0 gap-1.5">
                  <FieldLabel htmlFor={`${baseId}-imap-username`} className={FIELD_LABEL}>{t("emailOrg.receiving.imap.username")}</FieldLabel>
                  <Input
                    id={`${baseId}-imap-username`}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    className={FIELD_INPUT}
                  />
                </Field>
                <div className="min-w-0">
                  <SecretField
                    id="email-imap-password"
                    label={t("emailOrg.receiving.imap.password")}
                    mode={passwordMode}
                    onModeChange={setPasswordMode}
                    value={password}
                    onValueChange={setPassword}
                    placeholder={t("emailOrg.receiving.imap.password")}
                    storedLabel={t("emailOrg.common.usingStoredPassword")}
                    keepAvailable={Boolean(mailbox?.hasPassword)}
                  />
                </div>
              </>
            ) : null}
          </div>
        )}

        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        {verifying ? <InlineNotice tone="info">{t("emailOrg.imap.verifying")}</InlineNotice> : null}

        {!verifying && result ? (
          result.kind === "verified" ? (
            <InlineNotice tone="success">{t("emailOrg.route.verified")}</InlineNotice>
          ) : result.kind === "challenge" ? (
            <ImapChallengeBlock
              instruction={result.instruction}
              timedOut={pollLimitReached}
              disabled={sending}
              onCheck={() => {
                setPollCount(0);
                if (savedId) void verifyMailbox(savedId);
              }}
            />
          ) : result.kind === "waiting" ? (
            <InlineNotice tone="info">{result.message}</InlineNotice>
          ) : (
            <InlineNotice tone="error">{result.message || t("emailOrg.route.failed")}</InlineNotice>
          )
        ) : null}

        <div className="flex min-w-0 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {result?.kind === "verified" ? (
            <Button type="button" className={TOUCH_BUTTON} onClick={onClose}>
              {t("emailOrg.imap.done")}
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={onClose}>
                {t("emailOrg.common.cancel")}
              </Button>
              {mailbox && savedId && !showChoose ? (
                <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={sending} onClick={() => verifyMailbox(savedId)}>
                  {t("emailOrg.route.verify")}
                </Button>
              ) : null}
              {showChoose ? null : (
                <Button type="button" className={TOUCH_BUTTON} disabled={sending || atLimit} onClick={saveAndVerify}>
                  {t("emailOrg.imap.saveAndVerify")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * The IMAP check. The platform sends one email to the mailbox and the dialog reads the mailbox
 * until it arrives. The retry button appears once polling has stopped without a result.
 */
function ImapChallengeBlock({
  instruction,
  timedOut,
  disabled,
  onCheck,
}: {
  instruction: string;
  timedOut: boolean;
  disabled: boolean;
  onCheck: () => void;
}) {
  const t = useTr();
  return (
    <div className="min-w-0 space-y-3 rounded-xl bg-[var(--color-field)] p-3">
      <p className="text-sm font-semibold">{t("emailOrg.imap.challenge.title")}</p>
      <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{instruction}</p>
      {timedOut ? (
        <>
          <p className="text-sm">{t("emailOrg.imap.challenge.waiting")}</p>
          <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={disabled} onClick={onCheck}>
            {t("emailOrg.imap.challenge.check")}
          </Button>
        </>
      ) : null}
    </div>
  );
}

/** Custom mailbox dialog. Wraps ImapMailboxSetup with the dialog header. */
export function ImapMailboxDialog({
  mailbox,
  view,
  onOpenChange,
  initialPresetId,
}: {
  mailbox: OrgMailboxView | null;
  view: OrgEmailView;
  onOpenChange: (open: boolean) => void;
  /** Preset row the new mailbox was opened from. See ImapMailboxSetupProps. */
  initialPresetId?: ImapPresetId;
}) {
  const t = useTr();
  const brand = imapBrandFor(mailbox, initialPresetId, smtpLogins(view)[0]?.host ?? "");
  // The header follows the provider the user picked in the form; until they pick one, the setup's own provider.
  const [picked, setPicked] = useState<ImapPresetId | null>(null);
  const headerBrand = picked ?? brand;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-md:inset-0 max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:overflow-y-auto max-md:rounded-none sm:max-w-lg"
        closeButtonClassName={EMAIL_DIALOG_CLOSE_BUTTON}
      >
        <DialogHeader>
          <div className="flex min-w-0 items-center gap-3">
            <EmailProviderTile provider={headerBrand === "custom" ? "smtp" : headerBrand} decorative />
            <DialogTitle className="min-w-0">
              {headerBrand === "custom"
                ? mailbox
                  ? t("emailOrg.receiving.imap.editTitle")
                  : t("emailOrg.receiving.imap.addTitle")
                : t(IMAP_PRESET_COPY_KEYS[headerBrand].label)}
            </DialogTitle>
          </div>
          {/* The mailbox limit is shown as a notice when it is reached; the description stays for screen readers. */}
          <DialogDescription className="sr-only">{t("emailOrg.receiving.imap.description", { max: MAX_IMAP_MAILBOXES_UI })}</DialogDescription>
        </DialogHeader>
        <ImapMailboxSetup
          mailbox={mailbox}
          view={view}
          onClose={() => onOpenChange(false)}
          initialPresetId={initialPresetId}
          onProviderChange={setPicked}
        />
      </DialogContent>
    </Dialog>
  );
}
