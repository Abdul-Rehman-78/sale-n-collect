"use client";

import { EmailProviderTile, type EmailProviderKey } from "@/components/email-center/ui";
import { useTr } from "@/components/email-center/org/org-primitives";
import { PLATFORM_SMTP_PRESETS, type PlatformSmtpPreset } from "@/lib/email-center/smtp-presets";
import { cn } from "@/lib/utils";

/** The custom-host tab. It has no preset: the user types the server. */
export const COMPANY_TAB_ID = "company";

type Props = {
  /** Preset id, COMPANY_TAB_ID for a custom host, or null when none is chosen. */
  selectedId: string | null;
  disabled: boolean;
  /** Called with the picked preset, or null for Company. */
  onPick: (preset: PlatformSmtpPreset | null) => void;
};

/** Provider logo tabs for the platform SMTP card: Hostinger, GoDaddy, Gmail, Outlook and Company. */
export function SmtpProviderTabs({ selectedId, disabled, onPick }: Props) {
  const t = useTr();
  return (
    <div role="group" aria-label={t("emailSuper.smtpTab.group")} className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {PLATFORM_SMTP_PRESETS.map((preset) => (
        <TabButton
          key={preset.id}
          selected={selectedId === preset.id}
          disabled={disabled}
          provider={preset.provider}
          label={t(`emailSuper.smtpTab.${preset.id}`)}
          onClick={() => onPick(preset)}
        />
      ))}
      <TabButton
        selected={selectedId === COMPANY_TAB_ID}
        disabled={disabled}
        provider="custom"
        label={t("emailSuper.smtpTab.company")}
        onClick={() => onPick(null)}
      />
    </div>
  );
}

function TabButton({
  selected,
  disabled,
  provider,
  label,
  onClick,
}: {
  selected: boolean;
  disabled: boolean;
  provider: EmailProviderKey;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-11 min-w-0 flex-col items-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-medium transition-colors disabled:opacity-50",
        selected
          ? "border-[var(--color-forest)] bg-[var(--color-field)]"
          : "border-[var(--color-border-subtle)] bg-card hover:bg-[var(--color-field)]",
      )}
    >
      <EmailProviderTile provider={provider} />
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}
