/**
 * Saves the confirmed delivery inbox as the company's sender when the From-domain check
 * passes and the company has no sender yet. This is the single write path for that
 * default: sends read the same `senderEmail` through buildFromIdentity, so there is no
 * second source of truth.
 */

import { isValidInboundAddress } from "@/components/email-center/org/view-model";
import { isPublicMailDomain } from "@/lib/email-center/engine/from-identity";
import type { DiagnosticDeps } from "./deps";
import { defaultSettingsRow } from "./deps";

export type ConfirmedSenderResult = "saved" | "kept" | "invalid";

/**
 * Persists `inbox` as `senderEmail` when the company has none. A sender the user saved is
 * never overwritten ("kept"). Validation matches the save path (`isValidInboundAddress`),
 * and public mail domains are refused because they cannot be a company From.
 */
export async function saveConfirmedInboxAsSender(
  deps: Pick<DiagnosticDeps, "settings" | "now">,
  tenantId: string,
  inbox: string,
): Promise<ConfirmedSenderResult> {
  const email = inbox.trim().toLowerCase();
  if (!isValidInboundAddress(email) || isPublicMailDomain(email)) return "invalid";

  // Read again here, not from the caller's earlier read, so a sender saved meanwhile is kept.
  const current = await deps.settings.getCompanySettings(tenantId);
  if (current?.senderEmail.trim()) return "kept";

  const nowIso = new Date(deps.now()).toISOString();
  await deps.settings.upsertCompanySettings({
    ...(current ?? defaultSettingsRow(tenantId, nowIso)),
    senderEmail: email,
    updatedAt: nowIso,
  });
  return "saved";
}
