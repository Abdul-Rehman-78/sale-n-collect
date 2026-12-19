"use client";

import { useGlobalLoading } from "@/components/loading/loading-provider";

import { AppLink as Link } from "@/components/loading/app-link";
import { useState, useTransition } from "react";
import Image from "next/image";
import { Lock, Mail } from "lucide-react";
import { completePasswordReset, requestPasswordReset } from "@/actions/password-reset";
import { AUTH_LOGOS } from "@/components/auth-invoice-artwork";
import { AuthFloatingField, SignInFloForm } from "@/components/ui/sign-in-flo";
import { VerificationCodeInput } from "@/components/ui/verification-code-input";
import { TurnstileField } from "@/components/turnstile-field";
import { PasswordRequirements } from "@/components/password/password-requirements";
import { PasswordStrengthMeter } from "@/components/password/password-strength-meter";
import { isPasswordPolicyMet, validateNewPassword } from "@/lib/password-policy";
import { getServerActionErrorMessage, isNextRedirectError } from "@/lib/server-action-errors";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";

type Step = "email" | "code";

export function ForgotPasswordForm({ desktopMinimal = false }: { desktopMinimal?: boolean }) {
  const { copy, serverMessage } = useAuthFlow();
  const f = copy.forgot;
  const [codeDescriptionBefore, codeDescriptionAfter = ""] = f.descriptionCode.split("{email}");
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [devCode, setDevCode] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useGlobalLoading(pending && step === "code", "loading.resettingPassword");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  return (
    <div className="auth-form">
      {desktopMinimal ? (
        <div className="auth-minimal-card-head">
          <Link href="/" className="auth-minimal-logo" aria-label={copy.brand.homeLabel}>
            <Image src={AUTH_LOGOS.cube} alt="" width={56} height={56} unoptimized priority />
          </Link>
          <h1 className="auth-minimal-heading">{f.title}</h1>
          {step === "code" ? (
            <p className="auth-minimal-sub">
              {codeDescriptionBefore}
              <span className="font-medium text-[var(--color-ink)]">{email}</span>
              {codeDescriptionAfter}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="auth-form-header">
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-muted-on-field)]">
          {f.eyebrow}
        </p>
        <h1 className="auth-heading">{f.title}</h1>
        <p className="auth-description">
          {step === "email" ? (
            f.descriptionEmail
          ) : (
            <>
              {codeDescriptionBefore}
              <span className="font-medium text-[var(--color-ink)]">{email}</span>
              {codeDescriptionAfter}
            </>
          )}
        </p>
      </div>

      {step === "email" ? (
        <SignInFloForm
          pending={pending}
          error={error}
          errorId="forgot-password-error"
          submitLabel={f.sendCode}
          pendingLabel={f.sending}
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            setFieldErrors({});
            const form = new FormData(event.currentTarget);
            const enteredEmail = String(form.get("email") || "");
            const turnstileToken = String(
              event.currentTarget.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]')?.value || "",
            );

            start(async () => {
              try {
                const result = await requestPasswordReset({ email: enteredEmail, turnstileToken });
                if (!result.ok) {
                  const message = serverMessage(result.message);
                  setError(message);
                  if (result.message.toLowerCase().includes("email")) {
                    setFieldErrors({ email: message });
                  }
                  return;
                }
                setEmail(enteredEmail.trim().toLowerCase());
                setDevCode(result.devCode ?? null);
                setStep("code");
              } catch (e) {
                if (isNextRedirectError(e)) throw e;
                setError(serverMessage(getServerActionErrorMessage(e, f.errorUnableSendCode)));
              }
            });
          }}
        >
          <div className="auth-form-fields">
            <AuthFloatingField
              id="email"
              name="email"
              label={f.emailLabel}
              icon={Mail}
              type="email"
              autoComplete="email"
              placeholder={f.emailPlaceholder}
              dir="ltr"
              required
              disabled={pending}
              invalid={Boolean(fieldErrors.email)}
              error={fieldErrors.email}
              errorId="email-error"
            />
          </div>

          <TurnstileField />
        </SignInFloForm>
      ) : (
        <SignInFloForm
          pending={pending}
          error={error}
          errorId="forgot-password-error"
          submitLabel={f.updatePassword}
          pendingLabel={f.saving}
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            setFieldErrors({});
            const form = new FormData(event.currentTarget);
            const code = String(form.get("code") || "");
            const password = String(form.get("password") || "");
            const confirm = String(form.get("confirmPassword") || "");

            if (!isPasswordPolicyMet(password)) {
              const policyMsg = validateNewPassword(password) || f.errorPolicy;
              setFieldErrors({ password: serverMessage(policyMsg) });
              return;
            }
            if (password !== confirm) {
              setFieldErrors({ confirmPassword: copy.passwordCommon.mismatch });
              return;
            }

            start(async () => {
              try {
                const result = await completePasswordReset({ email, code, password });
                if (!result.ok) {
                  const message = serverMessage(result.message);
                  setError(message);
                  if (result.message.toLowerCase().includes("password")) {
                    setFieldErrors({ password: message });
                  }
                }
              } catch (e) {
                if (isNextRedirectError(e)) throw e;
                setError(serverMessage(getServerActionErrorMessage(e, f.errorUnableReset)));
              }
            });
          }}
        >
          {devCode ? (
            <p className="auth-notice">
              {f.devCode} <span className="font-mono font-medium">{devCode}</span>
            </p>
          ) : null}

          <div className="auth-form-fields">
            <div className="auth-float-group">
              <label htmlFor="code" className="auth-float-label">
                {f.codeLabel}
              </label>
              <VerificationCodeInput
                id="code"
                name="code"
                value={code}
                disabled={pending}
                invalid={Boolean(fieldErrors.code)}
                onChange={(nextCode) => {
                  setCode(nextCode);
                  if (fieldErrors.code) {
                    setFieldErrors((current) => {
                      const nextErrors = { ...current };
                      delete nextErrors.code;
                      return nextErrors;
                    });
                  }
                  setError(null);
                }}
              />
              {fieldErrors.code ? (
                <p id="code-error" className="auth-float-error" role="alert">
                  {fieldErrors.code}
                </p>
              ) : null}
            </div>

            <div>
              <AuthFloatingField
                id="password"
                name="password"
                label={f.newPasswordLabel}
                icon={Lock}
                type="password"
                showPasswordToggle
                autoComplete="new-password"
                required
                disabled={pending}
                invalid={Boolean(fieldErrors.password)}
                error={fieldErrors.password}
                errorId="password-error"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                aria-describedby="forgot-password-requirements forgot-password-strength"
              />
              <div className="mt-3 space-y-3">
                <div id="forgot-password-strength">
                  <PasswordStrengthMeter password={newPassword} />
                </div>
                <PasswordRequirements id="forgot-password-requirements" password={newPassword} />
              </div>
            </div>

            <div>
              <AuthFloatingField
                id="confirmPassword"
                name="confirmPassword"
                label={f.confirmLabel}
                icon={Lock}
                type="password"
                showPasswordToggle
                autoComplete="new-password"
                required
                disabled={pending}
                invalid={Boolean(fieldErrors.confirmPassword)}
                error={fieldErrors.confirmPassword}
                errorId="confirm-password-error"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              {confirmPassword.length > 0 ? (
                <p
                  className={
                    newPassword === confirmPassword
                      ? "mt-1.5 text-xs font-medium text-[var(--color-success-ink)]"
                      : "mt-1.5 text-xs font-medium text-destructive"
                  }
                  role="status"
                >
                  {newPassword === confirmPassword ? f.passwordsMatch : f.passwordsDoNotMatch}
                </p>
              ) : null}
            </div>
          </div>

          <div className="auth-code-actions mt-4">
            <button
              type="button"
              className="auth-label-link auth-inline-link inline-flex min-h-11 items-center"
              disabled={pending}
              onClick={() => {
                setStep("email");
                setCode("");
                setError(null);
                setDevCode(null);
              }}
            >
              {f.differentEmail}
            </button>
          </div>
        </SignInFloForm>
      )}

      {desktopMinimal ? (
        <Link href="/login" className="auth-minimal-outline-btn">
          {f.backToSignIn}
        </Link>
      ) : null}

      <div className={desktopMinimal ? "auth-code-actions auth-legacy-only mt-4" : "auth-code-actions mt-4"}>
        <Link href="/login" className="auth-label-link auth-inline-link inline-flex min-h-11 items-center">
          {f.backToSignIn}
        </Link>
      </div>
    </div>
  );
}
