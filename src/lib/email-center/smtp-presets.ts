/**
 * SMTP provider presets for the org SMTP form. PURE.
 *
 * A preset only fills the SMTP form (host, port, TLS) and is shown as a tab in that
 * form. Nothing is saved until the user saves. Outlook is a preset of the SMTP route
 * (smtp_send), not a separate route. Gmail is not a preset: it connects through OAuth.
 */
import type { EmailProviderKey } from "@/components/email-center/ui/email-provider-logo";

export type SmtpPresetId = "hostinger" | "godaddy" | "outlook" | "gmail";

export type SmtpPreset = {
  id: SmtpPresetId;
  /** English label. The UI translates it through the copy keys. */
  label: string;
  /** Logo for the provider. */
  provider: EmailProviderKey;
  host: string;
  port: number;
  /** true = implicit TLS (SSL, port 465). false = STARTTLS on the port. */
  secure: boolean;
  /** English hint. The UI translates it through the copy keys. */
  hint: string;
};

/** The SMTP form tabs. A host that matches none of them is a custom SMTP server. */
export const SMTP_PRESETS: readonly SmtpPreset[] = [
  {
    id: "hostinger",
    label: "Hostinger",
    provider: "hostinger",
    host: "smtp.hostinger.com",
    port: 465,
    secure: true,
    hint: "Hostinger business email. SSL on port 465.",
  },
  {
    id: "godaddy",
    label: "GoDaddy",
    provider: "godaddy",
    host: "smtpout.secureserver.net",
    port: 465,
    secure: true,
    hint: "GoDaddy email accounts. SSL on port 465.",
  },
  {
    id: "outlook",
    label: "Outlook / Microsoft 365",
    provider: "outlook",
    host: "smtp.office365.com",
    port: 587,
    secure: false,
    hint: "Outlook or Microsoft 365 mailboxes.",
  },
  {
    id: "gmail",
    label: "Gmail",
    provider: "gmail",
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    hint: "Gmail or Google Workspace. Use an App Password. SSL on port 465.",
  },
];

/**
 * Tabs of the platform SMTP route: the org presets plus Gmail. Gmail here is plain SMTP
 * with an App Password (the org form uses OAuth for Gmail instead). "Company" is not a
 * preset: it is the custom host the user types.
 */
export type PlatformSmtpPresetId = SmtpPresetId | "gmail";

export type PlatformSmtpPreset = Omit<SmtpPreset, "id"> & { id: PlatformSmtpPresetId };

const GMAIL_SMTP_PRESET: PlatformSmtpPreset = {
  id: "gmail",
  label: "Gmail",
  provider: "gmail",
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  hint: "Gmail or Google Workspace. Use an App Password. SSL on port 465.",
};

export const PLATFORM_SMTP_PRESETS: readonly PlatformSmtpPreset[] = [
  ...SMTP_PRESETS.filter((preset) => preset.id === "hostinger" || preset.id === "godaddy"),
  GMAIL_SMTP_PRESET,
  ...SMTP_PRESETS.filter((preset) => preset.id === "outlook"),
];

/** The platform preset whose host matches, or undefined for a custom host. */
export function platformPresetForHost(host: string): PlatformSmtpPreset | undefined {
  const value = host.trim().toLowerCase();
  if (!value) return undefined;
  return PLATFORM_SMTP_PRESETS.find((preset) => preset.host === value);
}

/** The port that always uses implicit TLS. Any other port uses STARTTLS or plain. */
export const IMPLICIT_TLS_PORT = 465;

/** The preset with this id, or undefined for an unknown id. */
export function getSmtpPreset(id: string): SmtpPreset | undefined {
  return SMTP_PRESETS.find((preset) => preset.id === id);
}

/** The preset whose host matches (ignoring case and spaces), or undefined for a custom host. */
export function presetForHost(host: string): SmtpPreset | undefined {
  const value = host.trim().toLowerCase();
  if (!value) return undefined;
  return SMTP_PRESETS.find((preset) => preset.host === value);
}

/** Host, port and TLS for the form. Picking a preset fills these three fields only. */
export function presetToFormValues(preset: Pick<SmtpPreset, "host" | "port" | "secure">): { host: string; port: string; secure: boolean } {
  return {
    host: preset.host,
    port: String(preset.port),
    secure: preset.secure,
  };
}

/** True when the port uses implicit TLS, so TLS is on and cannot be turned off. */
export function portForcesTls(port: string | number): boolean {
  return String(port).trim() === String(IMPLICIT_TLS_PORT);
}

/**
 * The form change for a typed port. Port 465 turns TLS on. Any other port keeps the
 * TLS value the user set. Digits only, at most five.
 */
export function applySmtpPortChange(current: { secure: boolean }, typedPort: string): { port: string; secure: boolean } {
  const port = typedPort.replace(/\D/g, "").slice(0, 5);
  return { port, secure: portForcesTls(port) ? true : current.secure };
}
