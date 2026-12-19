"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Check, Copy, ExternalLink, Eye, EyeOff, Loader2, Lock, MoreHorizontal, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { promotePlatformFallbackAction, recheckPlatformMainAccountAction, savePlatformFallbacksAction } from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { EmailStatusBadge } from "@/components/email-center/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MAX_PLATFORM_FALLBACKS } from "@/lib/email-center/contracts";
import { cn } from "@/lib/utils";
import { EMAIL_DIALOG_CLOSE_BUTTON } from "@/components/email-center/ui";
import {
  BACKUP_SLOTS,
  accountTone,
  checklistFor,
  draftFromStored,
  emptyDraft,
  fieldErrorsFor,
  slotState,
  slotsMoved,
  slotsWithAdded,
  slotsWithEdited,
  slotsWithout,
  timeUntil,
  utcClock,
  type AccountTone,
  type CheckState,
  type FallbackDraft,
} from "./fallback-model";
import type { ResendFallbackSlotInput } from "./secret-changes";
import { EMAIL_BUTTON, SecretField } from "./ui";
import type { FallbackSaveResult, PlatformRouteCard } from "./view-types";

/** The clock, once mounted. Server and first client render share null, so nothing mismatches on hydrate. */
function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

const DIALOG_CLASS =
  "max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none sm:max-w-[34rem] max-h-[100dvh] overflow-y-auto";

const TONE_CARD: Record<AccountTone, string> = {
  use: "border-[var(--color-success-ink)]/30 bg-[var(--color-success-soft)]",
  standby: "border-border bg-card",
  quota: "border-[var(--color-warning-ink)]/30 bg-[var(--color-warning-soft)]",
};

const TONE_NODE: Record<AccountTone | "empty", string> = {
  use: "border-transparent bg-[var(--color-success-ink)] text-white",
  standby: "border-border bg-card text-muted-foreground",
  quota: "border-[var(--color-warning-ink)] bg-[var(--color-warning-soft)] text-[var(--color-warning-ink)]",
  empty: "border-dashed border-border bg-muted/40 text-muted-foreground",
};

function StatusPill({ tone, until, ready, fault = false }: { tone: AccountTone; until: string | null; ready: boolean; fault?: boolean }) {
  const { t } = useI18n();
  const readyBadge = ready ? <EmailStatusBadge tone="ready" label={t("emailSuper.health.ready")} /> : null;
  if (tone === "quota" && until) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <EmailStatusBadge
          tone="warning"
          label={t(fault ? "emailSuper.fallback.fault" : "emailSuper.fallback.quota_reached", { time: utcClock(until) })}
        />
        {readyBadge}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      {tone === "use" ? (
        <EmailStatusBadge tone="active" label={t("emailSuper.fallback.in_use")} />
      ) : (
        <EmailStatusBadge tone="neutral" label={t("emailSuper.fallback.standby")} />
      )}
      {readyBadge}
    </span>
  );
}

/** One numbered stop on the sending-order rail. The line below it joins the next stop. */
function RailItem({
  number,
  nodeTone,
  last,
  children,
}: {
  number: number;
  nodeTone: AccountTone | "empty";
  last: boolean;
  children: ReactNode;
}) {
  return (
    <li className="relative min-w-0 pl-10 md:pl-12">
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-4 flex size-6 items-center justify-center rounded-full border-2 text-xs font-semibold md:top-5 md:size-7",
          TONE_NODE[nodeTone],
        )}
      >
        {number}
      </span>
      {!last ? <span aria-hidden className="absolute bottom-[-1rem] left-3 top-11 w-0.5 bg-border md:left-[13px] md:top-14" /> : null}
      {children}
    </li>
  );
}

type CheckRowProps = { state: CheckState; title: string; detail?: string };

function CheckRow({ state, title, detail }: CheckRowProps) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center">
        {state === "ok" ? (
          <span className="flex size-6 items-center justify-center rounded-full bg-[var(--color-success-ink)] text-white">
            <Check aria-hidden className="size-3.5" strokeWidth={3} />
          </span>
        ) : state === "bad" ? (
          <span className="flex size-6 items-center justify-center rounded-full bg-destructive text-white">
            <X aria-hidden className="size-3.5" strokeWidth={3} />
          </span>
        ) : state === "run" ? (
          <Loader2 aria-hidden className="size-5 animate-spin text-[var(--color-success-ink)]" />
        ) : (
          <span className="size-5 rounded-full border-2 border-border" />
        )}
      </span>
      <div className="min-w-0">
        <p className={cn("text-sm font-semibold", state === "wait" && "text-muted-foreground")}>{title}</p>
        {detail ? <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{detail}</p> : null}
      </div>
    </div>
  );
}

