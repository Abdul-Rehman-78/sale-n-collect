"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ConnectionHealth } from "@/lib/email-center/contracts";
import { presetToFormValues, type PlatformSmtpPreset } from "@/lib/email-center/smtp-presets";
import { cn } from "@/lib/utils";
import { EMAIL_BUTTON, SecretField } from "./ui";
import type { SecretChange } from "./secret-changes";
import type { EmailActionResult, ProviderFlagsView, SmtpPublicFields } from "./view-types";

export type SetupKind = "resend_send" | "smtp_send" | "resend_receiving";

/** Values the setup panel edits. Secrets stay as SecretChange until the container saves them. */
export type SetupDraft = {
  fromEmail: string;
  /** Display name on the sender line (platform send routes). Blank clears it on save. */
  fromName: string;
  /** Resend keys (one per line for send routes). Blank keeps the stored keys. */
  apiKey: SecretChange;
  sendWebhookSecret: SecretChange;
  webhookSecret: SecretChange;
  smtp: {
    host: string;
    port: string;
    secure: boolean;
    username: string;
    password: SecretChange;
  };
};

/**
 * Starting values for the setup form. A chosen SMTP preset wins over the stored
 * values for host, port and TLS. The preset only fills the draft, nothing is saved.
 */
export function initialSetupDraft(
  fromEmail: string,
  smtp: SmtpPublicFields | null = null,
  fromName = "",
  preset?: PlatformSmtpPreset,
): SetupDraft {
  const prefill = preset ? presetToFormValues(preset) : null;
  return {
    fromEmail,
    fromName,
    apiKey: { action: "keep" },
    sendWebhookSecret: { action: "keep" },
    webhookSecret: { action: "keep" },
    smtp: {
      host: prefill?.host ?? smtp?.host ?? "",
      port: prefill?.port ?? (smtp?.port === null || smtp?.port === undefined ? "" : String(smtp.port)),
      secure: prefill ? prefill.secure : (smtp?.secure ?? false),
      username: smtp?.username ?? "",
      password: { action: "keep" },
    },
  };
}

