"use client";

import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { saveCompanyQuotaPolicyAction } from "@/actions/email-center/superadmin";
import { useI18n } from "@/components/language-provider";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { EmailSegmentedControl } from "@/components/email-center/ui";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErpDropdown } from "@/components/ui/dropdown-01";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { LimitMode, PoolMode, QuotaMode } from "@/lib/email-center/quota/policy";
import type { MessageKey } from "@/lib/i18n/message-keys";
import {
  applyMergedLimitChoice,
  buildQuotaPatch,
  formFromPolicy,
  isQuotaFormDirty,
  mergedLimitChoiceFor,
  mergedLimitPreview,
  previewLaneLimit,
  previewPooledLimit,
  QUOTA_FORM_RESERVE_MAX,
  switchPoolMode,
  timezoneSuggestions,
  validateQuotaForm,
  type MergedLimitChoice,
  type QuotaFormError,
  type QuotaFormState,
  type QuotaPolicyView,
} from "@/components/superadmin/email-center/quota-form";
import type { EmailQuotaDefaults } from "@/components/superadmin/email-center/quota-defaults";
import type { QuotaUsageView } from "@/components/superadmin/email-center/view-types";
import { EMAIL_BUTTON, EMAIL_FULLSCREEN_DIALOG, toastResult } from "@/components/superadmin/email-center/ui";
import { LimitsDirtyBar } from "@/components/superadmin/email-center/limits-dirty-bar";
import { EmailAllowanceUsageBody } from "@/components/superadmin/SuperadminEmailAllowanceCard";
import { cn } from "@/lib/utils";

const MODE_OPTIONS: { value: QuotaMode; label: MessageKey; help: MessageKey }[] = [
  { value: "off", label: "emailSuper.quota.mode.off", help: "emailSuper.quota.mode.off_help" },
  { value: "observe", label: "emailSuper.quota.mode.observe", help: "emailSuper.quota.mode.observe_help" },
  { value: "enforce", label: "emailSuper.quota.mode.enforce", help: "emailSuper.quota.mode.enforce_help" },
];

const POOL_OPTIONS: { value: PoolMode; label: MessageKey; help: MessageKey }[] = [
  { value: "split", label: "emailSuper.limits.structure_separate", help: "emailSuper.limits.pool_split_help" },
  { value: "merged", label: "emailSuper.limits.structure_merged", help: "emailSuper.limits.pool_merged_help" },
];

const MERGED_OPTIONS: { value: MergedLimitChoice; label: MessageKey }[] = [
  { value: "plan_default", label: "emailSuper.limits.inherit" },
  { value: "custom", label: "emailSuper.limits.custom" },
  { value: "unlimited", label: "emailSuper.limits.unlimited" },
];

const LIMIT_OPTIONS: { value: LimitMode; label: MessageKey }[] = [
  { value: "inherit", label: "emailSuper.limits.inherit" },
  { value: "custom", label: "emailSuper.limits.custom" },
  { value: "unlimited", label: "emailSuper.limits.unlimited" },
];

const ERROR_KEY: Record<QuotaFormError, MessageKey> = {
  timezone_invalid: "emailSuper.limits.error.timezone",
  custom_limit_invalid: "emailSuper.limits.error.custom_limit",
  reserve_out_of_range: "emailSuper.limits.error.reserve",
};

type Confirm = "enforce" | "pool" | null;

/**
 * Edit email policy for one organization. It replaces the allowance card while open.
 * Layout: a usage rail on the left (stacked above on phones), then grouped policy cards:
 * Enforcement, Schedule, Daily limits, and Reserve. Edits stay local until the operator
 * reviews and saves from the bar at the bottom. Enforce and pool changes ask for
 * confirmation, and the pool confirmation shows the before and after limits.
 */
