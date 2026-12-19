"use client";

import { LoadingActionForm } from "@/components/loading/loading-action-form";

import { useState, useTransition } from "react";
import { KeyRound, LogOut } from "lucide-react";
import { toast } from "sonner";
import { logout } from "@/actions/auth";
import { changeProfilePassword, updateProfile } from "@/actions/profile";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import {
  ChangePasswordDialog,
  mapProfilePasswordError,
  type ChangePasswordFieldError,
} from "@/components/password/change-password-dialog";
import { AVATAR_STYLES, avatarStyleBackgroundColor, type AvatarStyleId } from "@/lib/avatar-styles";
import { useI18n } from "@/components/language-provider";
import { translateRole } from "@/lib/i18n/translate";
import { LanguageSettingsField } from "@/components/language-settings-field";
import { ProfileSignInSection } from "@/components/profile-sign-in-section";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const cardClass =
  "scroll-mt-6 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card p-5 sm:p-7";
const actionButtonClass = "min-h-11 active:scale-[0.96]";
const accountRowBase =
  "flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)] px-3.5 py-2.5";
const passwordRowClass = accountRowBase;
const sessionRowClass = accountRowBase;
const rowButtonClass =
  "min-h-10 shrink-0 border-[var(--color-border-subtle)] bg-card px-4 shadow-none active:scale-[0.96]";

function SettingsRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap gap-x-10 gap-y-3 border-t border-[var(--color-border-subtle)] py-5 first:border-t-0 first:pt-0">
      <div className="min-w-0 basis-52 lg:max-w-60">
        <h3 className="text-sm font-semibold text-[var(--color-ink)]">{label}</h3>
        {hint ? <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="min-w-0 max-w-xl flex-[999_1_20rem]">{children}</div>
    </div>
  );
}

/** Soft band and ring colours derived from an avatar's background, so the header follows the chosen avatar. */
function bannerTones(hex: string) {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const tint = luminance > 0.5 ? 0.5 : 0.18;
  const mix = (amount: number) =>
    `rgb(${[r, g, b].map((c) => Math.round(c * amount + 255 * (1 - amount))).join(",")})`;
  return { band: mix(tint), ring: mix(Math.min(1, tint + 0.28)) };
}

