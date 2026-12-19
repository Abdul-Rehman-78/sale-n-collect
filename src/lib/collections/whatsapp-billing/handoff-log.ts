import "server-only";

import { getSupabaseServiceRole } from "@/lib/supabase/server";
import type { BillingLogRow, WhatsAppDeliveryStatus } from "./types";
import { LOG_TEMPLATE_HANDOFF } from "./filters";

/**
 * AI handoff alerts: the `erp_ai_handoff` WhatsApp template the ERP AI assistant sends to a team member
 * when a customer chat needs a human. They live in `WhatsAppHandoffNotification`, not in the billing
 * message table, so the delivery history reads them here and shows them next to the billing messages.
 *
 * Meta's delivery receipts are stored on the alert's usage event (`WhatsAppApiUsageEvent`, matched by the
 * WhatsApp message id), so an alert moves Sent, Delivered, Read, or Failed like a billing message does.
 * Alerts sent before usage events were recorded for them stay at Sent.
 */
export const HANDOFF_DOCUMENT_KIND = "ai_handoff";
export const HANDOFF_TEMPLATE_NAME = "AI handoff";
const FETCH_CAP = 5_000;

type NotificationRow = {
  id: string;
  recipient: string;
  status: string;
  error: string | null;
  createdAt: string;
  providerMessageId: string | null;
  run: { conversation: { profileName: string | null; recipient: string | null } | null } | null;
};

export type HandoffScope = {
  /** ISO bounds, inclusive. Null leaves that side open. */
  from: string | null;
  to: string | null;
  /** A template key from the history filter. Only "" and the handoff key can include handoff alerts. */
  templateKey: string;
  /** manual | automation | test. Handoff alerts are automation. */
  source: string;
  q: string;
  /** Delivery status filter, or "" for every status. */
  status: string;
};

/** True when the filters rule handoff alerts out before any query runs. */
export function handoffExcluded(templateKey: string, source: string): boolean {
  if (templateKey && templateKey !== LOG_TEMPLATE_HANDOFF) return true;
  return Boolean(source && source !== "automation");
}

/** `receipt` is the latest status Meta reported for the alert's message id, when one was recorded. */
function deliveryOf(status: string, receipt: string | undefined): WhatsAppDeliveryStatus {
  if (status === "pending") return "queued";
  if (status !== "sent") return "failed";
  if (receipt === "read" || receipt === "delivered" || receipt === "failed") return receipt;
  return "sent";
}

function errorOf(row: NotificationRow, status: WhatsAppDeliveryStatus): string {
  if (row.status === "failed") return row.error?.trim() || "WhatsApp rejected this alert.";
  if (row.status === "unconfirmed") return "WhatsApp did not confirm this alert. It may already have been delivered.";
  if (status === "failed") return "WhatsApp could not deliver this alert to the team member's phone.";
  return "";
}

function toRow(row: NotificationRow, receipts: Map<string, string>): BillingLogRow {
  const conversation = row.run?.conversation;
  const status = deliveryOf(row.status, row.providerMessageId ? receipts.get(row.providerMessageId) : undefined);
  return {
    id: `handoff:${row.id}`,
    createdAt: row.createdAt,
    sentAt: status === "sent" ? row.createdAt : null,
    partyName: conversation?.profileName?.trim() || (conversation?.recipient ? `+${conversation.recipient.replace(/\D/g, "")}` : "WhatsApp customer"),
    invoiceNo: "Team alert",
    templateName: HANDOFF_TEMPLATE_NAME,
    status,
    error: errorOf(row, status),
    triggeredBy: "WhatsApp AI",
    phone: row.recipient,
    receivableId: null,
    parentId: "",
    parentName: "",
    documentKind: HANDOFF_DOCUMENT_KIND,
  };
}

function matchesSearch(row: BillingLogRow, q: string): boolean {
  const term = q.trim().toLowerCase();
  if (!term) return true;
  const digits = term.replace(/\D/g, "");
  return row.partyName.toLowerCase().includes(term)
    || row.invoiceNo.toLowerCase().includes(term)
    || row.templateName.toLowerCase().includes(term)
    || (digits.length >= 3 && row.phone.replace(/\D/g, "").includes(digits));
}

async function fetchNotifications(tenantId: string, from: string | null, to: string | null): Promise<NotificationRow[]> {
  let query = getSupabaseServiceRole()
    .from("WhatsAppHandoffNotification")
    .select('id,recipient,status,error,createdAt,providerMessageId,run:WhatsAppAiRun!handoffRunId(conversation:WhatsAppConversation!conversationId(profileName,recipient))')
    .eq("tenantId", tenantId)
    .eq("channel", "whatsapp")
    .in("status", ["pending", "sent", "failed", "unconfirmed"]);
  if (from) query = query.gte("createdAt", from);
  if (to) query = query.lte("createdAt", to);
  const result = await query.order("createdAt", { ascending: false }).limit(FETCH_CAP);
  if (result.error) throw new Error(result.error.message);
  return (result.data ?? []) as unknown as NotificationRow[];
}

/** Latest receipt status per WhatsApp message id, from the usage events the webhook keeps up to date. */
async function fetchReceipts(tenantId: string, rows: NotificationRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((row) => row.providerMessageId).filter((id): id is string => Boolean(id)))];
  const receipts = new Map<string, string>();
  const client = getSupabaseServiceRole();
  for (let index = 0; index < ids.length; index += 150) {
    const result = await client
      .from("WhatsAppApiUsageEvent")
      .select("providerMessageId,status")
      .eq("tenantId", tenantId)
      .in("providerMessageId", ids.slice(index, index + 150));
    // Without the usage table the alerts simply stay at Sent.
    if (result.error) return receipts;
    for (const item of (result.data ?? []) as { providerMessageId: string; status: string }[]) receipts.set(item.providerMessageId, item.status);
  }
  return receipts;
}

/** Handoff alerts matching the filters, newest first. Empty when the filters exclude them. */
export async function loadHandoffRows(tenantId: string, scope: HandoffScope): Promise<BillingLogRow[]> {
  if (handoffExcluded(scope.templateKey, scope.source)) return [];
  try {
    const notifications = await fetchNotifications(tenantId, scope.from, scope.to);
    const receipts = await fetchReceipts(tenantId, notifications);
    const rows = notifications.map((row) => toRow(row, receipts));
    return rows.filter((row) => (!scope.status || row.status === scope.status) && matchesSearch(row, scope.q));
  } catch (err) {
    // The billing history must still load if the alert table cannot be read.
    console.error("[whatsapp-billing] AI handoff alerts could not be read", err);
    return [];
  }
}

/** `createdAt` of every handoff alert in the range, tenant-wide, for the 7-day strip. */
export async function loadHandoffTimes(tenantId: string, from: string, to: string): Promise<string[]> {
  try {
    return (await fetchNotifications(tenantId, from, to)).map((row) => row.createdAt);
  } catch (err) {
    console.error("[whatsapp-billing] AI handoff alerts could not be read", err);
    return [];
  }
}
