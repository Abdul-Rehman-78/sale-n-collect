/**
 * Company admin configuration access, as the superadmin sets it. PURE: no server imports, so the
 * client panel can use it too.
 *
 * Three areas, each with one answer for the company:
 * - Email: `CompanyEmailSettings.managementMode` (+ two exceptions, see access-rules.ts).
 * - WhatsApp: `CompanyWhatsAppConnection.managementMode`.
 * - AI: `CompanyAdminAiAccess.allowAdminManagement` (this file).
 *
 * `admin_managed` means the company runs the area. `superadmin_managed` means only the platform
 * changes it, and company users see it read-only. The superadmin always can change every area.
 */

import { ROLES } from "@/lib/auth/roles";

export const CONFIG_ACCESS_MODES = ["admin_managed", "superadmin_managed"] as const;
export type ConfigAccessMode = (typeof CONFIG_ACCESS_MODES)[number];

export function isConfigAccessMode(value: unknown): value is ConfigAccessMode {
  return typeof value === "string" && (CONFIG_ACCESS_MODES as readonly string[]).includes(value);
}

export type CompanyAdminAiAccess = {
  /** true = the company's admins and staff may change AI settings. false = platform-managed. */
  allowAdminManagement: boolean;
};

/** Companies with no stored AI access keep today's behaviour: their admins manage AI. */
export const DEFAULT_COMPANY_ADMIN_AI_ACCESS: CompanyAdminAiAccess = { allowAdminManagement: true };

export type AiAccessInputResult =
  | { ok: true; value: CompanyAdminAiAccess }
  | { ok: false; message: string };

export function normalizeAiAccessInput(input: unknown): AiAccessInputResult {
  if (!input || typeof input !== "object") {
    return { ok: false, message: "Choose whether company admins may change AI settings." };
  }
  const raw = (input as Record<string, unknown>).allowAdminManagement;
  if (typeof raw !== "boolean") {
    return { ok: false, message: "Choose whether company admins may change AI settings." };
  }
  return { ok: true, value: { allowAdminManagement: raw } };
}

/**
 * Whether a user may change AI settings for their company. The superadmin always may. Company
 * admins and staff may only when the platform has not locked AI.
 */
export function canChangeCompanyAi(
  role: string | null | undefined,
  access: CompanyAdminAiAccess,
): boolean {
  if (role === ROLES.SUPERADMIN) return true;
  if (role === ROLES.ADMIN || role === ROLES.STAFF) return access.allowAdminManagement;
  return false;
}

/** Owner label for a row: who changes the area today. */
export function ownerForMode(mode: ConfigAccessMode): "platform" | "company" {
  return mode === "superadmin_managed" ? "platform" : "company";
}

export function ownerForAi(access: CompanyAdminAiAccess): "platform" | "company" {
  return access.allowAdminManagement ? "company" : "platform";
}
