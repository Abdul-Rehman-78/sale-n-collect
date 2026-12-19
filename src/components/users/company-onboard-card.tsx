"use client";

import { useRef, useState, type FormEvent, type RefObject, type ReactNode } from "react";
import { Dices, ImagePlus } from "lucide-react";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { PasswordInput } from "@/components/password-input";
import { PasswordRequirements } from "@/components/password/password-requirements";
import { PasswordStrengthMeter } from "@/components/password/password-strength-meter";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { avatarFileToDataUrl, avatarInitials, type AvatarChoice } from "@/lib/avatar-choice";
import { DEFAULT_AVATAR_STYLE, avatarStyleBackgroundColor } from "@/lib/avatar-styles";
import { dicebearNotionistsUrl } from "@/lib/dicebear";
import {
  ONBOARD_SEAT_FULL_MESSAGE,
  type OnboardErrors,
  type OnboardField,
} from "@/lib/onboard-teammate-validation";
import { cn } from "@/lib/utils";

export type OnboardMode = "create" | "invite";
export type OnboardRole = "admin" | "staff";

export type OnboardModuleGroup = { id: string; label: string };

type Props = {
  tagFields?: ReactNode;
  formRef: RefObject<HTMLFormElement | null>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  inviteMode: OnboardMode;
  onInviteModeChange: (mode: OnboardMode) => void;
  email: string;
  onEmailChange: (value: string) => void;
  createName: string;
  onCreateNameChange: (value: string) => void;
  createPassword: string;
  onCreatePasswordChange: (value: string) => void;
  createConfirm: string;
  onCreateConfirmChange: (value: string) => void;
  /** Create now mode: whether the teammate must change the temporary password at first sign-in. */
  requirePasswordChange: boolean;
  onRequirePasswordChangeChange: (next: boolean) => void;
  invitePhone: string;
  onInvitePhoneChange: (value: string) => void;
  inviteRole: OnboardRole;
  onInviteRoleChange: (role: OnboardRole) => void;
  /** Hide the role picker when the company admin can only invite admins. */
  showRolePicker: boolean;
  moduleGroups: OnboardModuleGroup[];
  selectedModules: string[];
  onToggleModule: (id: string, next: boolean) => void;
  /** Avatar for the teammate being created. Only applied in Create now mode. */
  avatar: AvatarChoice;
  onAvatarChange: (choice: AvatarChoice) => void;
  avatarSeeds: string[];
  onShuffleAvatars: () => void;
  /** Errors already filtered to the fields the user has touched or that were submitted. */
  errors: OnboardErrors;
  onFieldBlur: (field: OnboardField) => void;
  /** Form-level message (for example a server error with no specific field). */
  formError: string | null;
  pending: boolean;
  seatFull: boolean;
  onCancel: () => void;
};

const MODE_OPTIONS: { id: OnboardMode; label: string }[] = [
  { id: "create", label: "Create now" },
  { id: "invite", label: "Send invite" },
];

const ROLE_CHOICES: { id: OnboardRole; label: string }[] = [
  { id: "staff", label: "Staff" },
  { id: "admin", label: "Admin" },
];

const AVATAR_MODES: { id: AvatarChoice["mode"]; label: string }[] = [
  { id: "generate", label: "Generate" },
  { id: "upload", label: "Upload" },
  { id: "initials", label: "Initials" },
];

const FIELD_INPUT = "h-11 min-h-11 bg-muted/40";
const FIELD_INPUT_INVALID = "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20";
const FACE_BACKGROUND = `#${avatarStyleBackgroundColor(DEFAULT_AVATAR_STYLE)}`;

/**
 * DOM id of the inline error for a field. The inline card and the invite dialog can both be mounted,
 * so each passes its own scope to keep ids unique.
 */
export function onboardErrorId(field: OnboardField, scope: "card" | "dialog" = "card") {
  return `onboard-${scope}-${field}-error`;
}

export function OnboardFieldError({
  field,
  message,
  scope = "card",
}: {
  field: OnboardField;
  message?: string;
  scope?: "card" | "dialog";
}) {
  if (!message) return null;
  return (
    <p id={onboardErrorId(field, scope)} className="text-xs text-destructive" aria-live="polite">
      {message}
    </p>
  );
}

/**
 * Temporary password input for onboarding. The rules checklist and strength meter appear only while
 * the field is focused or holds text, so an idle empty field stays quiet.
 */
