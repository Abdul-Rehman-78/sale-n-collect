"use client";
import { InboxWebhookSettings } from "@/components/whatsapp/inbox/webhook-settings";

import { useState, useTransition, type ReactNode } from "react";
import { Check, ChevronDown, Copy, KeyRound, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  removeCompanyWhatsAppAction,
  revealCompanyWhatsAppTokenAction,
  saveCompanyWhatsAppAction,
  testCompanyWhatsAppAction,
} from "@/actions/company-whatsapp";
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  DISPLAY_PHONE_INVALID_MESSAGE,
  displayPhoneInputError,
  formatDisplayPhoneInput,
  normalizeDisplayPhone,
} from "@/lib/phone";
import type { CompanyWhatsAppLabels } from "@/lib/whatsapp/company-whatsapp-copy";
import type { CompanyWhatsAppView } from "@/lib/whatsapp/company-connection-rules";
import type { WhatsAppAccountSource, WhatsAppConnectionHealth, WhatsAppManagementMode } from "@/lib/whatsapp/company-connection-rules";

const controlClass = "h-11 min-h-11 rounded-xl bg-[var(--color-field)] px-3 text-sm md:h-10 md:min-h-10";

const REQUIRED_TEMPLATES = [
  "jadeedx_invite",
  "erp_welcome",
  "erp_document_pdf",
  "erp_party_document",
  "erp_payment_thanks",
  "erp_payment_thanks_partial",
] as const;

const USAGE_ITEMS = ["Invites", "Welcome messages", "Document PDFs", "Collection invoices"] as const;

export function healthLabel(health: WhatsAppConnectionHealth, labels: CompanyWhatsAppLabels): string {
  if (health === "ready") return labels.healthReady;
  if (health === "failing") return labels.healthFailing;
  return labels.healthUnknown;
}

export function healthTone(health: WhatsAppConnectionHealth): "lime" | "danger" | "field" {
  if (health === "ready") return "lime";
  if (health === "failing") return "danger";
  return "field";
}

function formatVerified(iso: string, never: string): string {
  if (!iso) return never;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return never;
  return date.toLocaleString();
}

function WhatsAppGlanceTile({
  label,
  value,
  tone = "field",
  numeric = false,
}: {
  label: string;
  value: string;
  tone?: "field" | "lime" | "danger";
  numeric?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-[18px] px-4 py-3.5 sm:px-[18px] sm:py-4",
        tone === "field" && "bg-card",
        tone === "lime" && "bg-[var(--color-success-tint)]",
        tone === "danger" && "bg-[var(--color-danger-tint)]",
      )}
    >
      <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground sm:text-xs">
        {label}
      </span>
      <span className={cn("truncate text-lg font-bold tracking-tight sm:text-xl", numeric && "tabular-nums")}>
        {value}
      </span>
    </div>
  );
}

