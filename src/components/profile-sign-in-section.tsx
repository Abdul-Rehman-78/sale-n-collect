"use client";

import { useState, useTransition } from "react";
import { useLoadingRouter as useRouter } from "@/components/loading/loading-provider";
import { Mail, Pencil, Plus, Unlink } from "lucide-react";
import { toast } from "sonner";
import { requestWhatsAppLink, unlinkWhatsApp, verifyWhatsAppLink } from "@/actions/profile";
import { useI18n } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { WhatsAppMonoIcon } from "@/components/ui/whatsapp-mono-icon";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { VerificationCodeInput } from "@/components/ui/verification-code-input";
import { formatDisplayPhone, formatPhoneInputAsYouType } from "@/lib/phone";
import { WHATSAPP_CHANNEL_ENABLED } from "@/components/document-send/send-channel";
import { cn } from "@/lib/utils";

const rowBase =
  "flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border border-dashed border-[var(--color-border-subtle)] bg-[var(--color-field)] px-3.5 py-2.5";
const emailRowClass = rowBase;
const linkedRowClass = rowBase;
const unlinkedRowClass = rowBase;
const iconTileClass = "flex size-10 shrink-0 items-center justify-center rounded-full";
const rowButtonClass =
  "min-h-10 shrink-0 border-[var(--color-control-border)] bg-card px-4 shadow-none active:scale-[0.96]";
const pillClass = "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide";
const panelClass =
  "flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-border-subtle)] bg-[var(--color-field)] p-4";
const primaryButtonClass = "min-h-11 w-full active:scale-[0.96]";
const quietButtonClass = "min-h-10 w-full text-muted-foreground active:scale-[0.96]";

function EmailTile() {
  return (
    <span className={cn(iconTileClass, "bg-[#f4a99a] text-[#8a2a1a]")} aria-hidden="true">
      <Mail className="size-5" strokeWidth={2} />
    </span>
  );
}

function WhatsAppTile({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        iconTileClass,
        active ? "bg-[#a8e6bf] text-[#145c33]" : "bg-[#c8cdd6] text-[#4a5160]",
      )}
      aria-hidden="true"
    >
      <WhatsAppMonoIcon className="size-6" />
    </span>
  );
}

