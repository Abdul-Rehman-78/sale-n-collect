"use client";

import { useI18n } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n/message-keys";
import { getPasswordStrength, type PasswordStrengthLabel } from "@/lib/password-policy";
import { cn } from "@/lib/utils";

const STRENGTH_MESSAGE: Record<Exclude<PasswordStrengthLabel, "empty">, MessageKey> = {
  weak: "password.strength.weak",
  fair: "password.strength.fair",
  good: "password.strength.good",
  strong: "password.strength.strong",
};

export function PasswordStrengthMeter({ password, className }: { password: string; className?: string }) {
  const { t } = useI18n();
  const { score, label } = getPasswordStrength(password);

  if (!password) return null;

  const labelKey = label === "empty" ? null : STRENGTH_MESSAGE[label];

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[var(--color-muted-on-field)]">{t("password.strength.label")}</span>
        {labelKey ? (
          <span className="font-semibold text-[var(--color-ink)]">{t(labelKey)}</span>
        ) : null}
      </div>
      <div className="flex gap-1" role="meter" aria-valuenow={score} aria-valuemin={0} aria-valuemax={4}>
        {[1, 2, 3, 4].map((segment) => (
          <div
            key={segment}
            className={cn(
              "h-1.5 flex-1 rounded-full transition-colors duration-200",
              score >= segment ? "bg-[var(--color-ink)]" : "bg-[var(--color-border-subtle)]",
            )}
          />
        ))}
      </div>
    </div>
  );
}
