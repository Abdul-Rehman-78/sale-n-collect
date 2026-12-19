/**
 * IMAP provider presets for the custom mailbox (inbound) setup. PURE.
 *
 * A preset only pre-fills the IMAP form (host, port, TLS). Every preset uses
 * port 993 with TLS on. Hosts follow the Salesflow mapping (custom-mailbox-provider.ts):
 * the SMTP host of the same vendor maps to its IMAP host.
 */

export type ImapPresetId = "hostinger" | "godaddy" | "outlook" | "gmail" | "custom";

export type ImapPreset = {
  id: ImapPresetId;
  /** IMAP host. Empty for Custom, where the user types the host. */
  host: string;
  port: number;
  /** Always true for IMAP presets (implicit TLS on 993). */
  secure: boolean;
};

export const IMAP_PORT = 993;

export const IMAP_PRESETS: readonly ImapPreset[] = [
  { id: "hostinger", host: "imap.hostinger.com", port: IMAP_PORT, secure: true },
  { id: "godaddy", host: "imap.secureserver.net", port: IMAP_PORT, secure: true },
  { id: "outlook", host: "outlook.office365.com", port: IMAP_PORT, secure: true },
  { id: "gmail", host: "imap.gmail.com", port: IMAP_PORT, secure: true },
  { id: "custom", host: "", port: IMAP_PORT, secure: true },
];

/** Host, port and TLS for the IMAP form. Picking a preset fills these three fields only. */
export function imapPresetToFormValues(preset: ImapPreset): { host: string; port: string; secure: boolean } {
  return { host: preset.host, port: String(preset.port), secure: preset.secure };
}

export function getImapPreset(id: string): ImapPreset | undefined {
  return IMAP_PRESETS.find((preset) => preset.id === id);
}

/** Vendor preset for a host (SMTP or IMAP). Unknown hosts map to Custom. */
export function imapPresetIdForHost(host: string | null | undefined): ImapPresetId {
  const normalized = host?.trim().toLowerCase() ?? "";
  if (!normalized) return "custom";
  if (normalized.includes("hostinger")) return "hostinger";
  if (normalized.includes("godaddy") || normalized.includes("secureserver")) return "godaddy";
  if (
    normalized.includes("outlook") ||
    normalized.includes("office365") ||
    normalized.includes("hotmail") ||
    normalized.includes("live.com")
  ) {
    return "outlook";
  }
  if (normalized.includes("gmail") || normalized.includes("googlemail")) return "gmail";
  return "custom";
}

/**
 * The IMAP host to suggest for a configured SMTP host. Mirrors Salesflow's
 * deriveImapHostFromSmtpHost. Returns null when the host is empty or cannot be mapped.
 */
export function suggestedImapHostForSmtpHost(smtpHost: string | null | undefined): string | null {
  const normalized = smtpHost?.trim().toLowerCase() ?? "";
  if (!normalized) return null;
  const vendor = imapPresetIdForHost(normalized);
  if (vendor === "hostinger") {
    return normalized.startsWith("smtp.") ? normalized.replace(/^smtp\./, "imap.") : "imap.hostinger.com";
  }
  if (vendor === "godaddy") {
    if (normalized.startsWith("smtpout.")) return normalized.replace(/^smtpout\./, "imap.");
    if (normalized.startsWith("smtp.")) return normalized.replace(/^smtp\./, "imap.");
    return "imap.secureserver.net";
  }
  if (vendor === "gmail") return "imap.gmail.com";
  if (vendor === "outlook") {
    if (normalized.includes("office365")) return "outlook.office365.com";
    if (normalized.startsWith("smtp-mail.")) return normalized.replace(/^smtp-mail\./, "imap-mail.");
    return "imap-mail.outlook.com";
  }
  if (normalized.startsWith("smtp.")) return normalized.replace(/^smtp\./, "imap.");
  if (normalized.startsWith("smtpout.")) return normalized.replace(/^smtpout\./, "imap.");
  return null;
}
