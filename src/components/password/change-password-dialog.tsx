"use client";

import { useEffect, useState } from "react";
import { Check, KeyRound } from "lucide-react";
import { ERP_FOREST_ACTION_BTN } from "@/components/collections/receivable-row-actions";
import { useI18n } from "@/components/language-provider";
import { PasswordInput } from "@/components/password-input";
import { PasswordCheckItem, PasswordRequirements } from "@/components/password/password-requirements";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import type { MessageKey } from "@/lib/i18n/message-keys";
import {
  getPasswordRequirements,
  getPasswordStrength,
  isPasswordPolicyMet,
  PASSWORD_POLICY_MESSAGE,
  PASSWORD_SAME_AS_CURRENT_MESSAGE,
  type PasswordStrengthLabel,
} from "@/lib/password-policy";
import { cn } from "@/lib/utils";

export type ChangePasswordFieldError = "current" | "new" | "confirm" | "general";

/** Same field treatment as the Record payment dialog. Horizontal padding is split so the eye toggle keeps its `pr-10`. */
const FIELD =
  "h-12 w-full rounded-[14px] border border-border bg-[var(--color-field)] pl-3.5 text-[15px] font-medium shadow-none focus-visible:border-[var(--color-forest)] focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-[color-mix(in_oklab,var(--color-forest)_16%,transparent)]";
const FIELD_INVALID = "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20";
const LABEL = "mb-2 block text-[13px] font-semibold text-foreground";
const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--color-forest)] focus-visible:ring-offset-2 focus-visible:ring-offset-card";

const STRENGTH_KEY: Record<Exclude<PasswordStrengthLabel, "empty">, MessageKey> = {
  weak: "password.strength.weak",
  fair: "password.strength.fair",
  good: "password.strength.good",
  strong: "password.strength.strong",
};