export function OrganizationsLimitsPanel({
  tenantId,
  policy,
  usage,
  platformDefaults,
  onClose,
}: {
  tenantId: string;
  policy: QuotaPolicyView;
  usage: QuotaUsageView;
  platformDefaults: EmailQuotaDefaults;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<QuotaFormState>(() => formFromPolicy(policy));
  const [confirm, setConfirm] = useState<Confirm>(null);
  /**
   * ConfirmDialog closes itself with onOpenChange(false) right after onConfirm. When the
   * enforce confirmation hands off to the pool confirmation, that close must not undo the hand-off.
   */
  const skipCloseRef = useRef(false);
  const timezones = useMemo(() => timezoneSuggestions(), []);

  const errors = validateQuotaForm(draft);
  const plan = buildQuotaPatch(policy, draft);
  const dirty = isQuotaFormDirty(policy, draft);
  const mergedChoice = mergedLimitChoiceFor(draft);
  const platformValues = { manual: platformDefaults.manualLimit, automation: platformDefaults.automationLimit };
  /** A merged-limit change moves today's pool cap, so it asks for the same confirmation as a pool change. */
  const mergedLimitChanged = draft.poolMode === "merged" && plan.patch.pooledLimitMode !== undefined;
  const impactChanged = plan.poolChanged || mergedLimitChanged;
  const changeCount = [
    plan.patch.mode !== undefined,
    plan.patch.timezone !== undefined,
    plan.patch.poolMode !== undefined,
    plan.patch.manualLimitMode !== undefined,
    plan.patch.automationLimitMode !== undefined,
    plan.patch.pooledLimitMode !== undefined,
    plan.patch.providerReservePercent !== undefined,
  ].filter(Boolean).length;
  const manualCommitted = usage.manual.used + usage.manual.reserved;
  const automationCommitted = usage.automation.used + usage.automation.reserved;
  const combinedUsed = manualCommitted + automationCommitted;
  const impact = mergedLimitPreview({ draft, platformDefaults: platformValues, combinedUsed });

  const beforeManual = previewLaneLimit(
    policy.manualLimitMode,
    policy.manualLimitValue,
    platformValues.manual,
    policy.providerReservePercent,
  );
  const beforeAutomation = previewLaneLimit(
    policy.automationLimitMode,
    policy.automationLimitValue,
    platformValues.automation,
    policy.providerReservePercent,
  );
  const afterManual = previewLaneLimit(
    draft.manualLimitMode,
    draft.manualLimitValue,
    platformValues.manual,
    draft.providerReservePercent,
  );
  const afterAutomation = previewLaneLimit(
    draft.automationLimitMode,
    draft.automationLimitValue,
    platformValues.automation,
    draft.providerReservePercent,
  );
  const beforePooled = previewPooledLimit(
    policy.pooledLimitMode,
    policy.pooledLimitValue,
    platformValues,
    policy.providerReservePercent,
  );
  const afterPooled = previewPooledLimit(
    draft.pooledLimitMode,
    draft.pooledLimitValue,
    platformValues,
    draft.providerReservePercent,
  );

  function update(next: Partial<QuotaFormState>) {
    setDraft((current) => ({ ...current, ...next }));
  }

  function discard() {
    setDraft(formFromPolicy(policy));
  }

  function save() {
    if (errors.length > 0 || !dirty) return;
    if (plan.enteringEnforce) {
      setConfirm("enforce");
      return;
    }
    if (impactChanged) {
      setConfirm("pool");
      return;
    }
    submit();
  }

  function confirmEnforce() {
    skipCloseRef.current = true;
    if (impactChanged) {
      setConfirm("pool");
    } else {
      setConfirm(null);
      submit();
    }
  }

  function closeConfirm(open: boolean) {
    if (open) return;
    if (skipCloseRef.current) {
      skipCloseRef.current = false;
      return;
    }
    setConfirm(null);
  }

  function cancelScheduled() {
    startTransition(async () => {
      const result = await saveCompanyQuotaPolicyAction(tenantId, { cancelPendingTimezone: true });
      toastResult(t, result, "emailSuper.limits.pending_cancelled");
      router.refresh();
    });
  }

  function submit() {
    startTransition(async () => {
      const result = await saveCompanyQuotaPolicyAction(tenantId, plan.patch);
      setConfirm(null);
      toastResult(t, result, "emailSuper.limits.saved");
      router.refresh();
    });
  }

  const pendingDate = policy.pendingTimezoneEffectiveAt
    ? new Date(policy.pendingTimezoneEffectiveAt).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: policy.timezone,
      })
    : "";

  const modeHelp = MODE_OPTIONS.find((option) => option.value === draft.mode)?.help;
  const poolHelp = POOL_OPTIONS.find((option) => option.value === draft.poolMode)?.help;
  const planDefault = (value: number | null) => (value === null ? t("emailSuper.allowance.unlimited") : String(value));
  const unlimitedLabel = t("emailSuper.allowance.unlimited");

  /** "40 + 60 separate" or "80 merged", with unlimited lanes spelled out. */
  function describeStructure(
    pool: PoolMode,
    manual: number | null,
    automation: number | null,
    pooled: number | null,
  ): string {
    if (pool === "merged") {
      return pooled === null ? unlimitedLabel : t("emailSuper.limits.impact_merged_value", { total: pooled });
    }
    return t("emailSuper.limits.impact_split_value", {
      manual: manual === null ? unlimitedLabel : manual,
      automation: automation === null ? unlimitedLabel : automation,
    });
  }

  const mergedEffectiveText =
    impact.newLimit === null ? unlimitedLabel : t("emailSuper.limits.lane_effective", { count: impact.newLimit });

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h2 className="min-w-0 text-base font-medium tracking-[-0.02em] text-foreground">
          {t("emailSuper.limits.editor_title")}
        </h2>
        <Button type="button" variant="ghost" className={EMAIL_BUTTON} onClick={onClose}>
          {t("emailSuper.setup.close")}
        </Button>
      </div>

      <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(240px,300px)_minmax(0,1fr)] md:items-start">
        <aside className="min-w-0 md:sticky md:top-4">
          <section className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
            <EmailAllowanceUsageBody usage={usage} stacked />
          </section>
        </aside>

        <form
          className="flex min-w-0 flex-col gap-4 pb-44 md:pb-28"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <PolicyCard title={t("emailSuper.limits.enforcement_label")}>
            <EmailSegmentedControl
              ariaLabel={t("emailSuper.limits.enforcement_label")}
              value={draft.mode}
              options={MODE_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
              onChange={(value) => update({ mode: value as QuotaMode })}
            />
            {modeHelp ? (
              <p className="rounded-[var(--radius-card)] bg-[var(--color-field)] p-3 text-sm text-muted-foreground">
                {t(modeHelp)}
              </p>
            ) : null}
            {policy.mode === "enforce" && !policy.confirmed ? (
              <p className="text-sm text-destructive">{t("emailSuper.limits.unconfirmed_enforce")}</p>
            ) : null}
          </PolicyCard>

          <PolicyCard title={t("emailSuper.limits.timezone")}>
            <Field>
              <Input
                id="quota-timezone"
                list="quota-timezone-options"
                autoComplete="off"
                value={draft.timezone}
                disabled={pending}
                aria-invalid={errors.includes("timezone_invalid") || undefined}
                onChange={(event) => update({ timezone: event.target.value })}
                className="min-h-11 max-w-md"
              />
              <datalist id="quota-timezone-options">
                {timezones.map((zone) => (
                  <option key={zone} value={zone} />
                ))}
              </datalist>
              <FieldDescription>{t("emailSuper.limits.timezone_help")}</FieldDescription>
            </Field>
            {policy.pendingTimezone ? (
              <div className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] bg-[var(--color-warning-soft)] p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-[var(--color-warning-ink)]">
                  {t("emailSuper.limits.pending_timezone", { timezone: policy.pendingTimezone, date: pendingDate })}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className={cn(EMAIL_BUTTON, "w-fit")}
                  disabled={pending}
                  onClick={cancelScheduled}
                >
                  {t("emailSuper.limits.cancel_pending")}
                </Button>
              </div>
            ) : null}
          </PolicyCard>

          <PolicyCard title={t("emailSuper.limits.structure_label")}>
            <EmailSegmentedControl
              ariaLabel={t("emailSuper.limits.structure_label")}
              value={draft.poolMode}
              options={POOL_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
              onChange={(value) =>
                setDraft((current) => switchPoolMode(current, policy, value as PoolMode, platformValues))
              }
            />
            {poolHelp ? <p className="text-xs text-muted-foreground">{t(poolHelp)}</p> : null}

            {draft.poolMode === "split" ? (
              <div className="flex min-w-0 flex-col gap-3">
                <LaneEditor
                  label={t("emailSuper.allowance.conversation")}
                  modeId="quota-manual-mode"
                  valueId="quota-manual-value"
                  mode={draft.manualLimitMode}
                  value={draft.manualLimitValue}
                  platformDefault={platformDefaults.manualLimit}
                  reservePercent={draft.providerReservePercent}
                  disabled={pending}
                  invalid={errors.includes("custom_limit_invalid")}
                  onChange={(mode, value) => update({ manualLimitMode: mode, manualLimitValue: value })}
                />
                <LaneEditor
                  label={t("emailSuper.allowance.outreach")}
                  modeId="quota-automation-mode"
                  valueId="quota-automation-value"
                  mode={draft.automationLimitMode}
                  value={draft.automationLimitValue}
                  platformDefault={platformDefaults.automationLimit}
                  reservePercent={draft.providerReservePercent}
                  disabled={pending}
                  invalid={errors.includes("custom_limit_invalid")}
                  onChange={(mode, value) => update({ automationLimitMode: mode, automationLimitValue: value })}
                />
              </div>
            ) : (
              <div className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4">
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <p className="text-sm font-medium">{t("emailSuper.limits.combined_per_day")}</p>
                  <p className="shrink-0 text-sm font-medium tabular-nums">{mergedEffectiveText}</p>
                </div>
                <EmailSegmentedControl
                  ariaLabel={t("emailSuper.limits.merged_label")}
                  value={mergedChoice}
                  options={MERGED_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
                  onChange={(value) =>
                    setDraft((current) => applyMergedLimitChoice(current, value as MergedLimitChoice, platformValues))
                  }
                />
                <p className="text-xs text-muted-foreground">{t("emailSuper.limits.merged_help")}</p>
                {mergedChoice === "custom" ? (
                  <CustomLimitField
                    id="merged-pool"
                    label={t("emailSuper.limits.pooled_label")}
                    value={draft.pooledLimitValue}
                    disabled={pending}
                    invalid={errors.includes("custom_limit_invalid") && (draft.pooledLimitValue ?? 0) < 1}
                    onChange={(value) => update({ pooledLimitMode: "custom", pooledLimitValue: value })}
                  />
                ) : null}
              </div>
            )}
          </PolicyCard>

          <PolicyCard title={t("emailSuper.limits.reserve")}>
            <Field>
              <Input
                id="quota-reserve"
                inputMode="numeric"
                value={Number.isFinite(draft.providerReservePercent) ? String(draft.providerReservePercent) : ""}
                disabled={pending}
                aria-invalid={errors.includes("reserve_out_of_range") || undefined}
                onChange={(event) => {
                  const digits = event.target.value.replace(/[^0-9]/g, "");
                  update({ providerReservePercent: digits === "" ? Number.NaN : Number(digits) });
                }}
                className="min-h-11 max-w-xs"
              />
              <FieldDescription>{t("emailSuper.limits.reserve_help", { max: QUOTA_FORM_RESERVE_MAX })}</FieldDescription>
            </Field>
          </PolicyCard>

          <p className="text-sm text-muted-foreground">
            {t("emailSuper.limits.plan_defaults", {
              conversation: planDefault(platformDefaults.manualLimit),
              outreach: planDefault(platformDefaults.automationLimit),
            })}
          </p>

          {errors.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-1">
              {errors.map((error) => (
                <p key={error} className="text-xs text-destructive">
                  {t(ERROR_KEY[error])}
                </p>
              ))}
            </div>
          ) : null}
        </form>
      </div>

      {dirty ? (
        <LimitsDirtyBar
          label={t("emailSuper.limits.unsaved", { count: changeCount })}
          saveLabel={t("emailSuper.limits.save_limits")}
          discardLabel={t("emailSuper.limits.discard")}
          saving={pending}
          saveDisabled={errors.length > 0}
          onSave={save}
          onDiscard={discard}
        />
      ) : null}

      <ConfirmDialog
        open={confirm === "enforce"}
        onOpenChange={closeConfirm}
        title={t("emailSuper.limits.enforce_title")}
        description={t("emailSuper.limits.enforce_body")}
        confirmLabel={t("emailSuper.limits.enforce_confirm")}
        cancelLabel={t("emailSuper.common.cancel")}
        confirmVariant="destructive"
        pending={pending}
        contentClassName={EMAIL_FULLSCREEN_DIALOG}
        onConfirm={confirmEnforce}
      />

      <ConfirmDialog
        open={confirm === "pool"}
        onOpenChange={closeConfirm}
        title={t("emailSuper.limits.pool_confirm_title")}
        description={t("emailSuper.limits.pool_confirm_body")}
        confirmLabel={t("emailSuper.limits.pool_confirm")}
        cancelLabel={t("emailSuper.common.cancel")}
        pending={pending}
        contentClassName={EMAIL_FULLSCREEN_DIALOG}
        onConfirm={submit}
      >
        <div className="flex min-w-0 flex-col gap-4">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-[var(--radius-card)] bg-[var(--color-field)] p-4">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t("emailSuper.limits.impact_before")}</p>
              <p className="mt-1 break-words text-sm font-medium tabular-nums">
                {describeStructure(policy.poolMode, beforeManual, beforeAutomation, beforePooled)}
              </p>
            </div>
            <span aria-hidden="true" className="text-muted-foreground">
              →
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t("emailSuper.limits.impact_after")}</p>
              <p className="mt-1 break-words text-sm font-medium tabular-nums">
                {describeStructure(draft.poolMode, afterManual, afterAutomation, afterPooled)}
              </p>
            </div>
          </div>

          <dl className="grid min-w-0 gap-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">{t("emailSuper.limits.impact_combined")}</dt>
              <dd className="font-medium tabular-nums">{combinedUsed}</dd>
            </div>
            {draft.poolMode === "merged" && impact.remainingAfter !== null ? (
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">{t("emailSuper.limits.impact_remaining")}</dt>
                <dd className="font-medium tabular-nums">{impact.remainingAfter}</dd>
              </div>
            ) : null}
          </dl>

          {impact.wouldBlockToday ? (
            <p className="text-sm text-destructive">{t("emailSuper.limits.impact_blocked")}</p>
          ) : null}
          {draft.mode !== "enforce" ? (
            <p className="text-xs text-muted-foreground">{t("emailSuper.limits.impact_not_blocking")}</p>
          ) : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}

