/**
 * Write permission rules for email connections. Pure: session facts go in,
 * a refusal comes out. The server actions call this after the permission check.
 */

import type { ManagementMode } from "@/lib/email-center/contracts";

export type EmailWriteContext = {
  /** Acting company. Null when the caller is not attached to a company. */
  tenantId: string | null;
  /** True for a superadmin acting in the company (permission keys bypassed). */
  isSuperadminBypass: boolean;
  /** Whether the caller holds the required settings.email key. */
  hasPermission: boolean;
  managementMode: ManagementMode;
  /** Sending a test email is not a configuration write, so the management rule does not apply. */
  checkManagement: boolean;
};

export type WriteRefusalCode = "NO_COMPANY" | "NOT_PERMITTED" | "MANAGED_BY_PLATFORM";

export type WriteRefusal = { code: WriteRefusalCode; message: string };

export const WRITE_REFUSAL_MESSAGES: Record<WriteRefusalCode, string> = {
  NO_COMPANY: "Choose a company before changing email settings.",
  NOT_PERMITTED: "You do not have permission to change email settings.",
  MANAGED_BY_PLATFORM:
    "Email for this company is managed by the platform team. Ask a superadmin to make this change.",
};

/** Null when the write may proceed. */
export function writeRefusal(ctx: EmailWriteContext): WriteRefusal | null {
  if (!ctx.tenantId) return { code: "NO_COMPANY", message: WRITE_REFUSAL_MESSAGES.NO_COMPANY };
  if (!ctx.hasPermission) return { code: "NOT_PERMITTED", message: WRITE_REFUSAL_MESSAGES.NOT_PERMITTED };
  if (ctx.checkManagement && ctx.managementMode === "superadmin_managed" && !ctx.isSuperadminBypass) {
    return { code: "MANAGED_BY_PLATFORM", message: WRITE_REFUSAL_MESSAGES.MANAGED_BY_PLATFORM };
  }
  return null;
}
