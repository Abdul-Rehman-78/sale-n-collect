"use client";

import { useGlobalLoading } from "@/components/loading/loading-provider";

import { AppLink as Link } from "@/components/loading/app-link";
import { useRef, useState, useTransition } from "react";
import { Building2, Hash, KeyRound, Lock, Mail, MapPin, Phone, User } from "lucide-react";
import { completeSignup, requestSignupOtp } from "@/actions/signup";
import { TurnstileField } from "@/components/turnstile-field";
import { Button } from "@/components/ui/button";
import { AuthFloatingField } from "@/components/ui/sign-in-flo";
import { getServerActionErrorMessage, isNextRedirectError } from "@/lib/server-action-errors";
import { signupOtpSchema, signupSchema } from "@/lib/validations/signup";
import { formatPhoneInputAsYouType } from "@/lib/phone";
import { formatNtnInputAsYouType } from "@/lib/format";

type Step = "details" | "verify" | "pending";

export function SignupForm() {
  const [step, setStep] = useState<Step>("details");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  useGlobalLoading(pending && step === "verify", "loading.creatingWorkspace");
  const [email, setEmail] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);
  const [sentViaWhatsApp, setSentViaWhatsApp] = useState(false);
  const [phoneInput, setPhoneInput] = useState("");
  const [ntnInput, setNtnInput] = useState("");
  const turnstileRef = useRef<HTMLDivElement>(null);

  function readDetails(form: HTMLFormElement) {
    return {
      name: String(new FormData(form).get("name") || ""),
      companyName: String(new FormData(form).get("companyName") || ""),
      address: String(new FormData(form).get("address") || ""),
      province: String(new FormData(form).get("province") || ""),
      ntn: String(new FormData(form).get("ntn") || ""),
      strn: String(new FormData(form).get("strn") || ""),
      email: String(new FormData(form).get("email") || ""),
      phone: String(new FormData(form).get("phone") || ""),
      password: String(new FormData(form).get("password") || ""),
    };
  }

  if (step === "pending" && pendingMessage) {
    return (
      <div className="w-full max-w-md">
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-muted-on-field)]">
            Amekit Sales and Collect
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-[-0.35px] text-[var(--color-ink)]">Almost there</h1>
          <p className="mt-4 text-sm text-[var(--color-ink)]">{pendingMessage}</p>
        </div>
        <Link
          href="/login"
          className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--color-forest)] px-4 py-3 text-sm font-medium text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-muted-on-field)]">
          Amekit Sales and Collect
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.35px] text-[var(--color-ink)]">Create account</h1>
        <p className="mt-2 text-sm text-[var(--color-muted-on-field)]">
          {step === "details"
            ? "Register your company to start FBR-compliant invoicing."
            : sentViaWhatsApp
              ? "Enter the verification code sent to your email and WhatsApp."
              : "Enter the verification code sent to your email."}
        </p>
      </div>

      {step === "details" ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            setFieldErrors({});
            setDevOtp(null);

            const values = readDetails(event.currentTarget);
            const parsed = signupSchema.safeParse(values);
            if (!parsed.success) {
              const nextErrors: Record<string, string> = {};
              for (const issue of parsed.error.issues) {
                const key = String(issue.path[0] || "form");
                if (!nextErrors[key]) nextErrors[key] = issue.message;
              }
              setFieldErrors(nextErrors);
              return;
            }

            const turnstileToken = String(
              event.currentTarget.querySelector<HTMLInputElement>('input[name="cf-turnstile-response"]')?.value || ""
            );

            start(async () => {
              try {
                const result = await requestSignupOtp({ ...parsed.data, turnstileToken });
                setEmail(result.email);
                setDevOtp(result.devOtp ?? null);
                setSentViaWhatsApp(Boolean(parsed.data.phone));
                setStep("verify");
              } catch (e) {
                setError(e instanceof Error ? e.message : "Unable to send verification code.");
              }
            });
          }}
        >
          <div className="flex flex-col gap-4">
            <AuthFloatingField
              id="name"
              name="name"
              label="Your name"
              icon={User}
              autoComplete="name"
              required
              disabled={pending}
              invalid={Boolean(fieldErrors.name)}
              error={fieldErrors.name}
              errorId="name-error"
            />
            <AuthFloatingField
              id="companyName"
              name="companyName"
              label="Company name"
              icon={Building2}
              autoComplete="organization"
              required
              disabled={pending}
              invalid={Boolean(fieldErrors.companyName)}
              error={fieldErrors.companyName}
              errorId="companyName-error"
            />
            <AuthFloatingField
              id="address"
              name="address"
              label="Business address"
              icon={MapPin}
              autoComplete="street-address"
              required
              disabled={pending}
              invalid={Boolean(fieldErrors.address)}
              error={fieldErrors.address}
              errorId="address-error"
            />
            <AuthFloatingField
              id="province"
              name="province"
              label="Province"
              icon={MapPin}
              required
              disabled={pending}
              invalid={Boolean(fieldErrors.province)}
              error={fieldErrors.province}
              errorId="province-error"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <AuthFloatingField
                id="ntn"
                name="ntn"
                label="NTN"
                icon={Hash}
                inputMode="numeric"
                required
                disabled={pending}
                value={ntnInput}
                onChange={(e) => setNtnInput(formatNtnInputAsYouType(e.target.value))}
                invalid={Boolean(fieldErrors.ntn)}
                error={fieldErrors.ntn}
                errorId="ntn-error"
              />
              <AuthFloatingField
                id="strn"
                name="strn"
                label="STRN (optional)"
                icon={Hash}
                inputMode="numeric"
                disabled={pending}
                invalid={Boolean(fieldErrors.strn)}
                error={fieldErrors.strn}
                errorId="strn-error"
              />
            </div>
            <AuthFloatingField
              id="email"
              name="email"
              type="email"
              label="Email"
              icon={Mail}
              autoComplete="email"
              required
              disabled={pending}
              invalid={Boolean(fieldErrors.email)}
              error={fieldErrors.email}
              errorId="email-error"
            />
            <AuthFloatingField
              id="phone"
              name="phone"
              type="tel"
              label="WhatsApp number"
              icon={Phone}
              inputMode="tel"
              autoComplete="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(formatPhoneInputAsYouType(e.target.value))}
              disabled={pending}
              invalid={Boolean(fieldErrors.phone)}
              error={fieldErrors.phone}
              errorId="phone-error"
            />
            <AuthFloatingField
              id="password"
              name="password"
              type="password"
              label="Password"
              icon={Lock}
              showPasswordToggle
              autoComplete="new-password"
              required
              disabled={pending}
              invalid={Boolean(fieldErrors.password)}
              error={fieldErrors.password}
              errorId="password-error"
            />
          </div>

          <div ref={turnstileRef}>
            <TurnstileField />
          </div>

          {error ? (
            <p className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            className="auth-shimmer-btn mt-6 w-full bg-[var(--color-forest)] text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90"
            disabled={pending}
          >
            {pending ? "Sending code…" : "Send verification code"}
          </Button>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            setFieldErrors({});

            const otp = String(new FormData(event.currentTarget).get("otp") || "");
            const parsed = signupOtpSchema.safeParse({ otp });
            if (!parsed.success) {
              setFieldErrors({ otp: parsed.error.issues[0]?.message || "Invalid code" });
              return;
            }

            start(async () => {
              try {
                const result = await completeSignup({ email, otp: parsed.data.otp });
                if (result?.ok === false) {
                  setError(result.message);
                  if (result.field) setFieldErrors({ [result.field]: result.message });
                  return;
                }
                if (result && "pendingApproval" in result && result.pendingApproval) {
                  setPendingMessage(result.message);
                  setStep("pending");
                }
              } catch (e) {
                if (isNextRedirectError(e)) throw e;
                setError(getServerActionErrorMessage(e, "Unable to create account."));
              }
            });
          }}
        >
          <p className="rounded-xl bg-[var(--color-field)] px-4 py-3 text-sm text-[var(--color-ink)]">
            Verification code sent to{" "}
            <span className="font-medium">{email}</span>
            {sentViaWhatsApp ? " and WhatsApp" : null}.
          </p>

          {devOtp ? (
            <p className="rounded-lg border border-dashed border-[var(--color-border-subtle)] px-3 py-2 text-xs text-muted-foreground">
              Development mode: your code is{" "}
              <span className="font-mono font-semibold text-[var(--color-ink)]">{devOtp}</span>
            </p>
          ) : null}

          <AuthFloatingField
            id="otp"
            name="otp"
            label="Verification code"
            icon={KeyRound}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            disabled={pending}
            invalid={Boolean(fieldErrors.otp)}
            error={fieldErrors.otp}
            errorId="otp-error"
          />

          {error ? (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex flex-col gap-3 pt-2">
            <Button
              type="submit"
              className="auth-shimmer-btn w-full bg-[var(--color-forest)] text-[var(--color-on-forest)] hover:bg-[var(--color-forest)]/90"
              disabled={pending}
            >
              {pending ? "Creating account…" : "Create account"}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setStep("details")}>
              Back
            </Button>
          </div>
        </form>
      )}

      <p className="mt-8 text-center text-sm text-[var(--color-muted-on-field)]">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-[var(--color-forest)] hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
