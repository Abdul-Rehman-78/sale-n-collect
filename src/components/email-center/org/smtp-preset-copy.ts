import type { SmtpPresetId } from "@/lib/email-center/smtp-presets";

/** Copy keys for each SMTP form tab. Labels and hints are translated through t(). */
export const SMTP_PRESET_COPY_KEYS: Record<SmtpPresetId, { label: string; hint: string }> = {
  hostinger: { label: "emailOrg.smtpPreset.hostinger.label", hint: "emailOrg.smtpPreset.hostinger.hint" },
  godaddy: { label: "emailOrg.smtpPreset.godaddy.label", hint: "emailOrg.smtpPreset.godaddy.hint" },
  outlook: { label: "emailOrg.smtpPreset.outlook.label", hint: "emailOrg.smtpPreset.outlook.hint" },
  gmail: { label: "emailOrg.smtpPreset.gmail.label", hint: "emailOrg.smtpPreset.gmail.hint" },
};
