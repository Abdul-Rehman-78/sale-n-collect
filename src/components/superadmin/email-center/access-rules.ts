/**
 * Company email access rules: management mode and superadmin exceptions. PURE.
 *
 * - admin_managed: the company admin runs email setup. Both exceptions are off.
 * - superadmin_managed: only the superadmin changes setup. The exceptions below
 *   can open a narrow path back to the company admin.
 *
 * Switching to admin_managed clears both exceptions. The stored mode is what the
 * company page shows. A missing settings row reads as admin_managed.
 */

import {
  MANAGEMENT_MODES,
  type CompanyEmailSettingsRow,
  type ManagementMode,
} from "@/lib/email-center/contracts";

export type CompanyAccessPolicy = {
  managementMode: ManagementMode;
  /** Company admin may reconnect Gmail OAuth. Only meaningful in superadmin_managed mode. */
  allowGmailOAuth: boolean;
  /** Company admin may pick a ready route. Only meaningful in superadmin_managed mode. */
  allowReadyRouteSelection: boolean;
};

export type AccessPolicyError = "invalid_mode";

export function isManagementMode(value: unknown): value is ManagementMode {
  return typeof value === "string" && (MANAGEMENT_MODES as readonly string[]).includes(value);
}

/** Exceptions are shown and editable only in superadmin_managed mode. */
export function exceptionsVisible(mode: ManagementMode): boolean {
  return mode === "superadmin_managed";
}

/**
 * Normalizes an access change. Admin-managed forces both exceptions off.
 * Superadmin-managed keeps the requested exceptions (missing values fall back to current).
 */
export function normalizeAccessPolicy(
  input: {
    managementMode: unknown;
    allowGmailOAuth?: unknown;
    allowReadyRouteSelection?: unknown;
  },
  current: Pick<CompanyAccessPolicy, "allowGmailOAuth" | "allowReadyRouteSelection"> = {
    allowGmailOAuth: false,
    allowReadyRouteSelection: false,
  },
): { ok: true; value: CompanyAccessPolicy } | { ok: false; error: AccessPolicyError } {
  if (!isManagementMode(input.managementMode)) return { ok: false, error: "invalid_mode" };
  if (input.managementMode === "admin_managed") {
    return {
      ok: true,
      value: { managementMode: "admin_managed", allowGmailOAuth: false, allowReadyRouteSelection: false },
    };
  }
  return {
    ok: true,
    value: {
      managementMode: "superadmin_managed",
      allowGmailOAuth:
        typeof input.allowGmailOAuth === "boolean" ? input.allowGmailOAuth : current.allowGmailOAuth,
      allowReadyRouteSelection:
        typeof input.allowReadyRouteSelection === "boolean"
          ? input.allowReadyRouteSelection
          : current.allowReadyRouteSelection,
    },
  };
}

/** The policy the company page shows: the stored values, or admin_managed with no exceptions when no row exists. */
export function accessPolicyFromSettings(row: CompanyEmailSettingsRow | null): CompanyAccessPolicy {
  if (!row) {
    return { managementMode: "admin_managed", allowGmailOAuth: false, allowReadyRouteSelection: false };
  }
  return {
    managementMode: row.managementMode,
    allowGmailOAuth: row.allowGmailOAuth,
    allowReadyRouteSelection: row.allowReadyRouteSelection,
  };
}

/** Row written when a company has no settings yet. Sender identity starts empty. */
export function defaultCompanySettingsRow(
  tenantId: string,
  actorEmail: string,
  now: string,
  access: CompanyAccessPolicy,
): CompanyEmailSettingsRow {
  return {
    tenantId,
    managementMode: access.managementMode,
    allowGmailOAuth: access.allowGmailOAuth,
    allowReadyRouteSelection: access.allowReadyRouteSelection,
    senderName: "",
    senderEmail: "",
    replyTo: "",
    defaultCc: [],
    defaultBcc: [],
    signature: "",
    bankDetails: "",
    syncLookbackMinutes: 10080,
    syncKeywords: [],
    activeSendKey: "",
    updatedBy: actorEmail,
    updatedAt: now,
  };
}

/** Settings row to write for an access change. Every other field is kept from the current row. */
export function withAccessPolicy(
  current: CompanyEmailSettingsRow,
  access: CompanyAccessPolicy,
  actorEmail: string,
  now: string,
): CompanyEmailSettingsRow {
  return {
    ...current,
    managementMode: access.managementMode,
    allowGmailOAuth: access.allowGmailOAuth,
    allowReadyRouteSelection: access.allowReadyRouteSelection,
    updatedBy: actorEmail,
    updatedAt: now,
  };
}