export function ChangePasswordDialog({
  open,
  onOpenChange,
  hasPassword,
  pending,
  onSubmit,
  serverErrors,
  onFieldEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPassword: boolean;
  pending: boolean;
  onSubmit: (formData: FormData) => void | Promise<void>;
  serverErrors?: Partial<Record<ChangePasswordFieldError, string>>;
  /** Called on every keystroke so stale server errors from the last submit are dropped. */
  onFieldEdit?: () => void;
}) {
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    if (!open) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
  }, [open]);

  const policyMet = isPasswordPolicyMet(newPassword);
  const requirements = getPasswordRequirements(newPassword);
  const strength = getPasswordStrength(newPassword);
  // null = not evaluated yet (neutral), true = passing, false = failing.
  const differsFromCurrent: boolean | null =
    hasPassword && newPassword.length > 0 && currentPassword.length > 0
      ? newPassword !== currentPassword
      : null;
  const sameAsCurrent = differsFromCurrent === false;
  const matchState: boolean | null = confirmPassword.length > 0 ? newPassword === confirmPassword : null;
  const confirmMatches = newPassword === confirmPassword;
  const currentOk = !hasPassword || currentPassword.trim().length > 0;
  const canSubmit =
    !pending &&
    policyMet &&
    confirmMatches &&
    confirmPassword.length > 0 &&
    currentOk &&
    !sameAsCurrent;
  const confirmMismatch = matchState === false;

  // Summary progress: one step per rule, so the bar fills as the password becomes valid.
  const progressChecks = [
    requirements.minLength,
    requirements.hasLetter,
    requirements.hasNumber,
    ...(hasPassword ? [differsFromCurrent === true] : []),
    confirmPassword.length > 0 && confirmMatches,
  ];
  const pct = Math.round((progressChecks.filter(Boolean).length / progressChecks.length) * 100);
  const strengthText = strength.label === "empty" ? "—" : t(STRENGTH_KEY[strength.label]);
  const subtitle = hasPassword ? t("profile.passwordIntroHas") : t("profile.passwordIntroSet");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    const formData = new FormData(event.currentTarget);
    await onSubmit(formData);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!pending) onOpenChange(next); }}>
      <DialogContent
        closeButtonClassName="size-10 rounded-full bg-[var(--color-field)] text-foreground hover:bg-muted max-md:end-4 max-md:top-2.5 md:end-5 md:top-4"
        className={cn(
          "md:[zoom:0.95] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] p-0 shadow-2xl sm:max-w-[min(47.5rem,calc(100vw-2rem))]",
          "max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[94dvh] max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-[28px]",
        )}
      >
        <form
          onSubmit={handleSubmit}
          className="grid min-h-0 flex-1 grid-cols-1 max-md:overflow-y-auto md:grid-cols-[296px_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)_auto] md:overflow-hidden"
        >
          <header className="flex min-h-11 flex-col justify-center gap-1 px-6 pb-0 pt-4 pe-16 md:col-start-2 md:row-start-1 md:px-8 md:pt-5">
            <span aria-hidden="true" className="mx-auto mb-1 h-1.5 w-10 rounded-full bg-border md:hidden" />
            <DialogTitle className="text-[22px] font-semibold leading-tight tracking-tight">
              {hasPassword ? t("profile.passwordTitle") : t("profile.setPassword")}
            </DialogTitle>
          </header>

          <aside className="flex flex-col gap-5 bg-[var(--color-forest)] p-[18px] text-[var(--color-on-forest)] max-md:mx-5 max-md:mt-2 max-md:rounded-[22px] md:col-start-1 md:row-span-3 md:row-start-1 md:gap-6 md:p-7">
            <div className="flex items-center gap-3">
              <div aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[#1d2b24]">
                <KeyRound className="size-5" strokeWidth={1.8} />
              </div>
              <DialogDescription className="min-w-0 text-[13.5px] leading-snug text-white/85">{subtitle}</DialogDescription>
            </div>

            <div className="rounded-2xl bg-white/10 px-4 py-3.5">
              <p className="text-[13.5px] text-white/85">{t("password.strength.label")}</p>
              <p className="mt-1 text-[34px] font-semibold leading-tight tracking-tight tabular-nums">{strengthText}</p>
              <div role="meter" aria-label={t("password.strength.label")} aria-valuemin={0} aria-valuemax={4} aria-valuenow={strength.score} className="mt-3 flex gap-1.5">
                {[1, 2, 3, 4].map((segment) => (
                  <div
                    key={segment}
                    className={cn(
                      "h-2 flex-1 rounded-full transition-colors duration-200",
                      strength.score >= segment ? "bg-[var(--color-lime-strong)]" : "bg-white/15",
                    )}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3 md:mt-auto">
              <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2.5 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-[var(--color-lime-strong)] transition-[width] duration-200" style={{ width: `${pct}%` }} />
              </div>
              {sameAsCurrent ? (
                <div className="flex items-start gap-2.5">
                  <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-[#ffb4a8]" />
                  <p role="status" className="text-[13.5px] leading-snug">{t("password.sameAsCurrent")}</p>
                </div>
              ) : null}
            </div>
          </aside>

          <div className="scrollbar-hide flex min-h-0 flex-col gap-5 px-6 py-5 md:col-start-2 md:row-start-2 md:overflow-y-auto md:px-8 md:pb-2 md:pt-6">
            {serverErrors?.general ? (
              <p role="alert" className="rounded-[14px] bg-destructive/10 px-3.5 py-3 text-sm text-destructive">
                {serverErrors.general}
              </p>
            ) : null}

            {hasPassword ? (
              <div>
                <label htmlFor="currentPassword" className={LABEL}>{t("profile.currentPassword")}</label>
                <PasswordInput
                  id="currentPassword"
                  name="currentPassword"
                  autoComplete="current-password"
                  disabled={pending}
                  invalid={Boolean(serverErrors?.current)}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    onFieldEdit?.();
                  }}
                  className={cn(FIELD, serverErrors?.current && FIELD_INVALID)}
                />
                {serverErrors?.current ? <p className="mt-2 text-sm text-destructive">{serverErrors.current}</p> : null}
              </div>
            ) : null}

            <div>
              <label htmlFor="newPassword" className={LABEL}>{t("profile.newPassword")}</label>
              <PasswordInput
                id="newPassword"
                name="newPassword"
                autoComplete="new-password"
                required
                disabled={pending}
                invalid={Boolean(serverErrors?.new)}
                aria-describedby="password-requirements"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  onFieldEdit?.();
                }}
                className={cn(FIELD, serverErrors?.new && FIELD_INVALID)}
              />
              <PasswordRequirements
                password={newPassword}
                className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 space-y-0 rounded-[14px] border border-border bg-card px-4 py-3.5 sm:grid-cols-2"
                extraChecks={
                  hasPassword
                    ? [
                        {
                          id: "different-from-current",
                          label: t("password.requirement.differentFromCurrent"),
                          met: differsFromCurrent,
                          danger: true,
                        },
                      ]
                    : []
                }
              />
              {serverErrors?.new ? <p className="mt-2 text-sm text-destructive">{serverErrors.new}</p> : null}
            </div>

            <div>
              <label htmlFor="confirmPassword" className={LABEL}>{t("profile.confirmPassword")}</label>
              <PasswordInput
                id="confirmPassword"
                name="confirmPassword"
                autoComplete="new-password"
                required
                disabled={pending}
                invalid={confirmMismatch || Boolean(serverErrors?.confirm)}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  onFieldEdit?.();
                }}
                className={cn(FIELD, (confirmMismatch || serverErrors?.confirm) && FIELD_INVALID)}
              />
              <p className="mt-2 text-sm" role="status" aria-live="polite">
                <PasswordCheckItem
                  label={confirmMismatch ? t("password.confirm.mismatch") : t("password.confirm.match")}
                  met={matchState}
                  danger
                />
              </p>
              {serverErrors?.confirm ? <p className="mt-2 text-sm text-destructive">{serverErrors.confirm}</p> : null}
            </div>
          </div>

          <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 max-md:sticky max-md:bottom-0 md:col-start-2 md:row-start-3 md:px-8 md:pb-6">
            <Button
              type="button"
              variant="outline"
              className={cn("h-12 rounded-[14px] px-5 text-[15px] font-semibold", FOCUS_RING)}
              onClick={() => onOpenChange(false)}
              disabled={pending}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              className={cn(ERP_FOREST_ACTION_BTN, "h-12 gap-2 rounded-[14px] px-5 text-[15px] font-semibold max-md:flex-1")}
              disabled={pending || !canSubmit}
              aria-busy={pending}
            >
              {pending ? <Spinner className="size-[18px] shrink-0" aria-hidden /> : <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />}
              {pending ? t("profile.updatingPassword") : t("profile.updatePassword")}
            </Button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function mapProfilePasswordError(message: string, t: (key: import("@/lib/i18n/message-keys").MessageKey) => string) {
  if (message === "Current password is required.") {
    return { field: "current" as const, text: t("password.currentRequired") };
  }
  if (message === "Current password is incorrect.") {
    return { field: "current" as const, text: t("password.currentIncorrect") };
  }
  if (message === "New passwords do not match.") {
    return { field: "confirm" as const, text: t("password.confirm.mismatch") };
  }
  if (message === PASSWORD_SAME_AS_CURRENT_MESSAGE) {
    return { field: "new" as const, text: t("password.sameAsCurrent") };
  }
  if (message === PASSWORD_POLICY_MESSAGE) {
    return { field: "new" as const, text: message };
  }
  return { field: "general" as const, text: message };
}