export function CompanyWhatsAppEditor({
  tenantId,
  initial,
  labels,
  showOwnerSwitch = false,
  cancelLabel = "Cancel",
  layout = "classic",
  templates = null,
}: {
  tenantId: string;
  initial: CompanyWhatsAppView;
  labels: CompanyWhatsAppLabels;
  showOwnerSwitch?: boolean;
  cancelLabel?: string;
  /** "tab" is the company My Company → WhatsApp layout. */
  layout?: "classic" | "tab";
  templates?: ReactNode;
}) {
  const [view, setView] = useState(initial);
  const [source, setSource] = useState<WhatsAppAccountSource>(initial.accountSource);
  const [mode, setMode] = useState<WhatsAppManagementMode>(initial.managementMode);
  const [wabaId, setWabaId] = useState(initial.wabaId);
  const [phoneNumberId, setPhoneNumberId] = useState(initial.phoneNumberId);
  const [displayPhoneNumber, setDisplayPhoneNumber] = useState(() => formatDisplayPhoneInput(initial.displayPhoneNumber));
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [accessToken, setAccessToken] = useState("");
  const [revealed, setRevealed] = useState<string | null>(null);
  const [revealOpen, setRevealOpen] = useState(false);
  const [revealPassword, setRevealPassword] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);
  const [pending, start] = useTransition();
  const [busyAction, setBusyAction] = useState<"save" | "test" | "remove" | "reveal" | null>(null);
  const [openStep, setOpenStep] = useState<"creds" | "hook" | "tpl" | null>("creds");

  function applyView(next: CompanyWhatsAppView) {
    setView(next);
    setSource(next.accountSource);
    setMode(next.managementMode);
    setWabaId(next.wabaId);
    setPhoneNumberId(next.phoneNumberId);
    setDisplayPhoneNumber(formatDisplayPhoneInput(next.displayPhoneNumber));
    setPhoneTouched(false);
    setAccessToken("");
    setRevealed(null);
  }

  function resetDraft() {
    applyView(view);
  }

  function save() {
    const displayPhone = source === "own" ? normalizeDisplayPhone(displayPhoneNumber) : { ok: true as const, value: "" };
    if (!displayPhone.ok) {
      setPhoneTouched(true);
      return;
    }
    setBusyAction("save");
    start(async () => {
      try {
        const result = await saveCompanyWhatsAppAction({
          tenantId,
          accountSource: source,
          managementMode: showOwnerSwitch ? mode : undefined,
          wabaId,
          phoneNumberId,
          displayPhoneNumber: displayPhone.value,
          accessToken,
        });
        if (result.view) applyView(result.view);
        if (result.ok) toast.success(labels.saved);
        else toast.error(result.message);
      } finally {
        setBusyAction(null);
      }
    });
  }

  /** Switching to the shared Amekit Sales and Collect number saves straight away; own-account details keep their Save button. */
  function save2(next: WhatsAppAccountSource) {
    setBusyAction("save");
    start(async () => {
      try {
        const result = await saveCompanyWhatsAppAction({
          tenantId,
          accountSource: next,
          managementMode: showOwnerSwitch ? mode : undefined,
          wabaId,
          phoneNumberId,
          displayPhoneNumber: next === "own" ? displayPhoneNumber : "",
          accessToken: "",
        });
        if (result.view) applyView(result.view);
        if (result.ok) toast.success(labels.saved);
        else toast.error(result.message);
      } finally {
        setBusyAction(null);
      }
    });
  }

  function testConnection() {
    setBusyAction("test");
    start(async () => {
      try {
        const result = await testCompanyWhatsAppAction(tenantId);
        if (result.view) applyView(result.view);
        if (result.ok) toast.success(labels.healthReady);
        else toast.error(result.message);
      } finally {
        setBusyAction(null);
      }
    });
  }

  function removeAccount() {
    setBusyAction("remove");
    start(async () => {
      try {
        const result = await removeCompanyWhatsAppAction(tenantId);
        if (result.ok) {
          applyView(result.view);
          setRemoveOpen(false);
          toast.success(labels.saved);
        } else {
          toast.error(result.message);
        }
      } finally {
        setBusyAction(null);
      }
    });
  }

  function reveal() {
    setBusyAction("reveal");
    start(async () => {
      try {
        const result = await revealCompanyWhatsAppTokenAction(tenantId, revealPassword);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        setRevealed(result.accessToken);
        setRevealOpen(false);
        setRevealPassword("");
      } finally {
        setBusyAction(null);
      }
    });
  }

  const phoneError = phoneTouched
    ? normalizeDisplayPhone(displayPhoneNumber).ok
      ? null
      : DISPLAY_PHONE_INVALID_MESSAGE
    : displayPhoneInputError(displayPhoneNumber);

  const number =
    view.accountSource === "own"
      ? formatDisplayPhoneInput(view.displayPhoneNumber) || view.phoneNumberId
      : view.platformDisplayPhoneNumber || labels.platform;

  const isDirty =
    source !== view.accountSource ||
    (showOwnerSwitch && mode !== view.managementMode) ||
    wabaId.trim() !== view.wabaId.trim() ||
    phoneNumberId.trim() !== view.phoneNumberId.trim() ||
    displayPhoneNumber !== formatDisplayPhoneInput(view.displayPhoneNumber) ||
    accessToken.trim().length > 0;


  if (layout === "tab") {
    const own = source === "own";
    const connected = view.accountSource === "own" && view.health === "ready";
    const stepButton = (id: "creds" | "hook" | "tpl", index: number, title: string, sub: string, done: boolean, badge: string) => (
      <button type="button" aria-expanded={openStep === id} onClick={() => setOpenStep(openStep === id ? null : id)} className="flex w-full items-center gap-3.5 px-5 py-4 text-left sm:px-6 sm:py-5">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold", done ? "bg-[var(--color-success-soft)] text-[var(--color-success-ink)]" : "bg-muted")}>{done ? <Check className="size-4" /> : index}</span>
        <span className="min-w-0 flex-1"><span className="block text-base font-semibold">{title}</span><span className="mt-0.5 block text-xs text-muted-foreground">{sub}</span></span>
        <span className={cn("hidden h-7 items-center rounded-full px-3 text-xs font-semibold sm:inline-flex", done ? "bg-[var(--color-success-soft)] text-[var(--color-success-ink)]" : "bg-muted")}>{badge}</span>
        <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", openStep === id && "rotate-180")} />
      </button>
    );
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <section className="min-w-0 rounded-[var(--radius-card)] bg-card p-4 sm:p-7">
          <div className="flex flex-wrap items-center gap-4 sm:gap-5">
            <span className="relative flex size-16 shrink-0 items-center justify-center rounded-full bg-[var(--color-forest)] text-white">
              <span aria-hidden className="size-7 bg-white" style={{ mask: 'url("/branding/whatsapp-mono.svg") center / 140% no-repeat', WebkitMask: 'url("/branding/whatsapp-mono.svg") center / 140% no-repeat' }} />
              {connected ? <span className="absolute bottom-0 right-0 size-5 rounded-full border-[3px] border-card bg-[var(--color-success-ink)]" /> : null}
            </span>
            <div className="min-w-0 flex-1">
              {view.accountSource === "own" ? <>
                <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-semibold", connected ? "bg-[var(--color-success-soft)] text-[var(--color-success-ink)]" : "bg-muted")}><span className={cn("size-1.5 rounded-full", connected ? "bg-[var(--color-success-ink)]" : "bg-muted-foreground")} />{connected ? "Connected" : healthLabel(view.health, labels)}</span>
                <p className="mt-2 break-words text-xl font-semibold tracking-tight sm:text-2xl">{number}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{labels.lastVerified}: {formatVerified(view.lastVerifiedAt, labels.neverVerified)}</p>
              </> : <>
                <span className="inline-flex h-7 items-center rounded-full bg-[var(--color-violet-soft)] px-3 text-xs font-semibold">Amekit Sales and Collect number</span>
                <p className="mt-2 text-lg font-semibold tracking-tight sm:text-xl">Sending from the shared number</p>
                <p className="mt-0.5 text-xs text-muted-foreground">No setup needed.</p>
              </>}
            </div>
            {view.canEdit && view.accountSource === "own" && view.hasCredentials ? <Button type="button" variant="outline" className="min-h-11 gap-2 rounded-full px-5" disabled={pending} onClick={testConnection}><RefreshCw className="size-4" />{labels.test}</Button> : null}
          </div>
          {view.failureMessage ? <p className="mt-4 text-sm text-destructive" role="alert">{view.failureMessage}</p> : null}
          {!view.canEdit ? <p className="mt-4 text-sm text-muted-foreground">{view.managementMode === "superadmin_managed" ? labels.readOnly : labels.readOnlyStaff}</p> : null}
          {view.canEdit ? (
            <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-[var(--color-border-subtle)] pt-5">
              <div className="min-w-0 flex-1 sm:min-w-56"><p className="text-[15px] font-semibold">Send from</p><p className="mt-0.5 text-xs text-muted-foreground">Invites, document PDFs and collection invoices</p></div>
              <div role="group" aria-label={labels.source} className="flex w-full rounded-full bg-muted p-1 sm:inline-flex sm:w-auto">
                {([["own", "My Meta account"], ["platform", "Amekit Sales and Collect number"]] as const).map(([value, text]) => (
                  <button key={value} type="button" aria-pressed={source === value} disabled={pending} onClick={() => { setSource(value); if (value === "platform") save2(value); }} className={cn("min-h-11 flex-1 rounded-full px-3 text-[13px] font-medium sm:flex-initial sm:px-5 sm:text-sm md:min-h-10", source === value ? "bg-card font-semibold shadow-sm" : "hover:bg-card/60")}>{text}</button>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        {own && view.canEdit ? (
          <section className="overflow-hidden rounded-[var(--radius-card)] bg-card">
            {stepButton("creds", 1, "Account credentials", "Business account, phone number and access token", view.hasCredentials, view.hasCredentials ? "Saved" : "Needed")}
            {openStep === "creds" ? (
              <div className="px-5 pb-6 sm:pl-[4.25rem] sm:pr-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field><FieldLabel htmlFor="company-whatsapp-waba">{labels.wabaId}</FieldLabel><Input id="company-whatsapp-waba" value={wabaId} onChange={(event) => setWabaId(event.target.value)} inputMode="numeric" className={controlClass} /></Field>
                  <Field><FieldLabel htmlFor="company-whatsapp-phone-id">{labels.phoneNumberId}</FieldLabel><Input id="company-whatsapp-phone-id" value={phoneNumberId} onChange={(event) => setPhoneNumberId(event.target.value)} inputMode="numeric" className={controlClass} /></Field>
                  <Field data-invalid={Boolean(phoneError)}><FieldLabel htmlFor="company-whatsapp-display">{labels.displayNumber}</FieldLabel><Input id="company-whatsapp-display" type="tel" inputMode="tel" autoComplete="tel" value={displayPhoneNumber} aria-invalid={Boolean(phoneError)} aria-describedby={phoneError ? "company-whatsapp-display-error" : undefined} onChange={(event) => setDisplayPhoneNumber(formatDisplayPhoneInput(event.target.value))} onBlur={() => setPhoneTouched(true)} className={controlClass} />{phoneError ? <FieldError id="company-whatsapp-display-error">{phoneError}</FieldError> : null}</Field>
                  <Field><FieldLabel htmlFor="company-whatsapp-token">{labels.accessToken}</FieldLabel><div className="flex min-w-0 gap-2"><Input id="company-whatsapp-token" type="password" autoComplete="new-password" value={accessToken} onChange={(event) => setAccessToken(event.target.value)} placeholder={view.hasCredentials ? "Saved. Leave blank to keep." : undefined} className={cn(controlClass, "min-w-0 flex-1")} />{view.hasCredentials ? <Button type="button" variant="outline" className="min-h-11 shrink-0 rounded-xl px-4" disabled={pending} onClick={() => { setRevealPassword(""); setRevealOpen(true); }}>{labels.reveal}</Button> : null}</div></Field>
                </div>
                {revealed ? <Field className="mt-4"><FieldLabel htmlFor="company-whatsapp-revealed">{labels.accessToken}</FieldLabel><Input id="company-whatsapp-revealed" readOnly value={revealed} className={controlClass} /></Field> : null}
                <div className="mt-5 flex justify-end"><Button type="button" className="min-h-11 rounded-full px-6" disabled={pending} onClick={save}>{pending ? labels.saving : "Save credentials"}</Button></div>
              </div>
            ) : null}
            <div className="h-px bg-[var(--color-border-subtle)]" />
            {stepButton("hook", 2, "Receiving webhook", "Lets Meta send replies and delivery updates here", Boolean(view.hasCredentials), view.hasCredentials ? "Ready to set up" : "Save credentials first")}
            {openStep === "hook" ? <div className="px-5 pb-6 sm:pl-[4.25rem] sm:pr-6">{view.hasCredentials ? <InboxWebhookSettings tenantId={tenantId} /> : <p className="text-sm text-muted-foreground">Save your account credentials to unlock the webhook.</p>}</div> : null}
            <div className="h-px bg-[var(--color-border-subtle)]" />
            {stepButton("tpl", 3, "Message templates", "Approve these in your Meta account", false, "6 required")}
            {openStep === "tpl" ? (
              <div className="px-5 pb-6 sm:pl-[4.25rem] sm:pr-6">
                <div className="flex flex-wrap gap-2">{["jadeedx_invite", "erp_welcome", "erp_document_pdf", "erp_party_document", "erp_payment_thanks", "erp_payment_thanks_partial"].map((name) => <span key={name} className="inline-flex h-9 items-center rounded-xl bg-muted px-3.5 font-mono text-[13px]">{name}</span>)}</div>
                {templates ? <div className="mt-5">{templates}</div> : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {own && view.canEdit && view.hasCredentials ? (
          <button type="button" onClick={() => setRemoveOpen(true)} disabled={pending} className="inline-flex min-h-11 items-center gap-2 self-start rounded-full px-3 text-sm font-semibold text-destructive hover:bg-destructive/10"><Trash2 className="size-4" />{labels.remove}</button>
        ) : null}

        <Dialog open={revealOpen} onOpenChange={setRevealOpen}>
          <DialogContent>
            <DialogHeader><DialogTitle>{labels.revealTitle}</DialogTitle><DialogDescription>{labels.revealBody}</DialogDescription></DialogHeader>
            <Field><FieldLabel htmlFor="company-whatsapp-reveal-password">{labels.revealPassword}</FieldLabel><Input id="company-whatsapp-reveal-password" type="password" autoComplete="current-password" value={revealPassword} onChange={(event) => setRevealPassword(event.target.value)} className={controlClass} /></Field>
            <DialogFooter>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => setRevealOpen(false)}>{cancelLabel}</Button>
              <Button type="button" className="min-h-11" disabled={pending || !revealPassword.trim()} onClick={reveal}>{labels.reveal}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <ConfirmDialog open={removeOpen} onOpenChange={setRemoveOpen} title={labels.removeTitle} description={labels.removeBody} confirmLabel={labels.remove} confirmVariant="destructive" pending={pending} onConfirm={removeAccount} />
      </div>
    );
  }

  const isSaving = pending && busyAction === "save";
  const isTesting = pending && busyAction === "test";
  const isRemoving = pending && busyAction === "remove";
  const connected = view.health === "ready";
  const statusText = healthLabel(view.health, labels);
  const verifiedText = formatVerified(view.lastVerifiedAt, labels.neverVerified);

  async function copyRevealedToken() {
    if (!revealed) return;
    try {
      await navigator.clipboard.writeText(revealed);
      toast.success("Access token copied.");
    } catch {
      toast.error("Could not copy the access token.");
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <WhatsAppGlanceTile
          label={labels.number}
          value={number || labels.platform}
          numeric
        />
        <WhatsAppGlanceTile
          label={labels.health}
          value={statusText}
          tone={healthTone(view.health)}
        />
        <WhatsAppGlanceTile
          label={labels.source}
          value={view.accountSource === "own" ? "Meta account" : labels.platform}
        />
        <WhatsAppGlanceTile
          label={labels.owner}
          value={view.managementMode === "superadmin_managed" ? "Superadmin" : "Company admin"}
        />
      </div>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
        <section className="flex min-w-0 flex-col gap-6 rounded-[var(--radius-card)] bg-card p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-forest)] text-white">
                <span
                  aria-hidden
                  className="size-6 bg-white"
                  style={{
                    mask: 'url("/branding/whatsapp-mono.svg") center / 140% no-repeat',
                    WebkitMask: 'url("/branding/whatsapp-mono.svg") center / 140% no-repeat',
                  }}
                />
                {connected ? (
                  <span className="absolute -bottom-0.5 -right-0.5 size-3.5 rounded-full border-2 border-card bg-[var(--color-lime-strong)]" />
                ) : null}
              </span>
              <div className="min-w-0">
                <h2 className="text-balance text-lg font-bold tracking-tight sm:text-xl">{labels.title}</h2>
              </div>
            </div>

            {view.canEdit ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={testConnection}
                className="min-h-11 shrink-0 gap-2 rounded-full px-4 font-semibold transition-transform active:scale-[0.96] md:min-h-10"
              >
                <RefreshCw className={cn("size-4", isTesting && "animate-spin")} aria-hidden />
                {isTesting ? labels.testing : labels.test}
              </Button>
            ) : null}
          </div>

          {view.failureMessage ? (
            <div
              role="alert"
              className="rounded-[16px] bg-[var(--color-danger-tint)] px-4 py-3 text-sm text-destructive"
            >
              {view.failureMessage}
            </div>
          ) : null}

          {!view.canEdit ? (
            <p className="rounded-[16px] bg-[var(--color-field)] px-4 py-3 text-sm text-muted-foreground">
              {view.managementMode === "superadmin_managed" ? labels.readOnly : labels.readOnlyStaff}
            </p>
          ) : null}

          {view.canEdit ? (
            <>
              <div className="flex flex-col gap-3">
                <span
                  id="company-whatsapp-source-label"
                  className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground"
                >
                  {labels.source}
                </span>
                <div
                  role="group"
                  aria-labelledby="company-whatsapp-source-label"
                  className="grid gap-3 sm:grid-cols-2"
                >
                  {(
                    [
                      {
                        value: "platform" as const,
                        title: labels.platform,
                        summary: labels.platformSummary,
                      },
                      {
                        value: "own" as const,
                        title: labels.own,
                        summary: labels.ownSummary,
                      },
                    ] as const
                  ).map((option) => {
                    const selected = source === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        disabled={pending}
                        onClick={() => setSource(option.value)}
                        className={cn(
                          "flex min-h-[84px] cursor-pointer items-start justify-between gap-3 rounded-2xl border p-4 text-left transition-[background-color,border-color] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          selected
                            ? "border-[var(--color-forest)] bg-[var(--color-success-tint)]/60"
                            : "border-[var(--color-border-subtle)] bg-[var(--color-field)]/55 hover:bg-[var(--color-field)]",
                        )}
                      >
                        <div className="min-w-0 space-y-1">
                          <span className="block text-sm font-semibold text-foreground">{option.title}</span>
                          <span className="block text-pretty text-[13px] leading-snug text-muted-foreground">
                            {option.summary}
                          </span>
                        </div>
                        <span
                          aria-hidden
                          className={cn(
                            "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                            selected
                              ? "border-[var(--color-forest)] bg-[var(--color-forest)] text-white"
                              : "border-[var(--color-border-subtle)] bg-card",
                          )}
                        >
                          {selected ? <Check className="size-3" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {source === "own" ? (
                <>
                  <div className="flex flex-col gap-4 border-t border-[var(--color-border-subtle)] pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                        Meta account credentials
                      </span>
                      {view.hasCredentials ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-success-ink)]">
                          <KeyRound className="size-3" aria-hidden />
                          Token saved
                        </span>
                      ) : null}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor="company-whatsapp-waba">{labels.wabaId}</FieldLabel>
                        <Input
                          id="company-whatsapp-waba"
                          value={wabaId}
                          onChange={(event) => setWabaId(event.target.value)}
                          inputMode="numeric"
                          className={cn(controlClass, "tabular-nums")}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="company-whatsapp-phone-id">{labels.phoneNumberId}</FieldLabel>
                        <Input
                          id="company-whatsapp-phone-id"
                          value={phoneNumberId}
                          onChange={(event) => setPhoneNumberId(event.target.value)}
                          inputMode="numeric"
                          className={cn(controlClass, "tabular-nums")}
                        />
                      </Field>
                      <Field data-invalid={Boolean(phoneError)}>
                        <FieldLabel htmlFor="company-whatsapp-display">{labels.displayNumber}</FieldLabel>
                        <Input
                          id="company-whatsapp-display"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          value={displayPhoneNumber}
                          aria-invalid={Boolean(phoneError)}
                          aria-describedby={phoneError ? "company-whatsapp-display-error" : undefined}
                          onChange={(event) => setDisplayPhoneNumber(formatDisplayPhoneInput(event.target.value))}
                          onBlur={() => setPhoneTouched(true)}
                          className={cn(controlClass, "tabular-nums")}
                        />
                        {phoneError ? <FieldError id="company-whatsapp-display-error">{phoneError}</FieldError> : null}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="company-whatsapp-token">{labels.accessToken}</FieldLabel>
                        <div className="flex min-w-0 gap-2">
                          <Input
                            id="company-whatsapp-token"
                            type="password"
                            autoComplete="new-password"
                            value={accessToken}
                            onChange={(event) => setAccessToken(event.target.value)}
                            placeholder={view.hasCredentials ? labels.accessTokenKept : undefined}
                            className={cn(controlClass, "min-w-0 flex-1")}
                          />
                          {view.hasCredentials ? (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={pending}
                              onClick={() => {
                                setRevealPassword("");
                                setRevealOpen(true);
                              }}
                              className="min-h-11 shrink-0 rounded-xl px-3.5 font-semibold md:min-h-10"
                            >
                              {labels.reveal}
                            </Button>
                          ) : null}
                        </div>
                      </Field>
                    </div>

                    {revealed ? (
                      <Field>
                        <FieldLabel htmlFor="company-whatsapp-revealed">{labels.accessToken}</FieldLabel>
                        <div className="flex min-w-0 gap-2">
                          <Input
                            id="company-whatsapp-revealed"
                            readOnly
                            value={revealed}
                            className={cn(controlClass, "min-w-0 flex-1 font-mono text-xs")}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => void copyRevealedToken()}
                            className="min-h-11 shrink-0 gap-1.5 rounded-xl px-3.5 md:min-h-10"
                          >
                            <Copy className="size-4" aria-hidden />
                            Copy
                          </Button>
                        </div>
                      </Field>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-3 border-t border-[var(--color-border-subtle)] pt-5">
                    <span className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                      Required Meta templates
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {REQUIRED_TEMPLATES.map((name) => (
                        <span
                          key={name}
                          className="inline-flex h-8 items-center rounded-xl bg-[var(--color-field)] px-3 font-mono text-xs text-foreground"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                    <p className="text-pretty text-xs leading-relaxed text-muted-foreground">{labels.templatesNote}</p>
                  </div>

                  {view.accountSource === "own" && view.hasCredentials ? (
                    <InboxWebhookSettings tenantId={tenantId} />
                  ) : (
                    <div className="rounded-2xl bg-[var(--color-field)] px-4 py-3 text-sm text-muted-foreground">
                      Save Meta credentials first to configure the receiving webhook.
                    </div>
                  )}
                </>
              ) : null}

              {view.hasCredentials && source === "platform" ? (
                <div className="flex flex-col gap-3 rounded-2xl bg-[var(--color-field)] px-4 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-card text-foreground">
                        <KeyRound className="size-4" aria-hidden />
                      </span>
                      <p className="text-sm font-medium text-foreground">{labels.savedCredentials}</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending}
                      onClick={() => {
                        setRevealPassword("");
                        setRevealOpen(true);
                      }}
                      className="h-9 rounded-full px-3.5 font-semibold"
                    >
                      {labels.reveal}
                    </Button>
                  </div>
                  {revealed ? (
                    <div className="flex min-w-0 gap-2">
                      <Input
                        id="company-whatsapp-revealed"
                        readOnly
                        value={revealed}
                        className="h-10 min-w-0 flex-1 rounded-xl bg-card px-3 font-mono text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void copyRevealedToken()}
                        className="h-10 shrink-0 gap-1.5 rounded-xl bg-card px-3.5"
                      >
                        <Copy className="size-4" aria-hidden />
                        Copy
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-5">
                <span className="text-xs text-muted-foreground">
                  {isDirty ? (
                    <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                      <span className="size-2 rounded-full bg-amber-500" aria-hidden />
                      Unsaved changes
                    </span>
                  ) : (
                    "Changes apply to outgoing WhatsApp messages after saving."
                  )}
                </span>
                <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
                  {isDirty ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      onClick={resetDraft}
                      className="min-h-11 flex-1 rounded-full px-4 font-semibold transition-transform active:scale-[0.96] sm:flex-none md:min-h-10"
                    >
                      Discard
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    disabled={pending}
                    onClick={save}
                    className="min-h-11 flex-1 rounded-full bg-[var(--color-ink-solid)] px-5 font-semibold text-[var(--color-on-ink)] transition-transform hover:bg-[var(--color-ink-solid)]/90 active:scale-[0.96] sm:flex-none md:min-h-10"
                  >
                    {isSaving ? labels.saving : labels.save}
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          {showOwnerSwitch && view.canEdit ? (
            <section className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] bg-card p-5 sm:p-6">
              <h2 className="text-balance text-lg font-bold tracking-tight">{labels.owner}</h2>

              <div
                role="group"
                aria-label={labels.owner}
                className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--color-field)] p-1"
              >
                {(
                  [
                    { value: "admin_managed" as const, label: "Company admin" },
                    { value: "superadmin_managed" as const, label: "Superadmin" },
                  ] as const
                ).map((option) => {
                  const active = mode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      disabled={pending}
                      onClick={() => setMode(option.value)}
                      className={cn(
                        "min-h-11 cursor-pointer rounded-xl px-2 text-sm font-semibold transition-[background-color,box-shadow,color,transform] duration-150 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-10",
                        active
                          ? "bg-card text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.14)]"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-start gap-3 rounded-2xl bg-[var(--color-field)] px-4 py-3">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-violet-soft)] text-[var(--color-violet-deep)]">
                  <ShieldCheck className="size-4" aria-hidden />
                </span>
                <p className="text-pretty text-[13px] leading-relaxed text-muted-foreground">
                  {mode === "superadmin_managed"
                    ? "Read-only in the company ERP. Only platform superadmins can change sending settings."
                    : "Company admins can connect their Meta account, update tokens, and test sending."}
                </p>
              </div>
            </section>
          ) : null}

          <section className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] bg-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-balance text-lg font-bold tracking-tight">Connection details</h2>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  view.health === "ready"
                    ? "bg-[var(--color-success-soft)] text-[var(--color-success-ink)]"
                    : view.health === "failing"
                      ? "bg-destructive/10 text-destructive"
                      : "bg-[var(--color-field)] text-muted-foreground",
                )}
              >
                <span aria-hidden className="size-1.5 rounded-full bg-current" />
                {statusText}
              </span>
            </div>

            <dl className="divide-y divide-[var(--color-border-subtle)] text-sm">
              <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                <dt className="text-muted-foreground">{labels.number}</dt>
                <dd className="truncate font-semibold tabular-nums text-foreground">{number || labels.platform}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">{labels.lastVerified}</dt>
                <dd className="text-right font-medium text-foreground">{verifiedText}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                <dt className="text-muted-foreground">Meta token</dt>
                <dd className="font-medium text-foreground">{view.hasCredentials ? "Saved" : "Not saved"}</dd>
              </div>
            </dl>

            <div className="border-t border-[var(--color-border-subtle)] pt-3.5">
              <p className="text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                Messages using this account
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {USAGE_ITEMS.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center rounded-full bg-[var(--color-field)] px-2.5 py-1 text-xs font-medium text-foreground"
                  >
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>

      {view.canEdit && view.hasCredentials ? (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-destructive/25 bg-card px-5 py-5 sm:px-6">
          <div className="min-w-0 flex-[1_1_22rem]">
            <h2 className="text-base font-bold text-destructive">{labels.removeTitle}</h2>
            <p className="mt-1 text-pretty text-sm text-muted-foreground">{labels.removeBody}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => setRemoveOpen(true)}
            className="min-h-11 gap-2 rounded-[14px] border-destructive/40 px-4 font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive md:min-h-10"
          >
            <Trash2 className="size-4" aria-hidden />
            {labels.remove}
          </Button>
        </section>
      ) : null}

      <Dialog open={revealOpen} onOpenChange={setRevealOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{labels.revealTitle}</DialogTitle>
            <DialogDescription>{labels.revealBody}</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="company-whatsapp-reveal-password">{labels.revealPassword}</FieldLabel>
            <Input
              id="company-whatsapp-reveal-password"
              type="password"
              autoComplete="current-password"
              value={revealPassword}
              onChange={(event) => setRevealPassword(event.target.value)}
              className={controlClass}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setRevealOpen(false)}>
              {cancelLabel}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              disabled={pending || !revealPassword.trim()}
              onClick={reveal}
            >
              {labels.reveal}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={labels.removeTitle}
        description={labels.removeBody}
        confirmLabel={labels.remove}
        confirmVariant="destructive"
        pending={isRemoving}
        onConfirm={removeAccount}
      />
    </div>
  );
}