/** One section of the editor: a heading over its controls, in a bordered card. */
function PolicyCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-4 md:p-5">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  );
}

function CustomLimitField({
  id,
  label,
  value,
  disabled,
  invalid,
  onChange,
}: {
  id: string;
  label: string;
  value: number | null;
  disabled: boolean;
  invalid: boolean;
  onChange: (value: number | null) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        inputMode="numeric"
        value={value === null ? "" : String(value)}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(event) => {
          const digits = event.target.value.replace(/[^0-9]/g, "");
          onChange(digits === "" ? null : Number(digits));
        }}
        className="min-h-11"
      />
    </Field>
  );
}

function LaneEditor({
  label,
  modeId,
  valueId,
  mode,
  value,
  platformDefault,
  reservePercent,
  disabled,
  invalid,
  onChange,
}: {
  label: string;
  modeId: string;
  valueId: string;
  mode: LimitMode;
  value: number | null;
  platformDefault: number | null;
  reservePercent: number;
  disabled: boolean;
  invalid: boolean;
  onChange: (mode: LimitMode, value: number | null) => void;
}) {
  const { t } = useI18n();
  const reserve = Number.isFinite(reservePercent) ? reservePercent : 0;
  const effective = previewLaneLimit(mode, value, platformDefault, reserve);
  const customIncomplete = mode === "custom" && (value === null || value < 1);
  const effectiveText = customIncomplete
    ? "—"
    : effective === null
      ? t("emailSuper.allowance.unlimited")
      : t("emailSuper.limits.lane_effective", { count: effective });
  const inheritHint =
    platformDefault === null
      ? t("emailSuper.limits.inherit_unlimited")
      : t("emailSuper.limits.inherit_hint", {
          platform: platformDefault,
          effective: previewLaneLimit("inherit", null, platformDefault, reserve) ?? 0,
        });

  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] p-4">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <p className="text-sm font-medium">{label}</p>
        <p className="shrink-0 text-sm font-medium tabular-nums">{effectiveText}</p>
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={modeId}>{t("emailSuper.limits.lane_mode")}</FieldLabel>
          <ErpDropdown
            id={modeId}
            value={mode}
            options={LIMIT_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
            onChange={(next) => {
              const nextMode = next as LimitMode;
              onChange(nextMode, nextMode === "custom" ? (value ?? platformDefault ?? 50) : null);
            }}
            size="lg"
            disabled={disabled}
            className="w-full"
          />
        </Field>
        {mode === "custom" ? (
          <CustomLimitField
            id={valueId}
            label={t("emailSuper.limits.custom_value")}
            value={value}
            disabled={disabled}
            invalid={invalid && (value === null || value < 1)}
            onChange={(next) => onChange("custom", next)}
          />
        ) : null}
      </div>
      <p className={cn("text-xs text-muted-foreground", mode !== "inherit" && "opacity-70")}>{inheritHint}</p>
    </div>
  );
}
