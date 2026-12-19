"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { createCompanyMailboxAction, verifyCompanyConnectionAction } from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CUSTOM_IMAP_MAILBOX_LIMIT, atMailboxLimit } from "@/lib/email-center/mailbox-limit";
import { imapPresetToFormValues, type ImapPreset } from "@/lib/email-center/imap-presets";
import { digitsOnly } from "./route-setup-panel";
import { EMAIL_BUTTON, SecretField, toastResult } from "./ui";
import type { SecretChange } from "./secret-changes";

const DEFAULT_IMAP_PORT = "993";

/**
 * Custom mailbox setup (IMAP). Opened inline from the company's receive channels. Save
 * and verify adds the mailbox through the connection service, then verifies it.
 */
export function CustomMailboxSetupPanel({
  tenantId,
  idPrefix,
  mailboxCount,
  onClose,
  preset,
}: {
  tenantId: string;
  idPrefix: string;
  /** Custom mailboxes the company already has. At the limit the form cannot be saved. */
  mailboxCount: number;
  onClose: () => void;
  /** IMAP provider preset that pre-fills host, port and TLS. Undefined keeps the blank defaults. */
  preset?: ImapPreset;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const presetValues = preset ? imapPresetToFormValues(preset) : null;
  const [host, setHost] = useState(presetValues?.host ?? "");
  const [port, setPort] = useState(presetValues?.port ?? DEFAULT_IMAP_PORT);
  const [secure, setSecure] = useState(presetValues ? presetValues.secure : true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const atLimit = atMailboxLimit(mailboxCount);
  const limitText = t("emailSuper.mailbox.limit", { max: CUSTOM_IMAP_MAILBOX_LIMIT });

  async function saveAndVerify() {
    setError(null);
    if (atLimit) {
      setError(limitText);
      return;
    }
    if (!host.trim() || !username.trim() || !password) {
      setError(t("emailSuper.mailbox.required"));
      return;
    }
    setBusy(true);
    try {
      const created = await createCompanyMailboxAction(tenantId, {
        host: host.trim(),
        port: Number(port),
        secure,
        username: username.trim(),
        password,
      });
      if (!created.ok) {
        // The limit uses the organization's copy; any other refusal shows the server message.
        const message = created.code === "mailbox_limit" ? limitText : created.message || t("emailSuper.error.failed");
        setError(message);
        toast.error(message);
        return;
      }
      const verified = await verifyCompanyConnectionAction(tenantId, created.connectionKey);
      toastResult(t, verified, "emailSuper.company.verified");
      onClose();
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  return (
    <section
      aria-label={t("emailSuper.mailbox.title")}
      className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-field)]/40 p-4"
    >
      <header className="flex min-w-0 items-center justify-between gap-3">
        <h3 className="min-w-0 truncate text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          {t("emailSuper.mailbox.title")}
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("emailSuper.setup.close")}
          className="-mr-2 size-11 shrink-0 md:size-9"
          onClick={onClose}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      </header>

      <form
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void saveAndVerify();
        }}
      >
        {/* Server: host full width, then port and TLS on one row */}
        <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-end">
          <Field className="min-w-0 md:flex-1">
            <FieldLabel htmlFor={`${idPrefix}-host`}>{t("emailSuper.mailbox.host")}</FieldLabel>
            <Input
              id={`${idPrefix}-host`}
              autoComplete="off"
              value={host}
              disabled={busy}
              onChange={(event) => setHost(event.target.value)}
              className="min-h-11"
            />
          </Field>
          <div className="flex min-w-0 items-end gap-3">
            <Field className="w-28 shrink-0">
              <FieldLabel htmlFor={`${idPrefix}-port`}>{t("emailSuper.mailbox.port")}</FieldLabel>
              <Input
                id={`${idPrefix}-port`}
                inputMode="numeric"
                autoComplete="off"
                value={port}
                disabled={busy}
                onChange={(event) => setPort(digitsOnly(event.target.value))}
                className="min-h-11"
              />
            </Field>
            <label className="flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap text-sm">
              <Checkbox checked={secure} disabled={busy} onCheckedChange={(checked) => setSecure(checked === true)} />
              {t("emailSuper.field.tls")}
            </label>
          </div>
        </div>

        {/* Sign-in: username and password side by side from md */}
        <div className="grid min-w-0 gap-2 md:grid-cols-2 md:gap-x-4">
          <Field>
            <FieldLabel htmlFor={`${idPrefix}-username`}>{t("emailSuper.mailbox.username")}</FieldLabel>
            <Input
              id={`${idPrefix}-username`}
              autoComplete="off"
              value={username}
              disabled={busy}
              onChange={(event) => setUsername(event.target.value)}
              className="min-h-11"
            />
          </Field>
          <SecretField
            id={`${idPrefix}-password`}
            label={t("emailSuper.mailbox.password")}
            stored={false}
            disabled={busy}
            onChange={(change: SecretChange) => setPassword(change.action === "replace" ? change.value : "")}
          />
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex min-w-0 flex-col gap-2 border-t border-[var(--color-border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            className={cn(EMAIL_BUTTON, "order-last w-full sm:order-none sm:w-auto")}
            disabled={busy}
            onClick={onClose}
          >
            {t("emailSuper.common.cancel")}
          </Button>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:justify-end">
            <Button type="submit" variant="outline" className={cn(EMAIL_BUTTON, "w-full sm:w-auto")} disabled={busy}>
              {t("emailSuper.setup.save_verify")}
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
