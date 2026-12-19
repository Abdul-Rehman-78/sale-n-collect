"use client";

import { useRef, useState, useTransition } from "react";
import { Check, Dices, ImagePlus, Send } from "lucide-react";
import { toast } from "sonner";
import {
  inviteCompanyUserForSuperadmin,
  resetCompanyUserPasswordForSuperadmin,
} from "@/actions/superadmin-company-access";
import { PasswordInput } from "@/components/password-input";
import { PasswordRequirements } from "@/components/password/password-requirements";
import { PasswordStrengthMeter } from "@/components/password/password-strength-meter";
import { CopyInvitationLinkButton } from "@/components/superadmin/company-users/copy-invitation-link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  ERP_FORM_FIELD,
  ERP_FORM_PRIMARY_BTN,
  ErpFormDialog,
  ErpFormField,
  ErpFormSummaryRow,
} from "@/components/ui/erp-form-dialog";
import { ErpAsideIdentity } from "@/components/ui/erp-dialog-aside";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DicebearAvatar } from "@/components/dicebear-avatar";
import { DEFAULT_AVATAR_STYLE, avatarStyleBackgroundColor } from "@/lib/avatar-styles";
import { dicebearNotionistsUrl } from "@/lib/dicebear";
import {
  DEFAULT_AVATAR_SEEDS,
  avatarFileToDataUrl,
    randomAvatarSeeds,
  type AvatarChoice,
} from "@/lib/avatar-choice";
import { cn } from "@/lib/utils";
import { formatPhoneInputAsYouType, isValidPhone } from "@/lib/phone";
import { isPasswordPolicyMet } from "@/lib/password-policy";

