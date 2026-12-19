"use client";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FIELD_INPUT, FIELD_LABEL, TOUCH_BUTTON, useTr } from "./org-primitives";
import type { DeliveryBlockMode } from "./delivery-flow";

/** Text-style action for "Wrong inbox?" and "Keep current inbox". 44px on phones, compact on desktop. */
export const LINK_BUTTON = "h-auto min-h-11 min-w-0 justify-start px-0 text-sm font-medium underline underline-offset-4 md:min-h-8";

type Props = {
  readOnly: boolean;
  mode: DeliveryBlockMode;
  /** The inbox in the field (a draft outside check mode). */
  inbox: string;
  /** Field-level problem with the inbox in the field, or null. */
  inboxError: string | null;
  onInboxChange: (value: string) => void;
  onKeepCurrent: () => void;
  /** Enter mode only: the inbox is the From email, so the code goes there and no field is shown. */
  inboxFromSender?: boolean;
};

/**
 * The inbox part of the delivery block. Check mode renders nothing here (the Change action
 * is in the card header). Enter and change modes show the field, except when the inbox is
 * the From email. Keep current inbox returns to check mode without saving anything.
 */
export function WrongInboxPanel({
  readOnly,
  mode,
  inbox,
  inboxError,
  onInboxChange,
  onKeepCurrent,
  inboxFromSender = false,
}: Props) {
  const t = useTr();

  // Check mode shows no inbox row: the "Change" action sits in the delivery card header.
  if (mode === "check") return null;

  if (mode === "enterInbox" && inboxFromSender) {
    return (
      <div className="min-w-0 space-y-2">
        <p className="text-sm break-words text-muted-foreground [overflow-wrap:anywhere]">
          {t("emailOrg.delivery.willSendTo", { inbox: inbox.trim() })}
        </p>
        {/* No inbox field in this mode, so a problem with the From email is shown here. */}
        {inboxError ? <p className="text-xs break-words text-destructive">{inboxError}</p> : null}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-2">
      {mode === "change" ? <p className="text-sm text-muted-foreground">{t("emailOrg.delivery.changeHint")}</p> : null}
      <Field className="gap-1.5">
        <FieldLabel className={FIELD_LABEL} htmlFor="email-delivery-inbox">
          {t("emailOrg.delivery.inbox")}
        </FieldLabel>
        <Input
          id="email-delivery-inbox"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={inbox}
          disabled={readOnly}
          aria-invalid={inboxError ? true : undefined}
          onChange={(e) => onInboxChange(e.target.value)}
          className={FIELD_INPUT}
        />
        {inboxError ? (
          <span role="alert" className="text-xs break-words text-destructive">
            {inboxError}
          </span>
        ) : mode === "draft" ? (
          <span className="text-xs text-muted-foreground">{t("emailOrg.delivery.inboxHelp")}</span>
        ) : null}
      </Field>
      {mode === "change" && !readOnly ? (
        <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={onKeepCurrent}>
          {t("emailOrg.delivery.keepInbox")}
        </Button>
      ) : null}
    </div>
  );
}
