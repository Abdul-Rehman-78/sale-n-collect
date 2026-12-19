/**
 * Rows of the Admin configuration access card, derived from the stored access policy. PURE.
 *
 * Only Email has a stored access policy in this codebase (the company settings row). WhatsApp
 * and AI settings are managed on their own screens, so those rows are read-only and say so.
 */

import type { CompanyAccessPolicy } from "@/components/superadmin/email-center/access-rules";

export type AccessOwner = "superadmin" | "admin";

export type AccessRowModel =
  | { key: "email"; editable: true; owner: AccessOwner }
  | { key: "whatsapp" | "ai"; editable: false; reasonKey: "emailSuper.access.whatsapp_reason" | "emailSuper.access.ai_reason" };

/** Email first (editable, owner from the stored mode), then WhatsApp and AI (read-only). */
export function deriveAccessRows(saved: Pick<CompanyAccessPolicy, "managementMode">): AccessRowModel[] {
  return [
    {
      key: "email",
      editable: true,
      owner: saved.managementMode === "superadmin_managed" ? "superadmin" : "admin",
    },
    { key: "whatsapp", editable: false, reasonKey: "emailSuper.access.whatsapp_reason" },
    { key: "ai", editable: false, reasonKey: "emailSuper.access.ai_reason" },
  ];
}
