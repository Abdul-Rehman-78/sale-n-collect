"use client";

import { useId } from "react";
import { EmailProviderTile } from "@/components/email-center/ui";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  SMTP_PRESETS,
  applySmtpPortChange,
  portForcesTls,
  presetToFormValues,
  type SmtpPresetId,
} from "@/lib/email-center/smtp-presets";
import { cn } from "@/lib/utils";

import { FIELD_INPUT, FIELD_LABEL, SecretField, useTr, type SecretMode } from "./org-primitives";
import { SMTP_PRESET_COPY_KEYS } from "./smtp-preset-copy";

export type SmtpFormValues = {
  host: string;
  port: string;
  secure: boolean;
  username: string;
  passwordMode: SecretMode;
  password: string;
};

export type SmtpSetupProps = {
  readOnly: boolean;
  values: SmtpFormValues;
  onChange: (patch: Partial<SmtpFormValues>) => void;
  /**
   * Show the provider logos (Hostinger, GoDaddy, Outlook). Hidden when the dialog already names a
   * provider. Custom is the form without a logo picked.
   */
  showPresets?: boolean;
  /** The logo the user picked. Null until a choice is made, so no logo is highlighted by default. */
  selectedPresetId?: SmtpPresetId | null;
  onPresetPick?: (id: SmtpPresetId) => void;
  /** False when no saved password exists to keep (a new setup), so Keep current is not offered. */
  keepAvailable?: boolean;
};

/**
 * SMTP send form, laid out like the custom mailbox form. A provider logo fills host, port and TLS.
 * Port 465 turns TLS on and locks it on. Saving and verifying belong to the dialog footer.
 */
export function SmtpSetup({
  readOnly,
  values,
  onChange,
  showPresets = true,
  selectedPresetId = null,
  onPresetPick,
  keepAvailable = true,
}: SmtpSetupProps) {
  const t = useTr();
  const baseId = useId();
  const tlsLocked = portForcesTls(values.port);

  return (
    <div className="grid min-w-0 gap-3">
      {showPresets ? (
        <div role="group" aria-label={t("emailOrg.smtp.presets.label")} className="grid min-w-0 grid-cols-4 gap-2">
          {SMTP_PRESETS.map((preset) => {
            const selected = selectedPresetId === preset.id;
            const name = t(SMTP_PRESET_COPY_KEYS[preset.id].label);
            return (
              <button
                key={preset.id}
                type="button"
                aria-label={name}
                aria-pressed={selected}
                title={name}
                disabled={readOnly}
                onClick={() => {
                  onChange(presetToFormValues(preset));
                  onPresetPick?.(preset.id);
                }}
                className={cn(
                  "flex min-h-16 min-w-0 items-center justify-center rounded-xl border px-3 transition-colors disabled:opacity-60",
                  selected
                    ? "border-[var(--color-forest)] bg-[var(--color-field)] ring-1 ring-[var(--color-forest)]"
                    : "border-border bg-card hover:bg-[var(--color-field)]",
                )}
              >
                <EmailProviderTile provider={preset.provider} decorative />
              </button>
            );
          })}
        </div>
      ) : null}

      <Field className="gap-1.5">
        <FieldLabel htmlFor={`${baseId}-host`} className={FIELD_LABEL}>{t("emailOrg.route.smtp.host")}</FieldLabel>
        <Input id={`${baseId}-host`} value={values.host} disabled={readOnly} onChange={(e) => onChange({ host: e.target.value })} className={FIELD_INPUT} />
      </Field>

      <div className="flex min-w-0 flex-wrap items-end gap-x-5 gap-y-3">
        <Field className="w-32 min-w-0 gap-1.5">
          <FieldLabel htmlFor={`${baseId}-port`} className={FIELD_LABEL}>{t("emailOrg.route.smtp.port")}</FieldLabel>
          <Input
            id={`${baseId}-port`}
            value={values.port}
            inputMode="numeric"
            disabled={readOnly}
            onChange={(e) => onChange(applySmtpPortChange(values, e.target.value))}
            className={FIELD_INPUT}
          />
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={values.secure}
            disabled={readOnly || tlsLocked}
            onChange={(e) => onChange({ secure: e.target.checked })}
            className="size-4 accent-[var(--color-forest)]"
          />
          {t("emailOrg.route.smtp.secure")}
        </label>
      </div>
      {tlsLocked ? <p className="-mt-2 text-xs text-muted-foreground">{t("emailOrg.smtp.tlsLocked")}</p> : null}

      <Field className="gap-1.5">
        <FieldLabel htmlFor={`${baseId}-username`} className={FIELD_LABEL}>{t("emailOrg.route.smtp.username")}</FieldLabel>
        <Input id={`${baseId}-username`} value={values.username} disabled={readOnly} onChange={(e) => onChange({ username: e.target.value })} className={FIELD_INPUT} />
      </Field>
      <div className="min-w-0">
        <SecretField
          id="email-route-password"
          label={t("emailOrg.route.smtp.password")}
          mode={values.passwordMode}
          onModeChange={(passwordMode) => onChange({ passwordMode })}
          value={values.password}
          onValueChange={(password) => onChange({ password })}
          placeholder={t("emailOrg.route.smtp.password")}
          disabled={readOnly}
          storedLabel={t("emailOrg.common.usingStoredPassword")}
          keepAvailable={keepAvailable}
        />
      </div>
    </div>
  );
}