export function ProfileSettingsForm({
  userId,
  name,
  email,
  role,
  phone,
  phoneLinked,
  avatarStyle,
  hasPassword,
  passwordChangeRequired = false,
  leftFooter,
}: {
  /** Rendered under the profile card, in the left column. */
  leftFooter?: React.ReactNode;
  userId: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  phoneLinked: boolean;
  avatarStyle: AvatarStyleId;
  hasPassword: boolean;
  /** True while an admin-issued temporary password is still in use; pulses the password card. */
  passwordChangeRequired?: boolean;
}) {
  const { t, locale } = useI18n();
  const [displayName, setDisplayName] = useState(name);
  const [selectedAvatar, setSelectedAvatar] = useState<AvatarStyleId>(avatarStyle);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordServerErrors, setPasswordServerErrors] = useState<
    Partial<Record<ChangePasswordFieldError, string>>
  >({});
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState({ name, avatar: avatarStyle });
  const headerName = saved.name.trim() || t("profile.yourName");
  const previewName = displayName.trim() || t("profile.yourName");
  const tones = bannerTones(avatarStyleBackgroundColor(selectedAvatar));
  const dirty = displayName.trim() !== saved.name.trim() || selectedAvatar !== saved.avatar;

  function run(action: () => Promise<void>, successKey: string, onSuccess?: () => void) {
    start(async () => {
      try {
        await action();
        toast.success(t(successKey));
        onSuccess?.();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : t("common.somethingWrong"));
      }
    });
  }

  return (
    <div className="@container flex flex-col gap-6 max-md:gap-4">
      {/* Identity */}
      <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-card" aria-label={headerName}>
        <div
          className="relative h-24 overflow-hidden transition-colors duration-300 max-md:h-20"
          style={{ backgroundColor: tones.band }}
          aria-hidden="true"
        >
          <svg
            width="420"
            height="220"
            viewBox="0 0 420 220"
            fill="none"
            strokeWidth="1.5"
            style={{ stroke: tones.ring }}
            className="absolute -right-10 -top-14 transition-[stroke] duration-300"
          >
            <circle cx="210" cy="110" r="30" />
            <circle cx="210" cy="110" r="60" />
            <circle cx="210" cy="110" r="90" />
            <circle cx="210" cy="110" r="120" />
          </svg>
        </div>
        <div className="relative -mt-11 flex flex-wrap items-end gap-x-6 gap-y-3 px-7 pb-6 max-md:px-5">
          <DicebearAvatar
            userId={userId}
            avatarStyle={selectedAvatar}
            size={104}
            alt={previewName}
            fallbackInitial={previewName}
            className="ring-4 ring-card max-md:size-20!"
          />
          <div className="min-w-0 flex-1 basis-64 pb-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-balance text-[var(--color-ink)] [overflow-wrap:anywhere] max-md:text-xl">
                {headerName}
              </h1>
              <Badge variant="neutral">{translateRole(locale, role)}</Badge>
            </div>
            <p className="mt-0.5 text-sm text-muted-foreground [overflow-wrap:anywhere]">{email}</p>
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-4">

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <form
            id="profile-form"
            action={(formData) =>
              run(
                async () => {
                  formData.set("avatarStyle", selectedAvatar);
                  await updateProfile(formData);
                },
                "profile.updated",
                () => setSaved({ name: displayName, avatar: selectedAvatar }),
              )
            }
                     >
            <section id="profile" className={cardClass}>
              <h2 className="mb-5 text-lg font-semibold text-[var(--color-ink)]">{t("profile.sectionProfile")}</h2>
              

              <SettingsRow label={t("profile.avatar")}>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-3.5">
                  {AVATAR_STYLES.map((style) => {
                    const selected = selectedAvatar === style.id;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        // suppressHydrationWarning: extensions (form fillers) inject attributes like fdprocessedid before hydration.
                        suppressHydrationWarning
                        aria-label={style.label}
                        aria-pressed={selected}
                        onClick={() => setSelectedAvatar(style.id)}
                        className={cn(
                          "justify-self-start rounded-full transition-transform hover:scale-105 active:scale-[0.96]",
                          selected && "ring-2 ring-[var(--color-forest)] ring-offset-2 ring-offset-card",
                        )}
                      >
                        <DicebearAvatar
                          userId={userId}
                          avatarStyle={style.id}
                          size={56}
                          alt=""
                          fallbackInitial={previewName}
                          className="ring-1 ring-black/10 dark:ring-white/10"
                        />
                      </button>
                    );
                  })}
                </div>
              </SettingsRow>

              <div className="grid gap-x-6 gap-y-5 border-t border-[var(--color-border-subtle)] pt-6 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-2">
                  <label htmlFor="name" className="text-sm font-semibold text-[var(--color-ink)]">
                    {t("profile.displayName")}
                  </label>
                  <Input
                    id="name"
                    name="name"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                    disabled={pending}
                    className="h-12 rounded-[14px] bg-card px-4 text-[15px]"
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-2">
                  <span className="text-sm font-semibold text-[var(--color-ink)]">{t("language.title")}</span>
                  <LanguageSettingsField compact />
                </div>
                <div className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)] px-3.5 py-2.5 md:col-span-2 md:w-fit md:min-w-72">
                  <DicebearAvatar userId={userId} avatarStyle={selectedAvatar} size={40} alt="" fallbackInitial={previewName} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--color-ink)]">{previewName}</p>
                    <p className="text-xs text-muted-foreground">{t("profile.sidebarPreview")}</p>
                  </div>
                  <Badge variant="neutral">{translateRole(locale, role)}</Badge>
                </div>
              </div>
            </section>
          </form>

          <div className="grid items-stretch gap-5 max-md:gap-4 md:grid-cols-2">
          <section id="signin" className={cardClass}>
            <ProfileSignInSection email={email} phone={phone} phoneLinked={phoneLinked} />
          </section>

          <section id="security" className={cardClass}>
            <h2 className="mb-3 text-base font-semibold text-balance text-[var(--color-ink)]">{t("profile.securityTitle")}</h2>
            <div className="flex flex-col gap-3">
              <div
                className={cn(passwordRowClass, passwordChangeRequired && "password-change-required")}
                data-password-change-required={passwordChangeRequired ? "true" : undefined}
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#b7a4f4] text-[#3d2a8a]" aria-hidden="true">
                  <KeyRound className="size-5" strokeWidth={2} />
                </span>
                <h3 className="min-w-0 flex-1 text-sm font-semibold text-[var(--color-ink)]">{t("profile.passwordLabel")}</h3>
                <Button
                  type="button"
                  variant="outline"
                  className={rowButtonClass}
                  disabled={pending}
                  onClick={() => {
                    setPasswordServerErrors({});
                    setPasswordOpen(true);
                  }}
                >
                  {hasPassword ? t("profile.changePassword") : t("profile.setPassword")}
                </Button>
              </div>
              <div className={sessionRowClass}>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#f8c9d4] text-[#a3263f]" aria-hidden="true">
                  <LogOut className="size-5" strokeWidth={2} />
                </span>
                <h3 className="min-w-0 flex-1 text-sm font-semibold text-[var(--color-ink)]">{t("profile.sessionTitle")}</h3>
                <LoadingActionForm action={logout}>
                  <Button
                    type="submit"
                    variant="destructive"
                    className="min-h-10 shrink-0 px-4 active:scale-[0.96]"
                    disabled={pending}
                  >
                    {t("profile.signOut")}
                  </Button>
                </LoadingActionForm>
              </div>
            </div>
          </section>
          </div>

          {leftFooter ? <div id="sidebar" className="scroll-mt-6">{leftFooter}</div> : null}

          {dirty ? (
            <div
              role="status"
              className="sticky bottom-4 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[22px] bg-[var(--color-ink-solid)] py-3 pl-5 pr-3 text-white shadow-lg max-md:bottom-24"
            >
              <span className="size-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
              <p className="min-w-0 flex-1 basis-40 text-sm font-semibold">{t("profile.unsavedChanges")}</p>
              <Button
                type="button"
                variant="outline"
                className="min-h-10 border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
                disabled={pending}
                onClick={() => {
                  setDisplayName(saved.name);
                  setSelectedAvatar(saved.avatar);
                }}
              >
                {t("profile.discard")}
              </Button>
              <Button
                type="submit"
                form="profile-form"
                className={cn(actionButtonClass, "bg-[var(--color-lime)] text-[var(--color-ink)] hover:bg-[var(--color-lime)]/90")}
                disabled={pending}
              >
                {t("profile.saveProfile")}
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      <ChangePasswordDialog
        open={passwordOpen}
        onOpenChange={(open) => {
          setPasswordOpen(open);
          if (!open) setPasswordServerErrors({});
        }}
        hasPassword={hasPassword}
        pending={pending}
        serverErrors={passwordServerErrors}
        onFieldEdit={() =>
          setPasswordServerErrors((prev) => (Object.keys(prev).length > 0 ? {} : prev))
        }
        onSubmit={(formData) =>
          start(async () => {
            setPasswordServerErrors({});
            try {
              await changeProfilePassword(formData);
              toast.success(t("profile.passwordUpdated"));
              setPasswordOpen(false);
            } catch (e) {
              const message = e instanceof Error ? e.message : t("common.somethingWrong");
              const mapped = mapProfilePasswordError(message, t);
              setPasswordServerErrors({ [mapped.field]: mapped.text });
            }
          })
        }
      />
    </div>
  );
}