export function ProfileSignInSection({
  email,
  phone,
  phoneLinked,
}: {
  email: string;
  phone: string;
  phoneLinked: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [linking, setLinking] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinked, setUnlinked] = useState(false);
  const [step, setStep] = useState<"number" | "code">("number");
  const [phoneInput, setPhoneInput] = useState(() => (phone ? formatPhoneInputAsYouType(phone) : "+92 "));
  const [linkedDisplay, setLinkedDisplay] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();

  const linked = !unlinked && (phoneLinked || linkedDisplay !== null);
  const shownPhone = linkedDisplay || (phoneLinked && phone ? phone : "");
  const phoneLabel = linked
    ? shownPhone.includes(" ")
      ? shownPhone
      : formatDisplayPhone(shownPhone)
    : t("profile.notLinked");

  function resetLink() {
    setLinking(false);
    setReplacing(false);
    setConfirmUnlink(false);
    setStep("number");
    setCode("");
  }

  function startChange() {
    setConfirmUnlink(false);
    setReplacing(true);
    setLinking(true);
    setStep("number");
    setCode("");
    setPhoneInput(shownPhone ? formatPhoneInputAsYouType(shownPhone) : "+92 ");
  }

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-base font-semibold text-balance text-[var(--color-ink)]">{t("profile.signInTitle")}</h2>
      </div>

      <div className="flex flex-col gap-2">
        <div className={emailRowClass}>
          <EmailTile />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium text-muted-foreground">{t("profile.signInEmail")}</p>
              <span className={cn(pillClass, "bg-[#e4edfd] text-[#1a4fb8]")}>{t("profile.signInPrimary")}</span>
            </div>
            <p className="mt-0.5 break-all text-sm text-[var(--color-ink)]">{email}</p>
          </div>
        </div>
        {WHATSAPP_CHANNEL_ENABLED ? (
        <>
        <div className={linked ? linkedRowClass : unlinkedRowClass}>
          <WhatsAppTile active={linked} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium text-muted-foreground">{t("profile.signInPhone")}</p>
              {linked ? (
                <span className={cn(pillClass, "bg-[#ddf6e6] text-[#0f6b34]")}>
                  <span className="size-1.5 animate-pulse rounded-full bg-[#16b655]" />
                  {t("profile.signInLinked")}
                </span>
              ) : (
                <span className={cn(pillClass, "bg-[#e8e7e2] text-[var(--color-ink-2)]")}>
                  <span className="size-1.5 rounded-full bg-[var(--color-ink-3)]" />
                  {t("profile.notLinked")}
                </span>
              )}
            </div>
            <p
              className={cn(
                "mt-0.5 text-sm",
                linked ? "whitespace-nowrap text-[var(--color-ink)]" : "text-[var(--color-muted-on-field)]",
              )}
            >
              {linked ? phoneLabel : t("profile.signInLinkHint")}
            </p>
          </div>
          {linked && !linking && !confirmUnlink ? (
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <Button
                type="button"
                variant="outline"
                className={cn(rowButtonClass, "flex-1 sm:flex-none")}
                disabled={pending}
                onClick={startChange}
              >
                <Pencil data-icon="inline-start" aria-hidden />
                {t("profile.changePhone")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-10 flex-1 shrink-0 px-4 active:scale-[0.96] sm:flex-none"
                disabled={pending}
                onClick={() => {
                  setLinking(false);
                  setConfirmUnlink(true);
                }}
              >
                <Unlink data-icon="inline-start" aria-hidden />
                {t("profile.unlinkPhone")}
              </Button>
            </div>
          ) : null}
          {!linked && !linking ? (
            <Button
              type="button"
              className="min-h-10 w-full shrink-0 px-4 active:scale-[0.96] sm:w-auto"
              disabled={pending}
              onClick={() => {
                setReplacing(false);
                setConfirmUnlink(false);
                setLinking(true);
                setStep("number");
                setPhoneInput(phone && !unlinked ? formatPhoneInputAsYouType(phone) : "+92 ");
              }}
            >
              {t("profile.linkPhone")}
              <Plus data-icon="inline-end" aria-hidden />
            </Button>
          ) : null}
        </div>
        </>
        ) : null}
      </div>

      {WHATSAPP_CHANNEL_ENABLED ? (
      <>
      {confirmUnlink && linked ? (
        <div className={panelClass}>
          <p className="text-sm text-pretty text-muted-foreground">{t("profile.unlinkPhoneHint")}</p>
          <Button
            type="button"
            variant="destructive"
            className={primaryButtonClass}
            disabled={pending}
            onClick={() => {
              start(async () => {
                const result = await unlinkWhatsApp();
                if (!result.ok) {
                  toast.error(result.message);
                  return;
                }
                setUnlinked(true);
                setLinkedDisplay(null);
                setPhoneInput("+92 ");
                resetLink();
                toast.success(t("profile.phoneUnlinked"));
                router.refresh({ feedback: "silent" });
              });
            }}
          >
            {t("profile.unlinkPhoneConfirm")}
          </Button>
          <Button type="button" variant="ghost" className={quietButtonClass} disabled={pending} onClick={() => setConfirmUnlink(false)}>
            {t("profile.linkPhoneCancel")}
          </Button>
        </div>
      ) : null}

      {linking && step === "number" ? (
        <form
          className={panelClass}
          onSubmit={(event) => {
            event.preventDefault();
            const entered = phoneInput;
            start(async () => {
              const result = await requestWhatsAppLink(entered);
              if (!result.ok) {
                toast.error(result.message);
                return;
              }
              setStep("code");
              toast.success(result.message || t("profile.linkPhoneSend"));
            });
          }}
        >
          <Field>
            <FieldLabel htmlFor="link-phone">{t("profile.linkPhoneNumber")}</FieldLabel>
            <Input
              id="link-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phoneInput}
              disabled={pending}
              className="h-11 bg-card px-3 text-base md:text-base"
              onChange={(event) => setPhoneInput(formatPhoneInputAsYouType(event.target.value))}
            />
          </Field>
          <Button type="submit" className={primaryButtonClass} disabled={pending}>
            {t("profile.linkPhoneSend")}
          </Button>
          <Button type="button" variant="ghost" className={quietButtonClass} disabled={pending} onClick={resetLink}>
            {t("profile.linkPhoneCancel")}
          </Button>
        </form>
      ) : null}

      {linking && step === "code" ? (
        <form
          className={panelClass}
          onSubmit={(event) => {
            event.preventDefault();
            start(async () => {
              const result = await verifyWhatsAppLink(phoneInput, code);
              if (!result.ok) {
                toast.error(result.message);
                return;
              }
              toast.success(replacing ? t("profile.phoneChanged") : t("profile.phoneLinked"));
              setUnlinked(false);
              setLinkedDisplay(phoneInput);
              resetLink();
              router.refresh({ feedback: "silent" });
            });
          }}
        >
          <Field>
            <FieldLabel htmlFor="link-phone-code">{t("profile.linkPhoneCode")}</FieldLabel>
            <VerificationCodeInput id="link-phone-code" value={code} disabled={pending} onChange={setCode} />
            <p className="text-sm text-pretty text-muted-foreground">
              {t("profile.linkPhoneCodeHint", { phone: phoneInput.trim() })}
            </p>
          </Field>
          <Button type="submit" className={primaryButtonClass} disabled={pending || code.length !== 6}>
            {t("profile.linkPhoneConfirm")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={quietButtonClass}
            disabled={pending}
            onClick={() => {
              start(async () => {
                const result = await requestWhatsAppLink(phoneInput);
                if (!result.ok) {
                  toast.error(result.message);
                  return;
                }
                setCode("");
                toast.success(result.message || t("profile.linkPhoneSend"));
              });
            }}
          >
            {t("profile.linkPhoneResend")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={quietButtonClass}
            disabled={pending}
            onClick={() => {
              setStep("number");
              setCode("");
            }}
          >
            {t("profile.linkPhoneChange")}
          </Button>
        </form>
      ) : null}
        </>
        ) : null}
    </section>
  );
}