export function OnboardPasswordField({
  field,
  id,
  name,
  label,
  value,
  onChange,
  onBlur,
  disabled,
  error,
  scope = "card",
  inputClassName,
  requirementsId,
}: {
  field: OnboardField;
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  disabled: boolean;
  error?: string;
  scope?: "card" | "dialog";
  inputClassName?: string;
  requirementsId: string;
}) {
  const [focused, setFocused] = useState(false);
  const showChecklist = focused || value.length > 0;

  return (
    <Field data-onboard-field={field} data-invalid={Boolean(error) || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <PasswordInput
        id={id}
        name={name}
        autoComplete="new-password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onBlur();
        }}
        required
        disabled={disabled}
        invalid={Boolean(error)}
        aria-describedby={error ? onboardErrorId(field, scope) : undefined}
        className={cn(inputClassName, error && FIELD_INPUT_INVALID)}
      />
      <OnboardFieldError field={field} scope={scope} message={error} />
      {showChecklist ? (
        <>
          <PasswordRequirements id={requirementsId} password={value} />
          <PasswordStrengthMeter password={value} />
        </>
      ) : null}
    </Field>
  );
}

/**
 * Inline onboarding card for adding a teammate on the company Team page.
 * Validation rules live in `@/lib/onboard-teammate-validation`; the workspace decides which errors are visible.
 */
