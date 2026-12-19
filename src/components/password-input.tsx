"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ChangeEventHandler, type FocusEventHandler } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function PasswordInput({
  id,
  name,
  autoComplete,
  placeholder,
  required,
  disabled,
  invalid,
  className,
  value,
  onChange,
  onBlur,
  onFocus,
  "aria-describedby": ariaDescribedBy,
}: {
  id: string;
  name: string;
  autoComplete?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  value?: string;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  onBlur?: FocusEventHandler<HTMLInputElement>;
  onFocus?: FocusEventHandler<HTMLInputElement>;
  "aria-describedby"?: string;
}) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type={showPassword ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-invalid={invalid}
        aria-describedby={ariaDescribedBy}
        {...(value !== undefined ? { value } : {})}
        onChange={onChange}
        onBlur={onBlur}
        onFocus={onFocus}
        className={cn("pr-10", className)}
      />
      <button
        type="button"
        onClick={() => setShowPassword((value) => !value)}
        className="password-visibility-toggle absolute inset-y-0 right-0 flex w-10 items-center justify-center text-[var(--color-muted-on-field)] transition-colors hover:text-[var(--color-ink)]"
        aria-label={showPassword ? "Hide password" : "Show password"}
        aria-controls={id}
        aria-pressed={showPassword}
        disabled={disabled}
        suppressHydrationWarning
      >
        {showPassword ? (
          <EyeOff className="size-4" strokeWidth={1.65} />
        ) : (
          <Eye className="size-4" strokeWidth={1.65} />
        )}
      </button>
    </div>
  );
}
