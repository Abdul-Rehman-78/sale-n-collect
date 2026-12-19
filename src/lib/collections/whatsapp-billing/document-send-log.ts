import "server-only";

import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";

/** `trigger` value of a delivery-history row for a manual document send (sale invoice, quotation, order…). */
export const DOCUMENT_SEND_TRIGGER = "document";

/** Error text is shown to the user, so keep tokens out of it. Same rule as the billing log. */
function redact(value: string): string {
  return value
    .replace(/bearer\s+\S+/gi, "bearer [redacted]")
    .replace(/(access_token|token|password|secret)(["']?\s*[:=]\s*)\S+/gi, "$1$2[redacted]")
    .slice(0, 300);
}

export type DocumentSendLogInput = {
  tenantId: string;
  documentType: string;
  documentId: string;
  documentNumber: string;
  partyName: string;
  /** E.164 number the message went to. */
  phone: string;
  /** Whether Meta accepted the message. */
  ok: boolean;
  /** Meta's message id for an accepted send. */
  wamid?: string;
  /** Failure text for a failed send. */
  error?: string;
  /** Who sent it (shown as "Triggered by"). */
  actor?: string;
  createdBy?: string | null;
  /** A retry updates this delivery-history row instead of adding a second one. */
  existingLogId?: string;
};

/**
 * Records a manual document WhatsApp send in delivery history (`WhatsAppBillingMessage`), so its delivery status
 * follows the same webhooks as billing reminders and a failed one can be retried.
 *
 * Best-effort: an accepted send must never turn into a failure because history could not be written (for example
 * before the `documentId` migration is applied).
 */
export async function recordDocumentSend(input: DocumentSendLogInput): Promise<void> {
  try {
    const now = nowIso();
    const failed = !input.ok;
    const values = {
      phone: input.phone,
      providerMessageId: input.wamid ?? "",
      status: failed ? "failed" : "sent",
      error: failed ? redact(input.error ?? "Could not send the document.") : "",
      sentAt: failed ? null : now,
    };
    if (input.existingLogId) {
      await db.whatsAppBillingMessage.update({
        where: { id: input.existingLogId },
        data: values,
      });
      return;
    }
    await db.whatsAppBillingMessage.create({
      data: {
        tenantId: input.tenantId,
        receivableId: null,
        templateId: null,
        automationId: null,
        cycleKey: "",
        trigger: DOCUMENT_SEND_TRIGGER,
        triggeredBy: input.actor?.trim() || "Document send",
        createdBy: input.createdBy ?? null,
        partyName: input.partyName,
        invoiceNo: input.documentNumber,
        balanceAmount: 0,
        documentKind: input.documentType,
        documentId: input.documentId,
        deliveredAt: null,
        readAt: null,
        createdAt: now,
        ...values,
      },
    });
  } catch (error) {
    console.warn(
      JSON.stringify({
        event: "whatsapp_document_send_log_failed",
        tenantId: input.tenantId,
        message: error instanceof Error ? error.message : "unknown",
      }),
    );
  }
}
