"use client";

import { useMemo, useState, useTransition } from "react";
import { saveQuotaDefaultsAction } from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  EMAIL_QUOTA_RESERVE_MAX,
  EMAIL_QUOTA_RESERVE_MIN,
  validateEmailQuotaDefaults,
  type EmailQuotaDefaults,
} from "./quota-defaults";
import { EMAIL_BUTTON, SectionCard, toastResult } from "./ui";

type LimitDraft = { value: string; unlimited: boolean };

function limitDraft(value: number | null): LimitDraft {
  return value === null ? { value: "", unlimited: true } : { value: String(value), unlimited: false };
}

/** Editable platform defaults. Limits are whole numbers of at least 1, or unlimited. The reserve is 0 to 90. */
export function PlatformQuotaDefaultsForm({ defaults }: { defaults: EmailQuotaDefaults }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [manual, setManual] = useState<LimitDraft>(() => limitDraft(defaults.manualLimit));
  const [automation, setAutomation] = useState<LimitDraft>(() => limitDraft(defaults.automationLimit));
  const [reserve, setReserve] = useState(String(defaults.providerReservePercent));

  const built = useMemo(() => {
    const toLimit = (draft: LimitDraft) => (draft.unlimited ? null : Number(draft.value));
    return validateEmailQuotaDefaults({
      manualLimit: toLimit(manual),
      automationLimit: toLimit(automation),
      providerReservePercent: reserve.trim() === "" ? Number.NaN : Number(reserve),
    });
  }, [manual, automation, reserve]);

  function save() {
    if (!built.ok) return;
    startTransition(async () => {
      const result = await saveQuotaDefaultsAction(built.value);
      toastResult(t, result, "emailSuper.quota.saved");
      router.refresh();
    });
  }

  const reserveError = !built.ok && built.errors.includes("reserve_out_of_range");
  const manualError = !built.ok && built.errors.includes("manual_limit_invalid");
  const automationError = !built.ok && built.errors.includes("automation_limit_invalid");

  return (
    <SectionCard title={t("emailSuper.quota.defaults_title")}>
      <form
        className="flex min-w-0 flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="grid min-w-0 gap-5 sm:grid-cols-2">
          <LimitField
            id="quota-default-manual"
            label={t("emailSuper.quota.manual_limit")}
            draft={manual}
            onChange={setManual}
            disabled={pending}
            invalid={manualError}
            unlimitedLabel={t("emailSuper.quota.unlimited")}
            errorLabel={t("emailSuper.quota.limit_error")}
          />
          <LimitField
            id="quota-default-automation"
            label={t("emailSuper.quota.automation_limit")}
            draft={automation}
            onChange={setAutomation}
            disabled={pending}
            invalid={automationError}
            unlimitedLabel={t("emailSuper.quota.unlimited")}
            errorLabel={t("emailSuper.quota.limit_error")}
          />
        </div>

        <Field>
          <FieldLabel htmlFor="quota-default-reserve">{t("emailSuper.quota.reserve")}</FieldLabel>
          <Input
            id="quota-default-reserve"
            inputMode="numeric"
            value={reserve}
            disabled={pending}
            aria-invalid={reserveError || undefined}
            onChange={(event) => setReserve(event.target.value.replace(/[^0-9-]/g, ""))}
            className="min-h-11 max-w-xs"
          />
          {reserveError ? (
            <FieldDescription>
              {t("emailSuper.quota.reserve_error", { min: EMAIL_QUOTA_RESERVE_MIN, max: EMAIL_QUOTA_RESERVE_MAX })}
            </FieldDescription>
          ) : null}
        </Field>

        <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
          <Button type="submit" className={EMAIL_BUTTON} disabled={pending || !built.ok}>
            {t("emailSuper.common.save")}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function LimitField({
  id,
  label,
  draft,
  onChange,
  disabled,
  invalid,
  unlimitedLabel,
  errorLabel,
}: {
  id: string;
  label: string;
  draft: LimitDraft;
  onChange: (next: LimitDraft) => void;
  disabled: boolean;
  invalid: boolean;
  unlimitedLabel: string;
  errorLabel: string;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Field>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Input
          id={id}
          inputMode="numeric"
          value={draft.value}
          disabled={disabled || draft.unlimited}
          aria-invalid={invalid || undefined}
          onChange={(event) => onChange({ ...draft, value: event.target.value.replace(/[^0-9]/g, "") })}
          className="min-h-11"
        />
      </Field>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <Checkbox
          checked={draft.unlimited}
          disabled={disabled}
          onCheckedChange={(checked) => onChange({ value: checked === true ? "" : draft.value, unlimited: checked === true })}
        />
        {unlimitedLabel}
      </label>
      {invalid ? <p className="text-xs text-destructive">{errorLabel}</p> : null}
    </div>
  );
}
