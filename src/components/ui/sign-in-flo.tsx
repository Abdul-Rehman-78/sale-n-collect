"use client";

import { ArrowRight, Eye, EyeOff, type LucideIcon } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import {
  useState,
  useSyncExternalStore,
  type ComponentPropsWithRef,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuthFlow } from "@/lib/i18n/use-auth-flow";

/*
 * Presentational auth kit adapted from the sign-in-flo design.
 * It holds no auth logic: forms keep their own state, validation, and server
 * actions, and only render through these pieces. Styles live in
 * src/components/auth-page.css (ERP tokens: forest, field, ink, muted, lime).
 */

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function readReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function readServerReducedMotion() {
  return false;
}

export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribeReducedMotion, readReducedMotion, readServerReducedMotion);
}

export type AuthFloatingFieldProps = Omit<ComponentPropsWithRef<"input">, "type"> & {
  id: string;
  label: string;
  /** Optional leading icon inside the field. */
  icon?: LucideIcon;
  /** Optional control shown at the end of the label row (e.g. "Forgot password?"). */
  labelAction?: ReactNode;
  type?: "text" | "email" | "tel" | "password";
  showPasswordToggle?: boolean;
  invalid?: boolean;
  error?: ReactNode;
  errorId?: string;
  className?: string;
};

/**
 * Labelled input (label above the field) with an optional leading icon, hover glow
 * that follows the pointer, and an optional show/hide toggle for passwords. Pass native input props
 * (name, required, autoComplete, onChange, value, inputMode, ...) straight through.
 */
export function AuthFloatingField({
  id,
  label,
  icon: Icon,
  labelAction,
  type = "text",
  showPasswordToggle = false,
  invalid = false,
  error,
  errorId,
  className,
  disabled,
  "aria-describedby": ariaDescribedBy,
  ...inputProps
}: AuthFloatingFieldProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [showPassword, setShowPassword] = useState(false);
  const { copy } = useAuthFlow();

  const isPassword = type === "password";
  const hasToggle = isPassword && showPasswordToggle;
  const inputType = isPassword && showPassword ? "text" : type;

  function handlePointerMove(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--glow-x", `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty("--glow-y", `${event.clientY - rect.top}px`);
  }

  return (
    <div className="auth-float-group">
      <div className="auth-float-label-row">
        <label htmlFor={id} className="auth-float-label">
          {label}
        </label>
        {labelAction}
      </div>
      <div
        className={cn("auth-float-field", className)}
        data-invalid={invalid ? "true" : undefined}
        onMouseMove={reducedMotion ? undefined : handlePointerMove}
      >
        {reducedMotion ? null : <div className="auth-float-glow" aria-hidden="true" />}
        {Icon ? <Icon className="auth-float-icon" strokeWidth={1.75} aria-hidden="true" /> : null}
        <input
          {...inputProps}
          id={id}
          type={inputType}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={error && errorId ? errorId : ariaDescribedBy}
          className={cn(
            "auth-float-input",
            Icon && "auth-float-input-icon",
            hasToggle && "auth-float-input-toggle"
          )}
          suppressHydrationWarning
        />
        {hasToggle ? (
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            className="auth-float-toggle"
            aria-label={showPassword ? copy.passwordCommon.hide : copy.passwordCommon.show}
            aria-controls={id}
            aria-pressed={showPassword}
            disabled={disabled}
            suppressHydrationWarning
          >
            {showPassword ? (
              <EyeOff className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Eye className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>
      {error ? (
        <p id={errorId} className="auth-float-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export type SignInFloFormProps = ComponentPropsWithRef<"form"> & {
  pending?: boolean;
  error?: string | null;
  errorId?: string;
  submitLabel: string;
  pendingLabel: string;
};

/**
 * Form shell: renders children (fields, hidden inputs, Turnstile), then the
 * form-level error, then the shimmering submit button. All native form props
 * (ref, action, onSubmit) are forwarded so the caller keeps its own submit logic.
 */
export function SignInFloForm({
  pending = false,
  error,
  errorId = "auth-form-error",
  submitLabel,
  pendingLabel,
  children,
  className,
  ...formProps
}: SignInFloFormProps) {
  return (
    <form {...formProps} noValidate aria-busy={pending} className={cn(className)}>
      {children}
      {error ? (
        <p id={errorId} className="auth-error" role="alert" tabIndex={-1}>
          {error}
        </p>
      ) : null}
      <Button type="submit" className="auth-submit auth-shimmer-btn" disabled={pending}>
        {pending ? <Spinner className="size-4" aria-hidden="true" /> : null}
        {pending ? pendingLabel : submitLabel}
        {!pending ? (
          <span className="auth-submit-arrow" aria-hidden="true">
            <ArrowRight className="size-4" strokeWidth={2.6} />
          </span>
        ) : null}
      </Button>
    </form>
  );
}
