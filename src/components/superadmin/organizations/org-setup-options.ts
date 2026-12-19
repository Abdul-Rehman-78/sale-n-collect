/**
 * Rows of the superadmin "Add another send channel" block. PURE.
 *
 * Resend is one row. SMTP has one row per provider preset, so each row opens the
 * SMTP setup with that preset's host, port and TLS filled in. Nothing is saved
 * until the admin saves the draft.
 */
import type { EmailProviderKey } from "@/components/email-center/ui/email-provider-logo";
import { SMTP_PRESET_COPY_KEYS } from "@/components/email-center/org/smtp-preset-copy";
import { SMTP_PRESETS, type SmtpPreset } from "@/lib/email-center/smtp-presets";
import type { MessageKey } from "@/lib/i18n/message-keys";

/** Connection kinds an organization can set up from the superadmin screen. */
export type OrgSetupKind = "resend_send" | "smtp_send";

export type OrgSetupOption = {
  /** Unique row id, used for open state and element ids. */
  id: string;
  /** Connection the row saves to. */
  kind: OrgSetupKind;
  label: MessageKey;
  description: MessageKey;
  provider: EmailProviderKey;
  /** SMTP preset that pre-fills the setup form. Undefined for Resend. */
  preset?: SmtpPreset;
};

const RESEND_OPTION: OrgSetupOption = {
  id: "resend_send",
  kind: "resend_send",
  label: "emailSuper.company.route.resend_send",
  description: "emailSuper.org.setup_resend_description",
  provider: "resend",
};

/** One SMTP row per preset, in preset order. Labels and hints reuse the org preset copy. */
export function smtpPresetOptions(presets: readonly SmtpPreset[] = SMTP_PRESETS): OrgSetupOption[] {
  return presets.map((preset) => ({
    id: `smtp_send_${preset.id}`,
    kind: "smtp_send",
    label: SMTP_PRESET_COPY_KEYS[preset.id].label as MessageKey,
    description: SMTP_PRESET_COPY_KEYS[preset.id].hint as MessageKey,
    provider: preset.provider,
    preset,
  }));
}

/** Custom SMTP: any server, no preset. The form starts empty. */
export const CUSTOM_SMTP_OPTION: OrgSetupOption = {
  id: "smtp_send_custom",
  kind: "smtp_send",
  label: "emailSuper.org.custom_smtp_label",
  description: "emailSuper.org.setup_smtp_description",
  provider: "smtp",
};

/** Resend first, then the SMTP presets, then Custom SMTP. */
export function orgSetupOptions(presets: readonly SmtpPreset[] = SMTP_PRESETS): OrgSetupOption[] {
  return [RESEND_OPTION, ...smtpPresetOptions(presets), CUSTOM_SMTP_OPTION];
}

/** The option row for one id, or undefined. */
export function findOrgSetupOption(options: readonly OrgSetupOption[], id: string): OrgSetupOption | undefined {
  return options.find((option) => option.id === id);
}
