"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { getDocumentByRoute } from "@/actions/documents";
import { formatFbrAuditTrailText } from "@/lib/fbr-audit-trail-text";
import { FBR_AUDIT_TRAIL_VIEW_KEY } from "@/lib/permissions/catalog";
import { hasPermission } from "@/lib/permissions/require";
import { PERMISSION_DENIED_MESSAGE, requireSessionPermissions } from "@/lib/permissions/session-guard";

export type FbrAuditTrailResult = { ok: true; text: string } | { ok: false; message: string };

/**
 * Builds the complete FBR audit trail text for one document.
 * Used by copy, download, and snapshot. Refuses when the company's FBR audit trail switch is off.
 */
async function getFbrAuditTrailTextImpl(type: string, documentId: string): Promise<FbrAuditTrailResult> {
  const { permissions } = await requireSessionPermissions();
  if (!hasPermission(FBR_AUDIT_TRAIL_VIEW_KEY, permissions)) {
    return { ok: false, message: PERMISSION_DENIED_MESSAGE };
  }
  const doc = await getDocumentByRoute(type, documentId);
  if (!doc) return { ok: false, message: "Document not found." };
  return { ok: true, text: formatFbrAuditTrailText(doc.fbrLogs) };
}

// CPU audit #7 (P1): every editor action reports its own cost.
export async function getFbrAuditTrailText(...args: Parameters<typeof getFbrAuditTrailTextImpl>): ReturnType<typeof getFbrAuditTrailTextImpl> {
  return meterCpu("action:fbr-audit-trail.getFbrAuditTrailText", () => getFbrAuditTrailTextImpl(...args));
}