export function CompanyOnboardCard({
  tagFields,
  formRef,
  onSubmit,
  inviteMode,
  onInviteModeChange,
  email,
  onEmailChange,
  createName,
  onCreateNameChange,
  createPassword,
  onCreatePasswordChange,
  createConfirm,
  onCreateConfirmChange,
  requirePasswordChange,
  onRequirePasswordChangeChange,
  invitePhone,
  onInvitePhoneChange,
  inviteRole,
  onInviteRoleChange,
  showRolePicker,
  moduleGroups,
  selectedModules,
  onToggleModule,
  avatar,
  onAvatarChange,
  avatarSeeds,
  onShuffleAvatars,
  errors,
  onFieldBlur,
  formError,
  pending,
  seatFull,
  onCancel,
}: Props) {
  const isCreate = inviteMode === "create";
  const showModules = (isCreate || inviteRole === "staff") && moduleGroups.length > 0;
  const previewName = createName.trim() || "New teammate";
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  async function onFileChosen(file: File | undefined) {
    if (!file) return;
    try {
      const image = await avatarFileToDataUrl(file);
      setAvatarError(null);
      onAvatarChange({ mode: "upload", image });
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : "This image could not be used.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function selectAvatarMode(id: AvatarChoice["mode"]) {
    setAvatarError(null);
    if (id === "upload") {
      fileInputRef.current?.click();
      return;
    }
    if (id === "initials") {
      onAvatarChange({ mode: "initials" });
      return;
    }
    onAvatarChange({ mode: "generate", seed: avatarSeeds[0] ?? "aurora" });
  }

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      aria-labelledby="company-onboard-title"
      className="grid scroll-mt-24 gap-6 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5 md:grid-cols-[200px_minmax(0,1fr)] md:gap-8 md:p-7"
    >
      <aside className="flex flex-col items-center gap-1 text-center">
        <DicebearAvatar
          userId="onboard-preview"
          avatarStyle={DEFAULT_AVATAR_STYLE}
          choice={avatar}
          size={112}
          fallbackInitial={previewName}
          alt=""
          className="size-28"
        />
        <p className="mt-3 max-w-full truncate font-medium">{previewName}</p>
        {!isCreate ? (
          <p className="text-pretty text-sm text-muted-foreground">Invitation sent by email</p>
        ) : null}
      </aside>

      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="company-onboard-title" className="text-lg font-semibold">
            Onboard teammate
          </h2>
          <div
            role="radiogroup"
            aria-label="How to add the teammate"
            className="inline-grid grid-cols-2 gap-1 rounded-[14px] bg-muted/60 p-1"
          >
            {MODE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={inviteMode === option.id}
                disabled={pending}
                onClick={() => onInviteModeChange(option.id)}
                className={cn(
                  "min-h-10 rounded-[10px] px-4 text-sm transition-colors",
                  inviteMode === option.id
                    ? "bg-card font-medium shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {formError ? (
          <div
            role="alert"
            className="rounded-[var(--radius-field)] border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            {formError}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-onboard-field="email" data-invalid={Boolean(errors.email) || undefined}>
            <FieldLabel htmlFor="onboardEmail">Email</FieldLabel>
            <Input
              id="onboardEmail"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="teammate@company.com"
              required
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              onBlur={() => onFieldBlur("email")}
              disabled={pending}
              aria-invalid={Boolean(errors.email) || undefined}
              aria-describedby={errors.email ? onboardErrorId("email") : undefined}
              className={cn(FIELD_INPUT, errors.email && FIELD_INPUT_INVALID)}
            />
            <OnboardFieldError field="email" message={errors.email} />
            {!isCreate && !errors.email ? (
              <p className="text-xs text-muted-foreground">They get an invitation link by email.</p>
            ) : null}
          </Field>
          {isCreate ? (
            <Field data-onboard-field="name" data-invalid={Boolean(errors.name) || undefined}>
              <FieldLabel htmlFor="onboardName">Display name</FieldLabel>
              <Input
                id="onboardName"
                value={createName}
                onChange={(event) => onCreateNameChange(event.target.value)}
                onBlur={() => onFieldBlur("name")}
                placeholder="John Doe"
                autoComplete="off"
                required
                disabled={pending}
                aria-invalid={Boolean(errors.name) || undefined}
                aria-describedby={errors.name ? onboardErrorId("name") : undefined}
                className={cn(FIELD_INPUT, errors.name && FIELD_INPUT_INVALID)}
              />
              <OnboardFieldError field="name" message={errors.name} />
            </Field>
          ) : (
            <Field data-onboard-field="phone" data-invalid={Boolean(errors.phone) || undefined}>
              <FieldLabel htmlFor="onboardPhone">WhatsApp number</FieldLabel>
              <Input
                id="onboardPhone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={invitePhone}
                onChange={(event) => onInvitePhoneChange(event.target.value)}
                onBlur={() => onFieldBlur("phone")}
                placeholder="Optional, 03xx xxxxxxx"
                disabled={pending}
                aria-invalid={Boolean(errors.phone) || undefined}
                aria-describedby={errors.phone ? onboardErrorId("phone") : undefined}
                className={cn(FIELD_INPUT, errors.phone && FIELD_INPUT_INVALID)}
              />
              <OnboardFieldError field="phone" message={errors.phone} />
              {!errors.phone ? (
                <p className="text-xs text-muted-foreground">Optional. The invitation is also sent on WhatsApp.</p>
              ) : null}
            </Field>
          )}
          {isCreate ? (
            <>
              <OnboardPasswordField
                field="password"
                id="onboardPassword"
                name="password"
                label="Temporary password"
                value={createPassword}
                onChange={onCreatePasswordChange}
                onBlur={() => onFieldBlur("password")}
                disabled={pending}
                error={errors.password}
                inputClassName={FIELD_INPUT}
                requirementsId="onboard-password-requirements"
              />
              <Field data-onboard-field="confirm" data-invalid={Boolean(errors.confirm) || undefined}>
                <FieldLabel htmlFor="onboardConfirm">Confirm password</FieldLabel>
                <PasswordInput
                  id="onboardConfirm"
                  name="confirm"
                  autoComplete="new-password"
                  value={createConfirm}
                  onChange={(event) => onCreateConfirmChange(event.target.value)}
                  onBlur={() => onFieldBlur("confirm")}
                  required
                  disabled={pending}
                  invalid={Boolean(errors.confirm)}
                  aria-describedby={errors.confirm ? onboardErrorId("confirm") : undefined}
                  className={cn(FIELD_INPUT, errors.confirm && FIELD_INPUT_INVALID)}
                />
                <OnboardFieldError field="confirm" message={errors.confirm} />
              </Field>
            </>
          ) : null}
        </div>

        {isCreate ? (
          <label className="-mt-2 flex min-h-11 cursor-pointer items-start gap-3 text-sm">
            <Checkbox
              checked={requirePasswordChange}
              disabled={pending}
              onCheckedChange={(next) => onRequirePasswordChangeChange(next === true)}
              className="mt-0.5"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">Require a password change at first sign-in</span>
              <span className="text-xs text-muted-foreground">
                {requirePasswordChange
                  ? "They set their own password the first time they sign in."
                  : "They can keep this temporary password and use the ERP right away."}
              </span>
            </span>
          </label>
        ) : null}

        {isCreate ? (
          <div className="flex flex-col gap-3">
            <span className="text-sm font-medium">Avatar</span>
            <div
              role="radiogroup"
              aria-label="Avatar type"
              className="grid grid-cols-3 gap-1 rounded-[14px] bg-muted/60 p-1"
            >
              {AVATAR_MODES.map((option) => {
                const selected = avatar.mode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={pending}
                    onClick={() => selectAvatarMode(option.id)}
                    className={cn(
                      "min-h-10 rounded-[10px] px-3 text-sm transition-colors",
                      selected ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {avatar.mode === "generate" ? (
              <div className="flex flex-wrap items-center gap-2">
                {avatarSeeds.map((seed) => {
                  const selected = avatar.mode === "generate" && avatar.seed === seed;
                  return (
                    <button
                      key={seed}
                      type="button"
                      aria-pressed={selected}
                      aria-label="Use this face"
                      disabled={pending}
                      onClick={() => onAvatarChange({ mode: "generate", seed })}
                      className={cn(
                        "size-14 rounded-full p-0.5 transition-shadow",
                        selected
                          ? "ring-2 ring-foreground"
                          : "ring-1 ring-[var(--color-border-subtle)] hover:ring-foreground/40",
                      )}
                    >
                      <img
                        src={dicebearNotionistsUrl(seed, { backgroundColor: FACE_BACKGROUND })}
                        alt=""
                        width={52}
                        height={52}
                        className="size-full rounded-full"
                      />
                    </button>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={pending}
                  onClick={onShuffleAvatars}
                  aria-label="Shuffle faces"
                  className="size-14 rounded-full"
                >
                  <Dices className="size-5" aria-hidden />
                </Button>
              </div>
            ) : null}

            {avatar.mode === "initials" ? (
              <p className="text-pretty text-sm text-muted-foreground">
                Shows initials from the display name
                {avatarInitials(previewName) ? ` (${avatarInitials(previewName)})` : ""}.
              </p>
            ) : null}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              aria-label="Upload avatar image"
              onChange={(event) => void onFileChosen(event.target.files?.[0])}
            />
            {avatar.mode === "upload" ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-10 rounded-xl px-4"
                >
                  <ImagePlus className="size-4" aria-hidden />
                  Replace image
                </Button>
                <span className="text-xs text-muted-foreground">Cropped to a square.</span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Upload a PNG, JPG or WebP image, up to 2 MB. It is cropped to a square.
              </p>
            )}
            {avatarError ? (
              <p role="alert" className="text-sm text-destructive">
                {avatarError}
              </p>
            ) : null}
          </div>
        ) : null}

        {!isCreate && showRolePicker ? (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Role</span>
            <div
              role="radiogroup"
              aria-label="Invitation role"
              className="inline-grid grid-cols-2 gap-1 self-start rounded-[14px] bg-muted/60 p-1"
            >
              {ROLE_CHOICES.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  role="radio"
                  aria-checked={inviteRole === choice.id}
                  disabled={pending}
                  onClick={() => onInviteRoleChange(choice.id)}
                  className={cn(
                    "min-h-10 rounded-[10px] px-5 text-sm transition-colors",
                    inviteRole === choice.id
                      ? "bg-card font-medium shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {choice.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {tagFields}

        {showModules ? (
          <fieldset
            className="flex flex-col gap-2"
            disabled={pending}
            data-onboard-field="modules"
            aria-invalid={Boolean(errors.modules) || undefined}
            aria-describedby={errors.modules ? onboardErrorId("modules") : undefined}
          >
            <legend className="text-sm font-medium">Module access</legend>
            <div className="flex flex-wrap gap-2">
              {moduleGroups.map((group) => {
                const checked = selectedModules.includes(group.id);
                return (
                  <label
                    key={group.id}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm transition-colors",
                      checked
                        ? "border-[var(--color-lime-strong)] bg-[var(--color-lime)] font-medium"
                        : "border-[var(--color-border-subtle)] bg-card text-muted-foreground hover:text-foreground",
                      errors.modules && !checked && "border-destructive/50",
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(next) => onToggleModule(group.id, next === true)}
                    />
                    {group.label}
                  </label>
                );
              })}
            </div>
            <OnboardFieldError field="modules" message={errors.modules} />
          </fieldset>
        ) : null}

        {!isCreate ? (
          <p className="text-pretty text-sm text-muted-foreground">
            An invitation email is sent. The teammate sets their own password and avatar.
          </p>
        ) : null}

        <div className="flex flex-col gap-3 border-t border-[var(--color-border-subtle)] pt-4">
          {seatFull ? (
            <p
              role="status"
              className="rounded-[var(--radius-field)] bg-muted/60 px-4 py-3 text-sm text-muted-foreground"
            >
              {ONBOARD_SEAT_FULL_MESSAGE}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={onCancel}
              className="min-h-11 rounded-xl px-5"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending || seatFull} className="min-h-11 rounded-xl px-5">
              {isCreate
                ? pending
                  ? "Creating…"
                  : "Create teammate"
                : pending
                  ? "Sending…"
                  : "Send invitation"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
