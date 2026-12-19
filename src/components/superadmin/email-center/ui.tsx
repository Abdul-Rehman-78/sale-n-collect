"use client";

import { useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/language-provider";
import { EMAIL_DIALOG_CLOSE_BUTTON, EmailSectionCard, EmailStatusBadge, healthToneFor } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ConnectionHealth } from "@/lib/email-center/contracts";
import type { MessageKey } from "@/lib/i18n/message-keys";
import type { TFunction } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import { healthLabelKey } from "./health-view";
import type { SecretChange } from "./secret-changes";
import type { EmailActionCode, EmailActionResult } from "./view-types";

/** Dialogs are full screen below md and centred from md up. */
export const EMAIL_FULLSCREEN_DIALOG =
  "max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none sm:max-w-md";

/** Touch-safe action button: 44px tall below md. */
export const EMAIL_BUTTON = "min-h-11 md:min-h-9";

/** Section card with the shared email look. `action` sits at the end of the header row. */
export function SectionCard({
  title,
  description,
  action,
  badge,
  children,
  id,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  badge?: ReactNode;
  children?: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <EmailSectionCard id={id} title={title} description={description} action={action} badge={badge} className={className}>
      {children}
    </EmailSectionCard>
  );
}

/** Health badge for one route or organization, labelled from the health state. */
export function HealthBadge({ health }: { health: ConnectionHealth }) {
  const { t } = useI18n();
  return <EmailStatusBadge tone={healthToneFor(health)} label={t(healthLabelKey(health))} />;
}

/** Maps a server action code to its copy. Unknown codes fall back to the generic failure. */
export function errorKeyFor(code: EmailActionCode): MessageKey {
  switch (code) {
    case "invalid_input":
      return "emailSuper.error.invalid_input";
    case "not_ready":
      return "emailSuper.error.not_ready";
    case "replace_required":
      return "emailSuper.error.replace_required";
    case "reason_required":
      return "emailSuper.error.reason_required";
    case "not_active":
      return "emailSuper.error.not_active";
    case "not_found":
      return "emailSuper.error.not_found";
    case "invalid_transition":
      return "emailSuper.error.invalid_transition";
    case "config_required":
      return "emailSuper.error.config_required";
    // Callers that show this code pass { max } (see mailbox-setup-panel.tsx); toastResult does not.
    case "mailbox_limit":
      return "emailSuper.mailbox.limit";
    case "failed":
      return "emailSuper.error.failed";
  }
}

/** Shows a toast for an action result. Returns true on success. */
export function toastResult(t: TFunction, result: EmailActionResult, successKey: MessageKey): boolean {
  if (result.ok) {
    if (result.status === "waiting" && result.message) {
      toast.message(result.message);
    } else {
      toast.success(t(successKey));
    }
    return true;
  }
  toast.error(t(errorKeyFor(result.code)));
  return false;
}

/**
 * One secret, with a show and hide toggle. Blank keeps the stored value, typing
 * replaces it, and Remove clears it on save (Undo puts it back to keep).
 */
export function SecretField({
  id,
  label,
  stored,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  stored: boolean;
  disabled?: boolean;
  onChange: (change: SecretChange) => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [reveal, setReveal] = useState(false);
  const [removing, setRemoving] = useState(false);

  function edit(next: string) {
    setValue(next);
    setRemoving(false);
    onChange(next.trim() ? { action: "replace", value: next } : { action: "keep" });
  }

  function remove() {
    setValue("");
    setRemoving(true);
    onChange({ action: "remove" });
  }

  function undo() {
    setRemoving(false);
    onChange({ action: "keep" });
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
        </label>
        <span className="text-xs text-muted-foreground">
          {stored ? t("emailSuper.secret.saved") : t("emailSuper.secret.not_saved")}
        </span>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <Input
          id={id}
          type={reveal ? "text" : "password"}
          autoComplete="off"
          value={value}
          disabled={disabled || removing}
          placeholder={stored && !removing ? t("emailSuper.secret.keep_placeholder") : undefined}
          onChange={(event) => edit(event.target.value)}
          className="min-h-11 min-w-0 flex-1"
        />
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label={reveal ? t("emailSuper.secret.hide") : t("emailSuper.secret.show")}
          aria-pressed={reveal}
          onClick={() => setReveal((current) => !current)}
          className="size-11 shrink-0 p-0 md:size-9"
        >
          {reveal ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
        </Button>
      </div>
      {removing ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("emailSuper.secret.will_remove")}</span>
          <Button type="button" variant="ghost" className={EMAIL_BUTTON} disabled={disabled} onClick={undo}>
            {t("emailSuper.secret.undo")}
          </Button>
        </div>
      ) : stored ? (
        <Button
          type="button"
          variant="destructive"
          className={cn(EMAIL_BUTTON, "w-full sm:w-auto")}
          disabled={disabled}
          onClick={remove}
        >
          {t("emailSuper.secret.remove")}
        </Button>
      ) : null}
    </div>
  );
}

/** One text value in a single-field dialog: a reason, a recipient address, etc. */
export function PromptDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  inputType = "text",
  confirmLabel,
  confirmVariant = "default",
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  label: string;
  inputType?: "text" | "email" | "textarea";
  confirmLabel: string;
  confirmVariant?: "default" | "destructive";
  pending?: boolean;
  onSubmit: (value: string) => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const trimmed = value.trim();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setValue("");
        onOpenChange(next);
      }}
    >
      <DialogContent
        className={EMAIL_FULLSCREEN_DIALOG}
        showCloseButton={!pending}
        closeButtonClassName={EMAIL_DIALOG_CLOSE_BUTTON}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form
          className="flex min-w-0 flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!trimmed || pending) return;
            void onSubmit(trimmed);
          }}
        >
          <Field>
            <FieldLabel htmlFor="prompt-dialog-value">{label}</FieldLabel>
            {inputType === "textarea" ? (
              <Textarea
                id="prompt-dialog-value"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                rows={3}
                disabled={pending}
                required
              />
            ) : (
              <Input
                id="prompt-dialog-value"
                type={inputType}
                inputMode={inputType === "email" ? "email" : undefined}
                autoComplete="off"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                disabled={pending}
                required
                className="min-h-11"
              />
            )}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" className={EMAIL_BUTTON} disabled={pending} onClick={() => onOpenChange(false)}>
              {t("emailSuper.common.cancel")}
            </Button>
            <Button type="submit" variant={confirmVariant} className={EMAIL_BUTTON} disabled={pending || !trimmed}>
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Caps label above a read-only value (for example "Manual sync lookback"). */
export function FieldReadout({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <div className="min-w-0 break-words text-sm text-foreground">{children}</div>
    </div>
  );
}