/** Keeps only digits, for port fields. */
export function digitsOnly(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

export type RouteSetupPanelProps = {
  kind: SetupKind;
  title: string;
  description?: string;
  flags: ProviderFlagsView | null;
  initialFromEmail: string;
  smtp: SmtpPublicFields | null;
  health: ConnectionHealth;
  active: boolean;
  /** Inbound endpoint shown above the receiving fields. */
  receivingUrl?: string;
  /** Pause is offered when the route is active. */
  onPause?: () => void;
  /** Platform send routes show the optional From display name. */
  showFromName?: boolean;
  initialFromName?: string;
  onSave: (draft: SetupDraft) => Promise<EmailActionResult>;
  onVerify: () => Promise<EmailActionResult>;
  onActivate: () => Promise<EmailActionResult>;
  onClose: () => void;
  /** Id prefix so two panels on one page never share field ids. */
  idPrefix: string;
  footerExtra?: ReactNode;
  /** SMTP provider chosen on the card. Pre-fills host, port and TLS. Undefined keeps the stored values. */
  preset?: PlatformSmtpPreset;
};

/**
 * Inline setup panel for one route (opened from its card, not a dialog). Save draft
 * stores the credentials and sends the route back to verification. Save and verify
 * chains the two. Activate stays disabled until the route is verified and says why.
 */
export function RouteSetupPanel(props: RouteSetupPanelProps) {
  const { t } = useI18n();
  const { kind, flags, idPrefix } = props;
  const [draft, setDraft] = useState<SetupDraft>(() =>
    initialSetupDraft(props.initialFromEmail, props.smtp, props.initialFromName ?? "", props.preset),
  );
  const [apiKeysText, setApiKeysText] = useState("");
  const [removingKeys, setRemovingKeys] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [busy, setBusy] = useState(false);

  const canActivate = props.health === "ready" && !props.active;
  const storedKeys = flags?.apiKeyCount ?? 0;

  function resetFields() {
    setDraft(initialSetupDraft(props.initialFromEmail, props.smtp, props.initialFromName ?? "", props.preset));
    setApiKeysText("");
    setRemovingKeys(false);
    setGeneration((value) => value + 1);
  }

  /** From display name field. Only platform send routes show it. */
  function fromNameField() {
    if (!props.showFromName) return null;
    return (
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-from-name`}>{t("emailSuper.field.from_name")}</FieldLabel>
        <Input
          id={`${idPrefix}-from-name`}
          autoComplete="off"
          value={draft.fromName}
          disabled={busy}
          onChange={(event) => setDraft({ ...draft, fromName: event.target.value })}
          className="min-h-11"
          aria-describedby={`${idPrefix}-from-name-help`}
        />
        <p id={`${idPrefix}-from-name-help`} className="text-xs text-muted-foreground">
          {t("emailSuper.field.from_name_help")}
        </p>
      </Field>
    );
  }

  async function run(action: () => Promise<EmailActionResult>, afterOk?: () => void) {
    setBusy(true);
    try {
      const result = await action();
      if (result.ok && afterOk) afterOk();
      return result;
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft(verifyAfter: boolean) {
    const result = await run(() => props.onSave(draft), resetFields);
    if (!result.ok) return;
    if (verifyAfter) await run(props.onVerify);
  }

  async function copyEndpoint() {
    if (!props.receivingUrl) return;
    try {
      await navigator.clipboard.writeText(props.receivingUrl);
      toast.success(t("emailSuper.receiving.copied"));
    } catch {
      toast.error(t("emailSuper.receiving.copy_failed"));
    }
  }

  const groupLabel =
    kind === "smtp_send"
      ? t("emailSuper.setup.smtp_connection")
      : kind === "resend_send"
        ? t("emailSuper.setup.resend_connection")
        : t("emailSuper.setup.receiving_connection");
  const activateReasonVisible = !props.active && !canActivate;

  return (
    <section
      aria-label={props.title}
      className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-field)]/40 p-4"
    >
      <header className="flex min-w-0 items-center justify-between gap-3">
        <h3 className="sr-only">{props.title}</h3>
        <p className="min-w-0 truncate text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          {groupLabel}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("emailSuper.setup.close")}
          className="-mr-2 size-11 shrink-0 md:size-9"
          onClick={props.onClose}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      </header>

      <form
        key={generation}
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void saveDraft(false);
        }}
      >
        {kind === "resend_receiving" && props.receivingUrl ? (
          <div className="min-w-0 space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
              {t("emailSuper.receiving.url_label")}
            </p>
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
              <code className="min-w-0 flex-1 break-all rounded-xl bg-card px-3 py-2 text-sm">{props.receivingUrl}</code>
              <Button type="button" variant="outline" className={cn(EMAIL_BUTTON, "shrink-0")} onClick={copyEndpoint}>
                {t("emailSuper.receiving.copy")}
              </Button>
            </div>
          </div>
        ) : null}

        {kind === "resend_send" ? (
          <>
            <Field>
              <FieldLabel htmlFor={`${idPrefix}-from`}>{t("emailSuper.field.from_address")}</FieldLabel>
              <Input
                id={`${idPrefix}-from`}
                type="email"
                inputMode="email"
                autoComplete="off"
                value={draft.fromEmail}
                disabled={busy}
                onChange={(event) => setDraft({ ...draft, fromEmail: event.target.value })}
                className="min-h-11"
              />
            </Field>
            {fromNameField()}
            <Field>
              <FieldLabel htmlFor={`${idPrefix}-keys`}>{t("emailSuper.setup.api_keys")}</FieldLabel>
              <Textarea
                id={`${idPrefix}-keys`}
                rows={3}
                spellCheck={false}
                autoComplete="off"
                placeholder={t("emailSuper.setup.api_keys_placeholder")}
                value={apiKeysText}
                disabled={busy || removingKeys}
                onChange={(event) => {
                  const text = event.target.value;
                  setApiKeysText(text);
                  setRemovingKeys(false);
                  setDraft({ ...draft, apiKey: text.trim() ? { action: "replace", value: text } : { action: "keep" } });
                }}
                className="min-h-24 font-mono text-sm"
              />
              <p className="text-xs text-muted-foreground">
                {storedKeys > 0
                  ? t("emailSuper.setup.api_keys_saved", { count: storedKeys })
                  : t("emailSuper.setup.api_keys_help")}
              </p>
              {removingKeys ? (
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted-foreground">{t("emailSuper.setup.api_keys_will_remove")}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    className={EMAIL_BUTTON}
                    disabled={busy}
                    onClick={() => {
                      setRemovingKeys(false);
                      setDraft({ ...draft, apiKey: { action: "keep" } });
                    }}
                  >
                    {t("emailSuper.secret.undo")}
                  </Button>
                </div>
              ) : storedKeys > 0 ? (
                <Button
                  type="button"
                  variant="destructive"
                  className={cn(EMAIL_BUTTON, "w-full sm:w-auto")}
                  disabled={busy}
                  onClick={() => {
                    setApiKeysText("");
                    setRemovingKeys(true);
                    setDraft({ ...draft, apiKey: { action: "remove" } });
                  }}
                >
                  {t("emailSuper.setup.api_keys_remove")}
                </Button>
              ) : null}
            </Field>
            <SecretField
              id={`${idPrefix}-send-webhook`}
              label={t("emailSuper.field.send_webhook_secret")}
              stored={flags?.hasSendWebhookSecret ?? false}
              disabled={busy}
              onChange={(change) => setDraft({ ...draft, sendWebhookSecret: change })}
            />
          </>
        ) : null}

        {kind === "smtp_send" ? (
          <>
            {/* Sender */}
            <div className="grid min-w-0 gap-2">
              <Field>
                <FieldLabel htmlFor={`${idPrefix}-from`}>{t("emailSuper.field.from_address")}</FieldLabel>
                <Input
                  id={`${idPrefix}-from`}
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  value={draft.fromEmail}
                  disabled={busy}
                  onChange={(event) => setDraft({ ...draft, fromEmail: event.target.value })}
                  className="min-h-11"
                />
              </Field>
              {fromNameField()}
            </div>

            {/* Server: host full width, then port and TLS on one row */}
            <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-end">
              <Field className="min-w-0 md:flex-1">
                <FieldLabel htmlFor={`${idPrefix}-host`}>{t("emailSuper.field.smtp_host")}</FieldLabel>
                <Input
                  id={`${idPrefix}-host`}
                  autoComplete="off"
                  value={draft.smtp.host}
                  disabled={busy}
                  onChange={(event) => setDraft({ ...draft, smtp: { ...draft.smtp, host: event.target.value } })}
                  className="min-h-11"
                />
              </Field>
              <div className="flex min-w-0 items-end gap-3">
                <Field className="w-28 shrink-0">
                  <FieldLabel htmlFor={`${idPrefix}-port`}>{t("emailSuper.field.smtp_port")}</FieldLabel>
                  <Input
                    id={`${idPrefix}-port`}
                    inputMode="numeric"
                    autoComplete="off"
                    value={draft.smtp.port}
                    disabled={busy}
                    onChange={(event) =>
                      setDraft({ ...draft, smtp: { ...draft.smtp, port: digitsOnly(event.target.value) } })
                    }
                    className="min-h-11"
                  />
                </Field>
                <label className="flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap text-sm">
                  <Checkbox
                    checked={draft.smtp.secure}
                    disabled={busy}
                    onCheckedChange={(checked) =>
                      setDraft({ ...draft, smtp: { ...draft.smtp, secure: checked === true } })
                    }
                  />
                  {t("emailSuper.field.tls")}
                </label>
              </div>
            </div>

            {/* Sign-in: username and password side by side from md */}
            <div className="grid min-w-0 gap-2 md:grid-cols-2 md:gap-x-4">
              <Field>
                <FieldLabel htmlFor={`${idPrefix}-username`}>{t("emailSuper.field.smtp_username")}</FieldLabel>
                <Input
                  id={`${idPrefix}-username`}
                  autoComplete="off"
                  value={draft.smtp.username}
                  disabled={busy}
                  onChange={(event) => setDraft({ ...draft, smtp: { ...draft.smtp, username: event.target.value } })}
                  className="min-h-11"
                />
              </Field>
              <SecretField
                id={`${idPrefix}-password`}
                label={t("emailSuper.field.smtp_password")}
                stored={flags?.hasSmtpPassword ?? false}
                disabled={busy}
                onChange={(change) => setDraft({ ...draft, smtp: { ...draft.smtp, password: change } })}
              />
            </div>
          </>
        ) : null}

        {kind === "resend_receiving" ? (
          <div className="grid min-w-0 gap-4">
            <SecretField
              id={`${idPrefix}-api-key`}
              label={t("emailSuper.field.resend_receiving_key")}
              stored={flags?.hasApiKeys ?? false}
              disabled={busy}
              onChange={(change) => setDraft({ ...draft, apiKey: change })}
            />
            <SecretField
              id={`${idPrefix}-receive-webhook`}
              label={t("emailSuper.field.receiving_webhook_secret")}
              stored={flags?.hasWebhookSecret ?? false}
              disabled={busy}
              onChange={(change) => setDraft({ ...draft, webhookSecret: change })}
            />
          </div>
        ) : null}

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-[var(--color-border-subtle)] pt-4">
          <Button
            type="button"
            variant="ghost"
            className={cn(EMAIL_BUTTON, "min-w-0")}
            disabled={busy}
            onClick={props.onClose}
          >
            {t("emailSuper.common.cancel")}
          </Button>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            <Button type="submit" variant="outline" className={EMAIL_BUTTON} disabled={busy}>
              {t("emailSuper.common.save_draft")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={EMAIL_BUTTON}
              disabled={busy}
              onClick={() => void saveDraft(true)}
            >
              {t("emailSuper.setup.save_verify")}
            </Button>
            {props.active && props.onPause ? (
              <Button type="button" variant="outline" className={EMAIL_BUTTON} disabled={busy} onClick={props.onPause}>
                {t("emailSuper.common.pause")}
              </Button>
            ) : (
              <Button
                type="button"
                className={EMAIL_BUTTON}
                disabled={busy || !canActivate}
                aria-describedby={canActivate ? undefined : `${idPrefix}-activate-reason`}
                onClick={() => void run(props.onActivate)}
              >
                {t("emailSuper.common.activate")}
              </Button>
            )}
            {props.footerExtra}
          </div>
          {activateReasonVisible ? (
            <p id={`${idPrefix}-activate-reason`} className="basis-full text-xs text-muted-foreground sm:text-right">
              {t("emailSuper.setup.activate_reason")}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}
