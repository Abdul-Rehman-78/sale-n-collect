"use client";

import { useGlobalLoading } from "@/components/loading/loading-provider";

import { AppLink as Link } from "@/components/loading/app-link";
import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { Lock, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { login, requestLoginCode, verifyLoginCode } from "@/actions/auth";
import { TurnstileField } from "@/components/turnstile-field";
import { AuthFloatingField, SignInFloForm } from "@/components/ui/sign-in-flo";
import { VerificationCodeInput } from "@/components/ui/verification-code-input";
import { parseLoginIdentifier } from "@/lib/auth/parse-login-identifier";
import { formatDisplayPhone, formatPhoneInputAsYouType } from "@/lib/phone";
import { getServerActionErrorMessage, isNextRedirectError } from "@/lib/server-action-errors";
import { PwaInstallButton } from "@/components/pwa/pwa-provider";
import { AUTH_LOGOS } from "@/components/auth-invoice-artwork";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";

type AuthMethod = "password" | "otp";
type OtpStep = "identifier" | "code";

const RESEND_COOLDOWN_SECONDS = 30;

export function LoginForm({
  next,
  resetSuccess,
  desktopMinimal = false,
}: {
  next?: string;
  resetSuccess?: boolean;
  /** Enables centered minimal desktop header/buttons (>= 1024px); mobile (< 1024px) stays unchanged. */
  desktopMinimal?: boolean;
}) {
  const { copy, format, serverMessage } = useAuthFlow();
  const [method, setMethod] = useState<AuthMethod>("password");
  const [otpStep, setOtpStep] = useState<OtpStep>("identifier");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [destination, setDestination] = useState("");
  const [channel, setChannel] = useState<"email" | "phone">("email");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [pending, start] = useTransition();
  useGlobalLoading(pending && (method === "password" || otpStep === "code"), "loading.signingIn");
  const formRef = useRef<HTMLFormElement>(null);
  const submitting = useRef(false);
  const focusTarget = useRef<string | null>(null);

  useEffect(() => {
    if (pending || !focusTarget.current) return;
    formRef.current?.querySelector<HTMLElement>(`#${focusTarget.current}`)?.focus();
    focusTarget.current = null;
  }, [fieldErrors, error, pending, method, otpStep]);

  const resendSeconds = Math.max(0, Math.ceil((resendAvailableAt - now) / 1000));
  useEffect(() => {
    if (resendAvailableAt <= Date.now()) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= resendAvailableAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAvailableAt]);

  function switchMethod(nextMethod: AuthMethod) {
    setMethod(nextMethod);
    setOtpStep("identifier");
    setCode("");
    setError(null);
    setFieldErrors({});
    setDevCode(null);
    focusTarget.current = "identifier";
  }

  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const nextErrors = { ...current };
      delete nextErrors[field];
      return nextErrors;
    });
    setError(null);
  }

  function turnstileToken() {
    return (
      formRef.current?.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]')?.value || ""
    );
  }

  function onIdentifierChange(value: string) {
    // Only a value made of phone characters is formatted as a number. Anything with a letter stays as typed.
    const looksLikePhone = /^[+\d\s().-]*$/.test(value);
    setIdentifier(value.includes("@") || !looksLikePhone ? value : formatPhoneInputAsYouType(value));
    clearFieldError("identifier");
  }

  const codeDestination = channel === "phone" ? formatDisplayPhone(destination) : destination;
  const codeHint = destination
    ? format(copy.login.codeSentTo, { destination: codeDestination })
    : copy.login.codeFallback;

  const submitLabel =
    method === "password"
      ? copy.login.submitSignIn
      : otpStep === "identifier"
        ? copy.login.submitSendCode
        : copy.login.submitVerify;
  const pendingLabel =
    method === "password"
      ? copy.login.pendingSignIn
      : otpStep === "identifier"
        ? copy.login.pendingSendCode
        : copy.login.pendingVerify;

  function sendCode(rawIdentifier: string) {
    const parsed = parseLoginIdentifier(rawIdentifier);
    if (!parsed.ok) {
      focusTarget.current = "identifier";
      setFieldErrors({ identifier: parsed.error });
      return;
    }
    const formData = new FormData();
    formData.set("identifier", parsed.value);
    formData.set("cf-turnstile-response", turnstileToken());
    if (next) formData.set("next", next);

    submitting.current = true;
    start(async () => {
      try {
        const result = await requestLoginCode(formData);
        if (!result.ok) {
          focusTarget.current = "auth-login-error";
          setError(serverMessage(result.message));
          return;
        }
        setChannel(result.channel);
        setDestination(result.destination);
        setDevCode(result.devCode ?? null);
        setCode("");
        setOtpStep("code");
        setNow(Date.now());
        setResendAvailableAt(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
        focusTarget.current = "code";
      } catch (e) {
        if (isNextRedirectError(e)) throw e;
        focusTarget.current = "auth-login-error";
        setError(serverMessage(getServerActionErrorMessage(e, copy.login.errorUnableSendCode)));
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <div className="auth-form">
      {desktopMinimal ? (
        <div className="auth-minimal-card-head">
          <Link href="/" className="auth-minimal-logo" aria-label={copy.brand.homeLabel}>
            <Image src={AUTH_LOGOS.cube} alt="" width={56} height={56} unoptimized priority />
          </Link>
          {method === "otp" && otpStep === "code" ? (
            <>
              <h1 className="auth-minimal-heading">
                {channel === "phone" ? copy.login.checkWhatsapp : copy.login.checkEmail}
              </h1>
              <p className="auth-minimal-sub">{codeHint}</p>
            </>
          ) : method === "otp" ? (
            <h1 className="auth-minimal-heading">{copy.login.headingCode}</h1>
          ) : (
            <h1 className="auth-minimal-heading">{copy.login.minimalHeading}</h1>
          )}
        </div>
      ) : null}

      <div className="auth-form-header">
        {method === "otp" && otpStep === "code" ? (
          <>
            <span className="auth-code-icon" aria-hidden="true">
              {channel === "phone" ? (
                <Image src={AUTH_LOGOS.whatsappMono} alt="" width={34} height={34} unoptimized />
              ) : (
                <Mail className="size-6" />
              )}
            </span>
            <h1 className="auth-heading">
              {channel === "phone" ? copy.login.checkWhatsapp : copy.login.checkEmail}
            </h1>
            <p className="auth-description">{codeHint}</p>
          </>
        ) : method === "otp" ? (
          <>
            <h1 className="auth-heading">{copy.login.headingCode}</h1>
            <p className="auth-description">{copy.login.descriptionCode}</p>
          </>
        ) : (
          <>
            <h1 className="auth-heading">{copy.login.headingSignIn}</h1>
            <p className="auth-description">{copy.login.descriptionSignIn}</p>
          </>
        )}
        {resetSuccess ? <p className="auth-notice">{copy.login.resetSuccess}</p> : null}
      </div>

      {!(method === "otp" && otpStep === "code") ? (
        <div role="tablist" aria-label={copy.login.methodLabel} className="auth-method-tabs">
          <button
            type="button"
            role="tab"
            aria-selected={method === "password"}
            data-active={method === "password" ? "true" : undefined}
            disabled={pending}
            onClick={() => switchMethod("password")}
          >
            <Lock className="size-[17px]" strokeWidth={2} aria-hidden="true" />
            {copy.login.tabPassword}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={method === "otp"}
            data-active={method === "otp" ? "true" : undefined}
            disabled={pending}
            onClick={() => switchMethod("otp")}
          >
            <MessageCircle className="size-[17px]" strokeWidth={2} aria-hidden="true" />
            {copy.login.tabCode}
          </button>
        </div>
      ) : null}

      <SignInFloForm
        ref={formRef}
        pending={pending}
        error={error}
        errorId="auth-login-error"
        submitLabel={submitLabel}
        pendingLabel={pendingLabel}
        onSubmit={(event) => {
          event.preventDefault();
          if (pending || submitting.current) return;
          setError(null);
          setFieldErrors({});

          if (method === "otp" && otpStep === "code") {
            if (!/^\d{6}$/.test(code.trim())) {
              focusTarget.current = "code";
              setFieldErrors({ code: copy.login.errorCodeDigits });
              return;
            }
            const formData = new FormData();
            formData.set("identifier", destination);
            formData.set("code", code.trim());
            if (next) formData.set("next", next);
            submitting.current = true;
            start(async () => {
              try {
                const result = await verifyLoginCode(formData);
                if (!result.ok) {
                  focusTarget.current = "auth-login-error";
                  setError(serverMessage(result.message));
                }
              } catch (e) {
                if (isNextRedirectError(e)) throw e;
                focusTarget.current = "auth-login-error";
                setError(serverMessage(getServerActionErrorMessage(e, copy.login.errorUnableSignIn)));
              } finally {
                submitting.current = false;
              }
            });
            return;
          }

          if (method === "otp") {
            sendCode(identifier);
            return;
          }

          const parsed = parseLoginIdentifier(identifier);
          if (!parsed.ok) {
            focusTarget.current = "identifier";
            setFieldErrors({ identifier: parsed.error });
            return;
          }
          if (!password) {
            focusTarget.current = "password";
            setFieldErrors({ password: copy.login.errorPasswordRequired });
            return;
          }

          const formData = new FormData();
          formData.set("identifier", parsed.value);
          formData.set("password", password);
          formData.set("cf-turnstile-response", turnstileToken());
          if (next) formData.set("next", next);

          submitting.current = true;
          start(async () => {
            try {
              const result = await login(formData);
              if (!result.ok) {
                focusTarget.current = "auth-login-error";
                setError(serverMessage(result.message));
              }
            } catch (e) {
              if (isNextRedirectError(e)) throw e;
              focusTarget.current = "auth-login-error";
              setError(serverMessage(getServerActionErrorMessage(e, copy.login.errorUnableSignIn)));
            } finally {
              submitting.current = false;
            }
          });
        }}
      >
        {next ? <input type="hidden" name="next" value={next} /> : null}

        <div className="auth-form-fields">
          {method === "otp" && otpStep === "code" ? (
            <div className="flex flex-col gap-2">
              <label htmlFor="code" className="auth-float-label">
                {copy.login.codeFieldLabel}
              </label>
              <VerificationCodeInput
                id="code"
                name="code"
                value={code}
                disabled={pending}
                invalid={Boolean(fieldErrors.code)}
                onChange={(next) => {
                  setCode(next);
                  clearFieldError("code");
                }}
              />
              {fieldErrors.code ? (
                <p id="code-error" className="auth-float-error" role="alert">
                  {fieldErrors.code}
                </p>
              ) : null}
              {devCode ? (
                <p className="auth-otp-hint">
                  {copy.login.devCode} <span className="font-mono font-medium">{devCode}</span>
                </p>
              ) : null}
            </div>
          ) : (
            <>
              <AuthFloatingField
                id="identifier"
                name="identifier"
                label={method === "otp" && desktopMinimal ? copy.login.minimalWhatsappLabel : copy.login.identifierLabel}
                icon={Mail}
                placeholder={copy.login.identifierPlaceholder}
                dir="ltr"
                type="text"
                inputMode="text"
                enterKeyHint={method === "password" ? "next" : "done"}
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={identifier}
                required
                disabled={pending}
                invalid={Boolean(fieldErrors.identifier)}
                error={fieldErrors.identifier}
                errorId="identifier-error"
                onChange={(event) => onIdentifierChange(event.target.value)}
              />
              {method === "password" ? (
                <AuthFloatingField
                  id="password"
                  name="password"
                  label={copy.login.passwordLabel}
                  icon={Lock}
                  labelAction={
                    <Link href="/forgot-password" className="auth-label-link auth-inline-link">
                      {copy.login.forgotPassword}
                    </Link>
                  }
                  type="password"
                  showPasswordToggle
                  enterKeyHint="done"
                  autoComplete="current-password"
                  value={password}
                  required
                  disabled={pending}
                  invalid={Boolean(fieldErrors.password)}
                  error={fieldErrors.password}
                  errorId="password-error"
                  onChange={(event) => {
                    setPassword(event.target.value);
                    clearFieldError("password");
                  }}
                />
              ) : null}
            </>
          )}
        </div>

        <TurnstileField />
      </SignInFloForm>

      {method === "password" ? (
        <>
          {desktopMinimal ? (
            <>
              <div className="auth-minimal-divider">{copy.login.minimalOrContinueWith}</div>
              <button
                type="button"
                className="auth-minimal-wa-btn"
                disabled={pending}
                onClick={() => switchMethod("otp")}
              >
                <span className="auth-minimal-wa-icon" aria-hidden="true">
                  <Image src={AUTH_LOGOS.whatsappMono} alt="" width={25} height={25} unoptimized />
                </span>
                {copy.login.minimalWhatsappCta}
              </button>
            </>
          ) : null}
          <div className={desktopMinimal ? "auth-legacy-only" : undefined}>
            <div className="auth-divider">{copy.login.noPasswordYet}</div>
            <button
              type="button"
              className="auth-secondary-btn"
              disabled={pending}
              onClick={() => switchMethod("otp")}
            >
              <span className="auth-wa-glyph" aria-hidden="true">
                <Image src={AUTH_LOGOS.whatsappMono} alt="" width={26} height={26} unoptimized />
              </span>
              {copy.login.getCodeCta}
            </button>
          </div>
        </>
      ) : null}

      {method === "otp" && desktopMinimal ? (
        <button
          type="button"
          className="auth-minimal-outline-btn"
          disabled={pending}
          onClick={() => switchMethod("password")}
        >
          {copy.login.minimalBackToPassword}
        </button>
      ) : null}

      {method === "otp" && otpStep === "code" ? (
        <>
          <div className="auth-code-actions mt-4">
            {resendSeconds > 0 ? (
              <span className="auth-resend-wait">
                {format(copy.login.resendIn, { time: `0:${String(resendSeconds).padStart(2, "0")}` })}
              </span>
            ) : (
              <button
                type="button"
                className="auth-label-link auth-inline-link inline-flex min-h-11 items-center"
                disabled={pending}
                onClick={() => sendCode(destination)}
              >
                {copy.login.sendNewCode}
              </button>
            )}
            <button
              type="button"
              className="auth-label-link auth-inline-link inline-flex min-h-11 items-center"
              disabled={pending}
              onClick={() => {
                setOtpStep("identifier");
                setCode("");
                setDevCode(null);
                setError(null);
                setFieldErrors({});
                focusTarget.current = "identifier";
              }}
            >
              {copy.login.differentIdentifier}
            </button>
          </div>
          <p className="auth-security-note">
            <ShieldCheck className="size-[18px]" aria-hidden="true" />
            {copy.login.neverShareCode}
          </p>
        </>
      ) : null}

      {!(method === "otp" && otpStep === "code") ? (
        <p className="auth-protected">
          <ShieldCheck className="size-[17px]" strokeWidth={2.2} aria-hidden="true" />
          <span>{copy.login.protectedSignIn}</span>
        </p>
      ) : null}

      <div className="mt-6 flex justify-center md:hidden">
        <PwaInstallButton className="w-full max-w-xs border-[var(--color-border-subtle)]" />
      </div>
    </div>
  );
}
