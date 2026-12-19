import type { ImapPresetId } from "@/lib/email-center/imap-presets";

/** Copy keys for each IMAP preset row and dialog (org). Labels and hints are translated through t(). */
export const IMAP_PRESET_COPY_KEYS: Record<ImapPresetId, { label: string; hint: string }> = {
  hostinger: { label: "emailOrg.imapPreset.hostinger.label", hint: "emailOrg.imapPreset.hostinger.hint" },
  godaddy: { label: "emailOrg.imapPreset.godaddy.label", hint: "emailOrg.imapPreset.godaddy.hint" },
  outlook: { label: "emailOrg.imapPreset.outlook.label", hint: "emailOrg.imapPreset.outlook.hint" },
  gmail: { label: "emailOrg.imapPreset.gmail.label", hint: "emailOrg.imapPreset.gmail.hint" },
  custom: { label: "emailOrg.imapPreset.custom.label", hint: "emailOrg.imapPreset.custom.hint" },
};
