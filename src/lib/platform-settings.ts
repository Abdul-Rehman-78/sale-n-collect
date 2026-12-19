import { getPlatformSetting, setPlatformSetting } from "@/lib/app-settings";

export const PLATFORM_SETTINGS_KEY = "platform_settings";

export type PlatformSettings = {
  /** FBR environment new companies start in. */
  defaultFbrEnvironment: "sandbox" | "production";
  /** When on, self sign-ups wait for superadmin approval before they can sign in. */
  signupApprovalRequired: boolean;
  /** When off, the public /signup page is closed and onboarding is invite-only. */
  selfSignupEnabled: boolean;
  /** Invoice defaults copied into each new company. */
  defaultInvoiceNotesLabel: string;
  defaultInvoiceTaxRate: number;
  invitationExpiryHours: number;
};

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  defaultFbrEnvironment: "sandbox",
  signupApprovalRequired: false,
  selfSignupEnabled: false,
  defaultInvoiceNotesLabel: "Notes",
  defaultInvoiceTaxRate: 18,
  invitationExpiryHours: 72,
};

export async function getPlatformSettings(): Promise<PlatformSettings> {
  const raw = await getPlatformSetting(PLATFORM_SETTINGS_KEY);
  if (!raw) return DEFAULT_PLATFORM_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<PlatformSettings>;
    return normalizePlatformSettings(parsed);
  } catch {
    return DEFAULT_PLATFORM_SETTINGS;
  }
}

export async function savePlatformSettings(input: Partial<PlatformSettings>) {
  const next = normalizePlatformSettings({ ...(await getPlatformSettings()), ...input });
  await setPlatformSetting(PLATFORM_SETTINGS_KEY, JSON.stringify(next));
  return next;
}

export function normalizePlatformSettings(input: Partial<PlatformSettings>): PlatformSettings {
  const taxRate = Number(input.defaultInvoiceTaxRate);
  const expiry = Number(input.invitationExpiryHours);

  return {
    defaultFbrEnvironment: input.defaultFbrEnvironment === "production" ? "production" : "sandbox",
    signupApprovalRequired: Boolean(input.signupApprovalRequired),
    selfSignupEnabled: input.selfSignupEnabled === true,
    defaultInvoiceNotesLabel:
      input.defaultInvoiceNotesLabel?.trim() || DEFAULT_PLATFORM_SETTINGS.defaultInvoiceNotesLabel,
    defaultInvoiceTaxRate:
      Number.isFinite(taxRate) && taxRate >= 0 && taxRate <= 100
        ? taxRate
        : DEFAULT_PLATFORM_SETTINGS.defaultInvoiceTaxRate,
    invitationExpiryHours:
      Number.isFinite(expiry) && expiry >= 1 && expiry <= 720
        ? Math.round(expiry)
        : DEFAULT_PLATFORM_SETTINGS.invitationExpiryHours,
  };
}
