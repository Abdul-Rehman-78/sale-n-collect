"use client";

import { CheckCircle2, Circle, XCircle } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { getPasswordRequirements } from "@/lib/password-policy";
import { cn } from "@/lib/utils";

const REQUIREMENT_KEYS = [
  { key: "minLength" as const, messageKey: "password.requirement.minLength" },
  { key: "hasLetter" as const, messageKey: "password.requirement.letter" },
  { key: "hasNumber" as const, messageKey: "password.requirement.number" },
] as const;

/**
 * One checklist row. `met`: true = passing (green), false = failing,
 * null = not evaluated yet (neutral). `danger` makes a failing row red
 * (used for blocking checks like "different from current" and "matches").
 */
export function PasswordCheckItem({
  label,
  met,
  danger = false,
}: {
  label: string;
  met: boolean | null;
  danger?: boolean;
}) {
  const failing = met === false && danger;
  const Icon = met === true ? CheckCircle2 : failing ? XCircle : Circle;
  return (
    <span
      className={cn(
        "flex items-center gap-2",
        met === true
          ? "text-[var(--color-success-ink)]"
          : failing
            ? "text-destructive"
            : "text-[var(--color-muted-on-field)]",
      )}
    >
      <Icon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
      <span>{label}</span>
    </span>
  );
}

export function PasswordRequirements({
  password,
  id = "password-requirements",
  className,
  extraChecks = [],
}: {
  password: string;
  id?: string;
  className?: string;
  extraChecks?: { id: string; label: string; met: boolean | null; danger?: boolean }[];
}) {
  const { t } = useI18n();
  const requirements = getPasswordRequirements(password);
  const showNeutral = !password;

  return (
    <ul
      id={id}
      className={cn("space-y-1.5 text-sm", className)}
      aria-live="polite"
      aria-label={t("password.strength.label")}
    >
      {REQUIREMENT_KEYS.map(({ key, messageKey }) => (
        <li key={key}>
          <PasswordCheckItem label={t(messageKey)} met={showNeutral ? null : requirements[key]} />
        </li>
      ))}
      {extraChecks.map((check) => (
        <li key={check.id}>
          <PasswordCheckItem label={check.label} met={check.met} danger={check.danger} />
        </li>
      ))}
    </ul>
  );
}