/** Add or edit one backup account. Checks run on the server when the form is sent, and each result shows here. */
function AccountDialog({
  mode,
  number,
  initial,
  keySaved,
  webhookSaved,
  focusKey,
  endpointUrl,
  slotIndex,
  onSubmit,
  onClose,
}: {
  mode: "add" | "edit";
  number: number;
  initial: FallbackDraft;
  keySaved: boolean;
  webhookSaved: boolean;
  focusKey: boolean;
  endpointUrl: string;
  slotIndex: number;
  onSubmit: (draft: FallbackDraft) => Promise<FallbackSaveResult>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<FallbackDraft>(initial);
  const [replacing, setReplacing] = useState(mode === "add" || !keySaved || focusKey);
  const [reveal, setReveal] = useState(false);
  const [phase, setPhase] = useState<"idle" | "running" | "done" | "failed">("idle");
  const [failure, setFailure] = useState<{ step?: "key" | "domain"; message: string; fields?: string[] } | null>(null);
  const [localErrors, setLocalErrors] = useState<{ fromEmail?: true; apiKey?: true }>({});
  const [copied, setCopied] = useState(false);
  const keyRef = useRef<HTMLInputElement>(null);
  const busy = phase === "running" || phase === "done";

  useEffect(() => {
    if (focusKey) keyRef.current?.focus();
  }, [focusKey]);

  const serverErrors = fieldErrorsFor(failure?.fields, slotIndex);
  const addressBad = Boolean(localErrors.fromEmail || serverErrors.fromEmail);
  const keyBad = Boolean(localErrors.apiKey || serverErrors.apiKey || serverErrors.duplicateKey);
  const checklist = checklistFor(phase, failure?.step);

  async function submit() {
    const errors: { fromEmail?: true; apiKey?: true } = {};
    if (!/^\S+@\S+\.\S+$/.test(draft.fromEmail.trim())) errors.fromEmail = true;
    if (replacing && !draft.keyText.trim()) errors.apiKey = true;
    setLocalErrors(errors);
    if (errors.fromEmail || errors.apiKey) return;
    setFailure(null);
    setPhase("running");
    const result = await onSubmit(replacing ? draft : { ...draft, keyText: "" });
    if (result.ok) {
      setPhase("done");
      window.setTimeout(onClose, 650);
      return;
    }
    setFailure({ step: result.step, message: result.message, fields: result.fields });
    setPhase("failed");
  }

  async function copyEndpoint() {
    try {
      await navigator.clipboard.writeText(endpointUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be blocked; the URL stays selectable on screen.
    }
  }

  const title = mode === "add" ? t("emailSuper.fallback.add_title") : t("emailSuper.fallback.edit_title", { n: number });
  const description =
    mode === "add"
      ? t("emailSuper.fallback.add_sub", { n: number, max: MAX_PLATFORM_FALLBACKS })
      : draft.fromEmail;
  const domain = draft.fromEmail.split("@")[1]?.trim() ?? "";

  return (
    <Dialog open onOpenChange={(next) => (!next && !busy ? onClose() : undefined)}>
      <DialogContent className={DIALOG_CLASS} showCloseButton={!busy} closeButtonClassName={EMAIL_DIALOG_CLOSE_BUTTON}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-all">{description}</DialogDescription>
        </DialogHeader>
        <form
          className="flex min-w-0 flex-col gap-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy) void submit();
          }}
        >
          <Field>
            <FieldLabel htmlFor="fallback-from">{t("emailSuper.field.from_address")}</FieldLabel>
            <Input
              id="fallback-from"
              type="email"
              inputMode="email"
              autoComplete="off"
              placeholder="name@yourdomain.com"
              value={draft.fromEmail}
              disabled={busy}
              aria-invalid={addressBad || undefined}
              onChange={(event) => setDraft((d) => ({ ...d, fromEmail: event.target.value }))}
              className="min-h-11"
            />
            <p className="text-xs text-muted-foreground">{t("emailSuper.fallback.address_help")}</p>
          </Field>

          <Field>
            <FieldLabel htmlFor="fallback-name">{t("emailSuper.fallback.name_label")}</FieldLabel>
            <Input
              id="fallback-name"
              autoComplete="off"
              value={draft.fromName}
              disabled={busy}
              aria-invalid={serverErrors.fromName || undefined}
              onChange={(event) => setDraft((d) => ({ ...d, fromName: event.target.value }))}
              className="min-h-11"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="fallback-key">{t("emailSuper.fallback.key_label")}</FieldLabel>
            {replacing ? (
              <div className="flex min-w-0 items-center gap-2">
                <Input
                  id="fallback-key"
                  ref={keyRef}
                  type={reveal ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  value={draft.keyText}
                  disabled={busy}
                  placeholder="re_..."
                  aria-invalid={keyBad || undefined}
                  onChange={(event) => setDraft((d) => ({ ...d, keyText: event.target.value }))}
                  className="min-h-11 min-w-0 flex-1 font-mono text-sm"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  aria-label={reveal ? t("emailSuper.secret.hide") : t("emailSuper.secret.show")}
                  aria-pressed={reveal}
                  onClick={() => setReveal((v) => !v)}
                  className="size-11 shrink-0 p-0 md:size-9"
                >
                  {reveal ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
                </Button>
              </div>
            ) : (
              <div className="flex min-h-11 min-w-0 items-center gap-3 rounded-lg border border-input bg-[var(--color-field)] pl-3 pr-1.5">
                <span className="min-w-0 flex-1 truncate font-mono text-sm text-muted-foreground">re_••••••••••••••••</span>
                <Button type="button" variant="outline" disabled={busy} className="h-8" onClick={() => setReplacing(true)}>
                  {t("emailSuper.fallback.key_replace")}
                </Button>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              {replacing ? t("emailSuper.fallback.key_help") : t("emailSuper.fallback.key_saved")}
              {mode === "edit" && keySaved && replacing && !focusKey ? (
                <>
                  {" "}
                  <button
                    type="button"
                    className="font-medium underline underline-offset-2"
                    disabled={busy}
                    onClick={() => {
                      setReplacing(false);
                      setDraft((d) => ({ ...d, keyText: "" }));
                    }}
                  >
                    {t("emailSuper.fallback.key_keep")}
                  </button>
                </>
              ) : null}
            </p>
          </Field>

          <details className="group rounded-xl border border-border px-4 py-3" open={webhookSaved || serverErrors.sendWebhookSecret}>
            <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold">
              {t("emailSuper.fallback.tracking_title")}
              <Plus aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-45" />
            </summary>
            <div className="mt-3 flex min-w-0 flex-col gap-4">
              <p className="text-[13px] leading-5 text-muted-foreground">{t("emailSuper.fallback.tracking_help")}</p>
              <div className="flex min-w-0 items-center gap-2 rounded-lg bg-[var(--color-field)] py-1.5 pl-3 pr-1.5">
                <code className="min-w-0 flex-1 break-all text-xs text-muted-foreground">{endpointUrl}</code>
                <Button type="button" variant="outline" className="h-8 shrink-0" onClick={() => void copyEndpoint()}>
                  {copied ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
                  {copied ? t("emailSuper.fallback.endpoint_copied") : t("emailSuper.fallback.endpoint_copy")}
                </Button>
              </div>
              <SecretField
                id="fallback-webhook"
                label={t("emailSuper.field.send_webhook_secret")}
                stored={webhookSaved}
                disabled={busy}
                onChange={(change) => setDraft((d) => ({ ...d, webhook: change }))}
              />
            </div>
          </details>

          {checklist ? (
            <div
              role="status"
              aria-live="polite"
              className={cn(
                "flex min-w-0 flex-col gap-3.5 rounded-xl border p-4",
                phase === "failed" ? "border-destructive/30 bg-[var(--color-danger-tint)]" : "border-border bg-[var(--color-field)]",
              )}
            >
              <CheckRow
                state={checklist.key}
                title={phase === "failed" && failure?.step === "key" ? t("emailSuper.fallback.fail_key") : t("emailSuper.fallback.check_key")}
                detail={phase === "failed" && failure?.step === "key" ? failure.message : undefined}
              />
              <CheckRow
                state={checklist.domain}
                title={phase === "failed" && failure?.step === "domain" ? t("emailSuper.fallback.fail_domain") : t("emailSuper.fallback.check_domain")}
                detail={phase === "failed" && failure?.step === "domain" ? failure.message : undefined}
              />
              <CheckRow
                state={checklist.save}
                title={mode === "add" ? t("emailSuper.fallback.check_save_add", { n: number }) : t("emailSuper.fallback.check_save")}
              />
              {phase === "failed" && failure?.step === "domain" && domain ? (
                <a
                  href="https://resend.com/domains"
                  target="_blank"
                  rel="noreferrer"
                  className="ml-9 inline-flex w-fit items-center gap-1.5 text-sm font-semibold underline underline-offset-2"
                >
                  {t("emailSuper.fallback.open_domains")}
                  <ExternalLink aria-hidden className="size-3.5" />
                </a>
              ) : null}
              {phase === "failed" && !failure?.step && failure?.message ? (
                <p className="ml-9 text-sm text-destructive">{failure.message}</p>
              ) : null}
              {phase === "running" ? (
                <p className="ml-9 text-[13px] leading-5 text-muted-foreground">{t("emailSuper.fallback.check_note")}</p>
              ) : null}
            </div>
          ) : null}

          <div className="flex min-w-0 flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <Lock aria-hidden className="size-3.5 shrink-0" />
              {t("emailSuper.fallback.encrypted")}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" className={EMAIL_BUTTON} disabled={busy} onClick={onClose}>
                {t("emailSuper.common.cancel")}
              </Button>
              <Button type="submit" className={EMAIL_BUTTON} disabled={busy}>
                {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
                {busy
                  ? t("emailSuper.fallback.checking")
                  : mode === "add"
                    ? t("emailSuper.fallback.verify_add")
                    : t("emailSuper.fallback.save_changes")}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type DialogState = { mode: "add" } | { mode: "edit"; index: number; focusKey: boolean } | null;

/**
 * "Sending order" under the platform Resend route: the main account and up to three backups on one rail,
 * with which one is carrying the mail. Each account is added, edited, moved or removed by itself.
 */
export function PlatformFallbackAccounts({ route, sendEventsUrl }: { route: PlatformRouteCard; sendEventsUrl: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const now = useNow();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [removeIndex, setRemoveIndex] = useState<number | null>(null);
  const [promoteIndex, setPromoteIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [rechecking, setRechecking] = useState(false);

  const stored = route.fallbacks;
  const accounts = route.sendAccounts;
  const primaryReady = route.flags?.hasApiKeys === true;
  const main = accounts[0];
  const inUseIndex = accounts.findIndex((account) => account.inUse);
  const mainOut = Boolean(main?.exhaustedUntil) && inUseIndex > 0;
  const savedCount = stored.length;
  const mainAddress = main?.fromEmail || route.fromEmail || "";

  async function commit(slots: ResendFallbackSlotInput[]): Promise<FallbackSaveResult> {
    const result = await savePlatformFallbacksAction(slots);
    if (result.ok) router.refresh();
    return result;
  }

  async function move(index: number, direction: -1 | 1) {
    const slots = slotsMoved(stored, index, direction);
    if (!slots || busy) return;
    setBusy(true);
    try {
      const result = await commit(slots);
      if (result.ok) toast.success(t("emailSuper.fallback.moved"));
      else toast.error(result.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(index: number) {
    setBusy(true);
    try {
      const result = await commit(slotsWithout(stored, index));
      if (result.ok) toast.success(t("emailSuper.fallback.removed"));
      else toast.error(result.message);
    } finally {
      setBusy(false);
    }
  }

  async function promote(index: number) {
    setBusy(true);
    try {
      const result = await promotePlatformFallbackAction(index);
      if (result.ok) {
        toast.success(t("emailSuper.fallback.promoted"));
        router.refresh();
      } else {
        toast.error(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function recheck() {
    setRechecking(true);
    try {
      const result = await recheckPlatformMainAccountAction();
      if (result.ok) {
        toast.success(t("emailSuper.fallback.recheck_done"));
        router.refresh();
      } else {
        toast.error(result.message);
      }
    } finally {
      setRechecking(false);
    }
  }

  function countdown(untilIso: string): string {
    const clock = utcClock(untilIso);
    if (now === null) return clock;
    const left = timeUntil(untilIso, now);
    return `${clock}, ${t("emailSuper.fallback.in_time", { hours: left.hours, minutes: left.minutes })}`;
  }

  const editing = dialog?.mode === "edit" ? stored[dialog.index] : undefined;
  const removing = removeIndex !== null ? stored[removeIndex] : undefined;
  const promoting = promoteIndex !== null ? stored[promoteIndex] : undefined;

  function renderMenu(index: number) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("emailSuper.fallback.menu_label")}
          disabled={busy}
          className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-muted/60 disabled:opacity-50 md:size-9"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onClick={() => setDialog({ mode: "edit", index, focusKey: false })}>{t("emailSuper.fallback.menu_edit")}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog({ mode: "edit", index, focusKey: true })}>{t("emailSuper.fallback.menu_key")}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setPromoteIndex(index)}>{t("emailSuper.fallback.make_main")}</DropdownMenuItem>
          <DropdownMenuItem disabled={index === 0} onClick={() => void move(index, -1)}>
            {t("emailSuper.fallback.menu_up")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={index === stored.length - 1} onClick={() => void move(index, 1)}>
            {t("emailSuper.fallback.menu_down")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setRemoveIndex(index)}>
            {t("emailSuper.fallback.menu_remove")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const backupSlots = Array.from({ length: BACKUP_SLOTS }, (_, i) => i + 1);
  const backupLabel = (n: number) => t("emailSuper.fallback.backup", { n });

  return (
    <div className="flex min-w-0 flex-col gap-5" style={{ zoom: 0.9 }}>
      {mainOut && main?.exhaustedUntil ? (
        <div
          role="status"
          className="flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border border-[var(--color-warning-ink)]/30 bg-[var(--color-warning-soft)] p-4"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-warning-ink)]/15 text-[var(--color-warning-ink)]">
            <AlertTriangle aria-hidden className="size-5" />
          </span>
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-sm font-semibold">{t("emailSuper.fallback.banner_title")}</p>
            <p className="mt-0.5 text-sm leading-5 text-muted-foreground">
              {t("emailSuper.fallback.banner_body", { backup: backupLabel(inUseIndex), time: countdown(main.exhaustedUntil) })}
            </p>
          </div>
          <Button type="button" variant="outline" className={cn(EMAIL_BUTTON, "w-full sm:w-auto")} disabled={rechecking} onClick={() => void recheck()}>
            {rechecking ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <RefreshCw aria-hidden className="size-4" />}
            {t("emailSuper.fallback.recheck")}
          </Button>
        </div>
      ) : null}

      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold">{t("emailSuper.fallback.title")}</h3>
          <Badge variant="neutral">{t("emailSuper.fallback.count", { count: savedCount, max: MAX_PLATFORM_FALLBACKS })}</Badge>
        </div>
        {primaryReady ? null : (
          <p className="mt-1.5 max-w-2xl text-sm leading-5 text-muted-foreground">{t("emailSuper.fallback.primary_first")}</p>
        )}
      </div>

      <ol className="m-0 flex min-w-0 list-none flex-col gap-4 p-0">
        <RailItem number={1} nodeTone={main ? accountTone(main) : "standby"} last={false}>
          <div className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border p-3 md:p-4", TONE_CARD[accountTone(main)])}>
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{t("emailSuper.fallback.main")}</p>
              <p className="mt-1 break-all text-[15px] font-semibold">{mainAddress}</p>
            </div>
            {main ? <StatusPill tone={accountTone(main)} until={main.exhaustedUntil} fault={main.issue === "fault"} ready={route.connection?.health === "ready" && main.issue !== "fault"} /> : null}
          </div>
        </RailItem>

        {backupSlots.map((n) => {
          const state = slotState(n, savedCount);
          const account = accounts[n];
          const tone = accountTone(account);
          const last = n === BACKUP_SLOTS;
          if (state === "filled") {
            const item = stored[n - 1]!;
            return (
              <RailItem key={n} number={n + 1} nodeTone={tone} last={last}>
                <div className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border p-3 md:p-4", TONE_CARD[tone])}>
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{backupLabel(n)}</p>
                    <p className="mt-1 break-all text-[15px] font-semibold">{item.fromEmail}</p>
                    {item.fromName ? <p className="mt-0.5 text-[13px] text-muted-foreground">{item.fromName}</p> : null}
                  </div>
                  <StatusPill tone={tone} until={account?.exhaustedUntil ?? null} fault={account?.issue === "fault"} ready={account?.issue !== "fault"} />
                  {renderMenu(n - 1)}
                </div>
              </RailItem>
            );
          }
          return (
            <RailItem key={n} number={n + 1} nodeTone="empty" last={last}>
              <div
                className={cn(
                  "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-dashed border-border p-3 md:p-4",
                  state === "locked" ? "bg-muted/50" : "bg-muted/20",
                )}
              >
                <div className="min-w-0 flex-1 basis-40">
                  <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{backupLabel(n)}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{t("emailSuper.fallback.not_added")}</p>
                </div>
                {state === "addable" ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={cn(EMAIL_BUTTON, "w-full sm:w-auto")}
                    disabled={!primaryReady || busy}
                    onClick={() => setDialog({ mode: "add" })}
                  >
                    <Plus aria-hidden className="size-4" />
                    {t("emailSuper.fallback.add_account")}
                  </Button>
                ) : (
                  <span className="text-[13px] text-muted-foreground">{t("emailSuper.fallback.add_first", { n: n - 1 })}</span>
                )}
              </div>
            </RailItem>
          );
        })}
      </ol>

      {dialog?.mode === "add" ? (
        <AccountDialog
          key="add"
          mode="add"
          number={savedCount + 1}
          initial={emptyDraft()}
          keySaved={false}
          webhookSaved={false}
          focusKey={false}
          endpointUrl={sendEventsUrl}
          slotIndex={savedCount}
          onClose={() => setDialog(null)}
          onSubmit={async (draft) => {
            const result = await commit(slotsWithAdded(stored, draft));
            if (result.ok) toast.success(t("emailSuper.fallback.added", { n: savedCount + 1 }));
            return result;
          }}
        />
      ) : null}
      {dialog?.mode === "edit" && editing ? (
        <AccountDialog
          key={`edit-${dialog.index}`}
          mode="edit"
          number={dialog.index + 1}
          initial={draftFromStored(editing)}
          keySaved
          webhookSaved={editing.hasWebhookSecret}
          focusKey={dialog.focusKey}
          endpointUrl={sendEventsUrl}
          slotIndex={dialog.index}
          onClose={() => setDialog(null)}
          onSubmit={async (draft) => {
            const result = await commit(slotsWithEdited(stored, dialog.index, draft));
            if (result.ok) toast.success(t("emailSuper.fallback.updated", { n: dialog.index + 1 }));
            return result;
          }}
        />
      ) : null}
      <ConfirmDialog
        open={promoteIndex !== null && Boolean(promoting)}
        onOpenChange={(next) => (!next ? setPromoteIndex(null) : undefined)}
        title={t("emailSuper.fallback.make_main_title")}
        description={t("emailSuper.fallback.make_main_body", {
          email: promoting?.fromEmail ?? "",
          main: mainAddress,
          backup: backupLabel((promoteIndex ?? 0) + 1),
        })}
        confirmLabel={t("emailSuper.fallback.make_main_confirm")}
        cancelLabel={t("emailSuper.common.cancel")}
        pending={busy}
        onConfirm={() => (promoteIndex !== null ? promote(promoteIndex) : undefined)}
      />
      <ConfirmDialog
        open={removeIndex !== null && Boolean(removing)}
        onOpenChange={(next) => (!next ? setRemoveIndex(null) : undefined)}
        title={t("emailSuper.fallback.remove_title", { n: (removeIndex ?? 0) + 1 })}
        description={t("emailSuper.fallback.remove_body", { email: removing?.fromEmail ?? "" })}
        confirmLabel={t("emailSuper.fallback.remove_confirm")}
        cancelLabel={t("emailSuper.common.cancel")}
        confirmVariant="destructive"
        pending={busy}
        onConfirm={() => (removeIndex !== null ? remove(removeIndex) : undefined)}
      />
    </div>
  );
}
