"use server";

import { meterCpu } from "@/lib/cpu-meter";
import { requireSessionPermissions } from "@/lib/permissions/session-guard";
import { guardPermission } from "@/lib/permissions/session-guard";
import { documentViewKey } from "@/lib/permissions";
import { loadPartyMeterSnapshot, loadPartyPendingBillHistory, loadTakenBillingPeriods } from "@/lib/invoice-templates/utility-bill/server";
import type { PendingBillHistoryRow } from "@/lib/invoice-templates/utility-bill/pending-history";

export type PartyMeterSnapshot = { number: string; type: string; previousReading: number | null } | null;

/**
 * Meter data for a customer's electricity bill: the meter number and type, and the last reading
 * as the next bill's previous reading. Null when the customer has no bill yet.
 */
async function getPartyMeterSnapshotForBillImpl(
  partyId: string,
  excludeDocumentId?: string,
): Promise<PartyMeterSnapshot> {
  const { permissions } = await requireSessionPermissions();
  guardPermission(documentViewKey("sale_invoice"), permissions);
  if (!partyId.trim()) return null;
  const meter = await loadPartyMeterSnapshot(partyId.trim(), excludeDocumentId);
  return meter ? { number: meter.number, type: meter.type, previousReading: meter.previousReading } : null;
}

/** Months this customer already has a bill for, so the editor can lock them. */
export async function getTakenBillingPeriods(
  partyId: string,
  templateId: string,
  excludeDocumentId?: string,
): Promise<string[]> {
  const { permissions } = await requireSessionPermissions();
  guardPermission(documentViewKey("sale_invoice"), permissions);
  return loadTakenBillingPeriods(partyId.trim(), templateId, excludeDocumentId);
}

/** Earlier bills the customer still owes on this bill template, for the backup bill's history table. */
async function getPartyPendingBillHistoryImpl(
  partyId: string,
  templateId: string,
  excludeDocumentId?: string,
): Promise<PendingBillHistoryRow[]> {
  const { permissions } = await requireSessionPermissions();
  guardPermission(documentViewKey("sale_invoice"), permissions);
  if (!partyId.trim()) return [];
  return loadPartyPendingBillHistory(partyId.trim(), templateId, excludeDocumentId);
}

// CPU audit #7 (P1): every editor action reports its own cost.
export async function getPartyMeterSnapshotForBill(...args: Parameters<typeof getPartyMeterSnapshotForBillImpl>): ReturnType<typeof getPartyMeterSnapshotForBillImpl> {
  return meterCpu("action:invoice-templates.getPartyMeterSnapshotForBill", () => getPartyMeterSnapshotForBillImpl(...args));
}

export async function getPartyPendingBillHistory(...args: Parameters<typeof getPartyPendingBillHistoryImpl>): ReturnType<typeof getPartyPendingBillHistoryImpl> {
  return meterCpu("action:invoice-templates.getPartyPendingBillHistory", () => getPartyPendingBillHistoryImpl(...args));
}
