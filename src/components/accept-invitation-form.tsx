"use client";

import { useGlobalLoading } from "@/components/loading/loading-provider";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { completeAcceptInvitation } from "@/actions/invitations";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordRequirements } from "@/components/password/password-requirements";
import { PasswordStrengthMeter } from "@/components/password/password-strength-meter";
import { isPasswordPolicyMet, validateNewPassword } from "@/lib/password-policy";
import { getServerActionErrorMessage, isNextRedirectError } from "@/lib/server-action-errors";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";

export function AcceptInvitationForm({
  token,
  email,
}: {
  token: string;
  email: string;
}) {
  const { copy, serverMessage } = useAuthFlow();
  const a = copy.invite;
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<"name" | "password", string>>>({});
  const [pending, start] = useTransition();
  useGlobalLoading(pending, "loading.creatingWorkspace");
  const formRef = useRef<HTMLFormElement>(null);
  const submitting = useRef(false);
  const focusTarget = useRef<string | null>(null);

  useEffect(() => {
    if (pending || !focusTarget.current) return;
    formRef.current?.querySelector<HTMLElement>(`#${focusTarget.current}`)?.focus();
    focusTarget.current = null;
  }, [fieldErrors, error, pending]);

  function clearFieldError(field: "name" | "password") {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const nextErrors = { ...current };
      delete nextErrors[field];
      return nextErrors;
    });
    setError(null);
  }

  return (
    <form
      ref={formRef}
      method="post"
      className="auth-form-fields"
      noValidate
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || submitting.current) return;
        const data = new FormData(event.currentTarget);
        setError(null);
        setFieldErrors({});

        const name = String(data.get("name") || "");
        const passwordValue = String(data.get("password") || "");
        const nextErrors: Partial<Record<"name" | "password", string>> = {};
        if (!name.trim()) nextErrors.name = a.nameRequired;
        if (!isPasswordPolicyMet(passwordValue)) {
          nextErrors.password = serverMessage(validateNewPassword(passwordValue) || a.errorPolicy);
        }
        if (Object.keys(nextErrors).length) {
          focusTarget.current = nextErrors.name ? "invite-name" : "invite-password";
          setFieldErrors(nextErrors);
          return;
        }

        submitting.current = true;
        start(async () => {
          try {
            const result = await completeAcceptInvitation({
              token,
              name,
              password: passwordValue,
            });
            if (!result.ok) {
              if (result.field) {
                focusTarget.current = `invite-${result.field}`;
                setFieldErrors({ [result.field]: serverMessage(result.message) });
              } else {
                focusTarget.current = "auth-invitation-error";
                setError(serverMessage(result.message));
              }
            }
          } catch (e) {
            if (isNextRedirectError(e)) throw e;
            focusTarget.current = "auth-invitation-error";
            setError(serverMessage(getServerActionErrorMessage(e, a.errorUnableAccept)));
          } finally {
            submitting.current = false;
          }
        });
      }}
    >
      <Field>
        <FieldLabel htmlFor="invite-email">{a.emailLabel}</FieldLabel>
        <Input id="invite-email" name="email" type="email" value={email} readOnly disabled />
      </Field>

      <Field data-invalid={Boolean(fieldErrors.name)}>
        <FieldLabel htmlFor="invite-name">{a.nameLabel}</FieldLabel>
        <Input
          id="invite-name"
          name="name"
          autoComplete="name"
          required
          disabled={pending}
          aria-invalid={Boolean(fieldErrors.name)}
          aria-describedby={fieldErrors.name ? "invite-name-error" : undefined}
          onChange={() => clearFieldError("name")}
        />
        {fieldErrors.name ? <FieldError id="invite-name-error">{fieldErrors.name}</FieldError> : null}
      </Field>

      <Field data-invalid={Boolean(fieldErrors.password)}>
        <FieldLabel htmlFor="invite-password">{a.passwordLabel}</FieldLabel>
        <PasswordInput
          id="invite-password"
          name="password"
          autoComplete="new-password"
          placeholder={a.passwordPlaceholder}
          required
          disabled={pending}
          invalid={Boolean(fieldErrors.password)}
          className="auth-password-input"
          aria-describedby="invite-password-requirements invite-password-strength"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            clearFieldError("password");
          }}
        />
        <div className="mt-3 space-y-3">
          <div id="invite-password-strength">
            <PasswordStrengthMeter password={password} />
          </div>
          <PasswordRequirements id="invite-password-requirements" password={password} />
        </div>
        {fieldErrors.password ? <FieldError id="invite-password-error">{fieldErrors.password}</FieldError> : null}
      </Field>

      {error ? (
        <p id="auth-invitation-error" className="auth-error" role="alert" tabIndex={-1}>
          {error}
        </p>
      ) : null}

      <Button
        type="submit"
        className="auth-submit"
        disabled={pending || !isPasswordPolicyMet(password)}
      >
        {pending ? <Spinner className="size-4" aria-hidden="true" /> : null}
        {pending ? a.submitting : a.submit}
        {!pending ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
      </Button>
    </form>
  );
}