const FORM_ID = "access-invite-admin-form";
const FACE_BACKGROUND = `#${avatarStyleBackgroundColor(DEFAULT_AVATAR_STYLE)}`;
const AVATAR_MODES: { id: AvatarChoice["mode"]; label: string }[] = [
  { id: "generate", label: "Generate" },
  { id: "upload", label: "Upload" },
  { id: "initials", label: "Initials" },
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Invite a company admin by email. The link is single-use and is shown once. */
export function InviteAdminDialog({
  tenantId,
  companyName,
  open,
  onOpenChange,
  onInvited,
}: {
  tenantId: string;
  companyName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInvited: (invitationId: string) => void;
}) {
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<AvatarChoice>({ mode: "generate", seed: DEFAULT_AVATAR_SEEDS[0] });
  const [avatarSeeds, setAvatarSeeds] = useState<string[]>(DEFAULT_AVATAR_SEEDS);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [sent, setSent] = useState<{ acceptUrl: string; email: string; emailSent: boolean } | null>(null);

  function close() {
    onOpenChange(false);
    setEmail("");
    setPhone("");
    setError(null);
    setSent(null);
    setAvatar({ mode: "generate", seed: DEFAULT_AVATAR_SEEDS[0] });
    setAvatarSeeds(DEFAULT_AVATAR_SEEDS);
    setAvatarError(null);
  }

  function shuffleAvatars() {
    const seeds = randomAvatarSeeds();
    setAvatarSeeds(seeds);
    setAvatar({ mode: "generate", seed: seeds[0]! });
  }

  function selectAvatarMode(id: AvatarChoice["mode"]) {
    setAvatarError(null);
    if (id === "upload") return fileInputRef.current?.click();
    if (id === "initials") return setAvatar({ mode: "initials" });
    setAvatar({ mode: "generate", seed: avatarSeeds[0] ?? "aurora" });
  }

  async function onFileChosen(file: File | undefined) {
    if (!file) return;
    try {
      const image = await avatarFileToDataUrl(file);
      setAvatarError(null);
      setAvatar({ mode: "upload", image });
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "This image could not be used.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    const cleanPhone = phone.trim();
    if (cleanPhone && !isValidPhone(cleanPhone)) {
      setError("Enter a valid WhatsApp number, or leave it blank.");
      return;
    }
    setError(null);
    start(async () => {
      const result = await inviteCompanyUserForSuperadmin({
        tenantId,
        email: cleanEmail,
        role: "admin",
        phone: cleanPhone || undefined,
        avatar,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success(result.emailSent ? "Invitation sent" : "Invitation created");
      if (!result.emailSent && result.emailWarning) toast.message(result.emailWarning);
      if (result.whatsappWarning) toast.message(result.whatsappWarning);
      setSent({ acceptUrl: result.acceptUrl, email: cleanEmail, emailSent: result.emailSent });
      onInvited(result.invitationId);
    });
  }

  const shownEmail = sent?.email ?? email.trim();

  const aside = (
    <>
      <ErpAsideIdentity
        name={shownEmail || "New admin"}
        sub={companyName}
        avatar={
          <DicebearAvatar
            userId="invite-admin-preview"
            avatarStyle={DEFAULT_AVATAR_STYLE}
            choice={avatar}
            size={44}
            fallbackInitial={shownEmail.split("@")[0] || "Admin"}
            className="size-11"
          />
        }
      />
      <div className="divide-y divide-white/15 rounded-2xl bg-white/10 px-4">
        <ErpFormSummaryRow label="Role" value="Admin" />
        <ErpFormSummaryRow label="Company" value={companyName} />
      </div>
    </>
  );

  return (
    <ErpFormDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      title={sent ? "Invitation ready" : "Invite admin"}
      description="Invite a company admin by email."
      aside={aside}
      busy={pending}
      busyLabel="Sending…"
      submitLabel="Send invitation"
      submitIcon={<Send className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />}
      submitFormId={sent ? undefined : FORM_ID}
      footer={
        sent ? (
          <>
            <CopyInvitationLinkButton acceptUrl={sent.acceptUrl} />
            <Button type="button" className={ERP_FORM_PRIMARY_BTN} onClick={close}>
              <Check className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
              Done
            </Button>
          </>
        ) : undefined
      }
    >
      {sent ? (
        <div className="flex items-start gap-3.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-lime)] text-[#1d2b24]">
            <Check className="size-5" strokeWidth={2.6} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold">{sent.emailSent ? "Invitation emailed" : "Invitation created"}</p>
            <p className="mt-1 text-sm text-pretty text-muted-foreground">
              {sent.emailSent ? `Sent to ${sent.email}. ` : "The email could not be sent. "}
              The link is single-use and is not stored, so copy it now if you need it.
            </p>
          </div>
        </div>
      ) : (
        <form id={FORM_ID} onSubmit={submit} noValidate className="flex flex-col gap-5">
          {error ? (
            <div role="alert" className="rounded-[14px] border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          ) : null}
          <ErpFormField label="Email" htmlFor="access-invite-email" required>
            <Input
              id="access-invite-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="name@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={pending}
              className={ERP_FORM_FIELD}
              autoFocus
            />
          </ErpFormField>
          <ErpFormField label="WhatsApp number" htmlFor="access-invite-phone" optional>
            <Input
              id="access-invite-phone"
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(formatPhoneInputAsYouType(event.target.value))}
              disabled={pending}
              className={ERP_FORM_FIELD}
            />
          </ErpFormField>

          <div>
            <span className="mb-2 block text-[13px] font-semibold">
              Avatar <span className="ms-1.5 text-[12.5px] font-medium text-muted-foreground">Optional</span>
            </span>
            <div role="radiogroup" aria-label="Avatar type" className="grid grid-cols-3 gap-1 rounded-[14px] bg-[var(--color-field)] p-1">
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
                      "min-h-10 rounded-[10px] px-3 text-sm font-semibold transition-colors",
                      selected ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            {avatar.mode === "generate" ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {avatarSeeds.map((seed) => {
                  const selected = avatar.mode === "generate" && avatar.seed === seed;
                  return (
                    <button
                      key={seed}
                      type="button"
                      aria-pressed={selected}
                      aria-label="Use this face"
                      disabled={pending}
                      onClick={() => setAvatar({ mode: "generate", seed })}
                      className={cn(
                        "size-12 rounded-full p-0.5 transition-shadow",
                        selected ? "ring-2 ring-[var(--color-forest)]" : "ring-1 ring-border hover:ring-foreground/40",
                      )}
                    >
                      <img
                        src={dicebearNotionistsUrl(seed, { backgroundColor: FACE_BACKGROUND })}
                        alt=""
                        width={44}
                        height={44}
                        className="size-full rounded-full"
                      />
                    </button>
                  );
                })}
                <Button type="button" variant="outline" size="icon" disabled={pending} onClick={shuffleAvatars} aria-label="Shuffle faces" className="size-12 rounded-full">
                  <Dices className="size-5" aria-hidden />
                </Button>
              </div>
            ) : null}
            {avatar.mode === "initials" ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Shows the admin’s initials once they add their name.
              </p>
            ) : null}
            {avatar.mode === "upload" ? (
              <div className="mt-3 flex items-center gap-3">
                <Button type="button" variant="outline" disabled={pending} onClick={() => fileInputRef.current?.click()} className="h-10 rounded-[12px] px-4">
                  <ImagePlus className="size-4" aria-hidden />
                  Replace image
                </Button>
                <span className="text-xs text-muted-foreground">Cropped to a square.</span>
              </div>
            ) : null}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              aria-label="Upload avatar image"
              onChange={(event) => void onFileChosen(event.target.files?.[0])}
            />
            {avatarError ? <p role="alert" className="mt-2 text-sm text-destructive">{avatarError}</p> : null}
          </div>
        </form>
      )}
    </ErpFormDialog>
  );
}

/** Set a new password for one company admin. */
export function ResetPasswordDialog({
  tenantId,
  target,
  onClose,
}: {
  tenantId: string;
  target: { id: string; email: string } | null;
  onClose: () => void;
}) {
  const [pending, start] = useTransition();
  const [password, setPassword] = useState("");

  function close() {
    setPassword("");
    onClose();
  }

  function submit() {
    if (!target) return;
    start(async () => {
      const result = await resetCompanyUserPasswordForSuperadmin(tenantId, target.id, password.trim());
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Password updated");
      close();
    });
  }

  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && !pending && close()}>
      <DialogContent className="sm:max-w-md" showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle className="text-balance">Reset password</DialogTitle>
          <DialogDescription className="text-pretty">
            {target ? `Set a new password for ${target.email} (8+ characters with a letter and number).` : null}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Field>
            <FieldLabel htmlFor="access-new-password">New password</FieldLabel>
            <PasswordInput
              id="access-new-password"
              name="newPassword"
              autoComplete="new-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={pending}
              className="h-10 min-h-10"
            />
            <div className="mt-3 space-y-3">
              <PasswordStrengthMeter password={password} />
              <PasswordRequirements password={password} />
            </div>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-10" disabled={pending} onClick={close}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-10" disabled={pending || !isPasswordPolicyMet(password.trim())}>
              Save password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
