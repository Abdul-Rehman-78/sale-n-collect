"use client";

import { useState } from "react";

import { EMAIL_DIALOG_CLOSE_BUTTON } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { FIELD_INPUT, FIELD_LABEL, InlineNotice, TOUCH_BUTTON, useTr } from "./org-primitives";
import { PAUSE_REASON_MAX, pauseReasonError } from "./view-model";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Optional. Omit to show only the title and the reason field. */
  description?: string;
  /** Runs the pause with the trimmed reason. Resolves when done so the dialog can close. */
  onConfirm: (reason: string) => Promise<void>;
};

/** Turning a route off needs a reason (the server requires 1 to 200 characters). */
export function PauseRouteDialog({ open, onOpenChange, title, description, onConfirm }: Props) {
  const t = useTr();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    const problem = pauseReasonError(reason);
    if (problem) {
      setError(t(problem));
      return;
    }
    setBusy(true);
    try {
      await onConfirm(reason.trim());
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-md:inset-0 max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:overflow-y-auto max-md:rounded-none sm:max-w-md"
        closeButtonClassName={EMAIL_DIALOG_CLOSE_BUTTON}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <Field className="min-w-0 gap-1.5">
          <FieldLabel className={FIELD_LABEL}>{t("emailOrg.pause.reason")}</FieldLabel>
          <Input
            value={reason}
            maxLength={PAUSE_REASON_MAX}
            onChange={(event) => setReason(event.target.value)}
            className={FIELD_INPUT}
          />
          <span className="text-xs text-muted-foreground">{t("emailOrg.pause.reasonHelp")}</span>
        </Field>
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={() => onOpenChange(false)}>
            {t("emailOrg.common.cancel")}
          </Button>
          <Button type="button" variant="destructive" className={TOUCH_BUTTON} disabled={busy} onClick={confirm}>
            {t("emailOrg.pause.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
