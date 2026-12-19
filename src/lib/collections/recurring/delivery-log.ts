import "server-only";

import { meterCpu } from "@/lib/cpu-meter";
import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";
import type { RecurringDeliveryTrigger, RecurringInvoiceMode } from "@/types/database";

/** The part of a channel send result the log needs. */
export type DeliveryResult = { outcome: string; message: string };

export type DeliveryTrace = {
  runId: string;
  planId: string;
  partyName: string;
  invoiceMode: RecurringInvoiceMode;
  billingMonth: string;
  documentNo: string;
  trigger: RecurringDeliveryTrigger;
  actorName: string;
  /** Scheduled attempt number, when the scheduler is counting. */
  attempt?: number | null;
};

/**
 * Writes one Delivery history row per channel that was really attempted. A null result means the channel was not
 * tried (not switched on, or already sent), and a 'not_applicable' outcome is not an attempt. Never throws: the
 * log must not break a send that already went out.
 */
export async function recordRecurringDeliveries(
  tenantId: string,
  trace: DeliveryTrace,
  entries: Array<{ channel: "email" | "whatsapp"; result: DeliveryResult | null; recipient: string }>,
): Promise<void> {
  const rows = entries
    .filter((e): e is typeof e & { result: DeliveryResult } => Boolean(e.result))
    .filter((e) => e.result.outcome === "sent" || e.result.outcome === "failed" || e.result.outcome === "skipped")
    .map((e) => ({
      id: crypto.randomUUID(),
      tenantId,
      runId: trace.runId,
      planId: trace.planId,
      partyName: trace.partyName,
      invoiceMode: trace.invoiceMode,
      billingMonth: trace.billingMonth,
      documentNo: trace.documentNo,
      channel: e.channel,
      status: e.result.outcome as "sent" | "failed" | "skipped",
      recipient: e.recipient.trim(),
      message: e.result.message.slice(0, 500),
      trigger: trace.trigger,
      actorName: trace.actorName,
      attempt: trace.attempt ?? null,
      createdAt: nowIso(),
    }));
  if (rows.length === 0) return;
  try {
    await meterCpu("recurring:delivery-log", async (handle) => {
      handle.meta.rows = rows.length;
      handle.meta.trigger = trace.trigger;
      await Promise.all(rows.map((data) => db.recurringDeliveryLog.create({ data })));
    });
  } catch (error) {
    console.error("[recurring] delivery log write failed", error instanceof Error ? error.message : error);
  }
}
