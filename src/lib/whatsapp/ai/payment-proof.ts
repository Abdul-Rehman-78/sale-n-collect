import "server-only";

import { db } from "@/lib/db";
import { nowIso } from "@/lib/format";
import { resolveCompanyForTenant } from "@/lib/company-context";
import { outstandingOf } from "@/lib/collections/status";
import { resolveCollectionPayment } from "@/lib/collections/transition-policy";
import { clearBillingQueueCache } from "@/lib/collections/whatsapp-billing/service";
import { detectConversationLanguage, paymentThanksCycleKey, PAYMENT_THANKS_TRIGGER, sendPaymentThanks } from "@/lib/collections/payment-thanks";
import { getSupabaseServiceRole } from "@/lib/supabase/server";
import { loadCompanyWhatsAppConnection, resolveCompanyWhatsAppSendingAccountFromRow } from "@/lib/whatsapp/company-connection";
import { WHATSAPP_GRAPH_API_BASE } from "@/lib/whatsapp/platform-account";
import { freeFormConversionAllowed, type InboxPaymentProofPayload } from "@/lib/whatsapp/inbox/types";
import { runUnscoped } from "@/lib/tenant-scope";
import type { CustomerLanguage } from "./customer-text";
import type { ExtractedPaymentProof } from "./media-vision";
import {
  buildDuplicateReceiptReply,
  buildDynamicPaymentReply,
  evaluatePaymentProofGuardrails,
  guardrailReasonSummary,
  orderOldestFirst,
  type OpenReceivableCandidate,
  type PaymentAllocation,
  type PaymentReceiptMode,
  type RecordedPaymentAllocation,
} from "./payment-proof-rules";

const sb = () => getSupabaseServiceRole();
const check = <T,>(result: { data: T; error: { message: string; code?: string } | null }): T => {
  if (result.error) throw new Error(result.error.message);
  return result.data;
};

export type StoredPaymentReceiptRow = {
  id: string;
  tenantId: string;
  conversationId: string;
  messageId: string;
  attachmentId: string;
  contentSha256: string;
  transactionRef: string | null;
  amount: number | null;
  currency: string;
  bankName: string | null;
  senderName: string | null;
  receiverName: string | null;
  receiverAccountLast4: string | null;
  transactionDate: string | null;
  transactionStatus: string;
  confidence: number | null;
  status: "pending_review" | "processing" | "auto_recorded" | "confirmed" | "rejected" | "duplicate";
  guardrailReasons: string[];
  matchedReceivableId: string | null;
  matchedInvoiceNo: string | null;
  paymentId: string | null;
  paymentKind: "full" | "partial" | null;
  remainingAfter: number | null;
  suggestedAllocations?: PaymentAllocation[] | null;
  allocations?: RecordedPaymentAllocation[] | null;
  replyMessageId: string | null;
  draftReplyText: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rawExtraction: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

/** Fast indexed lookup of open receivables for a WhatsApp contact (phone digits, partyId, or parent phone). */
export async function findOpenReceivablesForContact(
  tenantId: string,
  recipientDigits: string,
  partyId?: string | null,
): Promise<OpenReceivableCandidate[]> {
  const digits = recipientDigits.replace(/\D/g, "");
  try {
    const { data, error } = await sb().rpc("find_open_receivables_by_phone", {
      p_tenant_id: tenantId,
      p_phone_digits: digits,
      p_party_id: partyId || null,
    });
    if (!error && Array.isArray(data)) {
      return (data as Array<Record<string, unknown>>).map((row) => {
        const amountTotal = Number(row.amountTotal ?? 0);
        const amountPaid = Number(row.amountPaid ?? 0);
        return {
          id: String(row.id),
          referenceNo: String(row.referenceNo ?? ""),
          latestInvoiceNo: String(row.latestInvoiceNo ?? row.referenceNo ?? ""),
          partyId: row.partyId ? String(row.partyId) : null,
          partyName: String(row.partyName ?? ""),
          contactPhone: String(row.contactPhone ?? ""),
          amountTotal,
          amountPaid,
          outstanding: outstandingOf({ amountTotal, amountPaid }),
          dueDate: row.dueDate ? String(row.dueDate).slice(0, 10) : null,
          invoiceDate: row.invoiceDate ? String(row.invoiceDate).slice(0, 10) : null,
          status: String(row.status ?? "pending"),
        };
      });
    }
  } catch {
    /* Fall back cleanly if RPC is not yet applied on an older database. */
  }
  const last10 = digits.slice(-10);
  if (!last10 && !partyId) return [];
  const rows = await runUnscoped(() =>
    db.receivable.findMany({
      where: { tenantId, deletedAt: null, status: { notIn: ["paid", "written_off"] } },
      take: 500,
    }),
  );
  return rows
    .filter((r) => {
      const bal = outstandingOf({ amountTotal: Number(r.amountTotal), amountPaid: Number(r.amountPaid) });
      if (bal <= 0.005) return false;
      const phone10 = (r.contactPhone ?? "").replace(/\D/g, "").slice(-10);
      return (last10 && phone10 === last10) || (partyId && r.partyId === partyId);
    })
    .map((r) => ({
      id: r.id,
      referenceNo: r.referenceNo,
      latestInvoiceNo: r.referenceNo,
      partyId: r.partyId ?? null,
      partyName: r.partyName,
      contactPhone: r.contactPhone,
      amountTotal: Number(r.amountTotal),
      amountPaid: Number(r.amountPaid),
      outstanding: outstandingOf({ amountTotal: Number(r.amountTotal), amountPaid: Number(r.amountPaid) }),
      dueDate: r.dueDate ?? null,
      invoiceDate: r.invoiceDate ?? null,
      status: r.status,
    }))
    .slice(0, 25);
}

/**
 * Atomically records a full or partial Collections payment using the exact optimistic CAS path as
 * Collections (`ReceivablePayment` + `Receivable.amountPaid` + `ReceivableStatusHistory`), without
 * firing the fixed `erp_payment_thanks` template (caller sends the dynamic 24h message instead).
 */
export async function recordWhatsAppReceivablePayment(args: {
  tenantId: string;
  receivableId: string;
  amount: number;
  paidOn?: string | null;
  method?: string;
  reference?: string | null;
  notes?: string;
  actorUserId: string;
  actorName: string;
  via: "whatsapp_ai" | "whatsapp_inbox";
}): Promise<
  | {
      ok: true;
      paymentId: string;
      finalStatus: "paid" | "in_process";
      paymentKind: "full" | "partial";
      remainingAfter: number;
      amountRecorded: number;
      partyName: string;
      invoiceNo: string;
    }
  | { ok: false; message: string }
> {
  const r = await runUnscoped(() =>
    db.receivable.findFirst({ where: { id: args.receivableId, tenantId: args.tenantId } }),
  );
  if (!r || r.deletedAt) return { ok: false, message: "Receivable not found." };
  if (r.status === "paid" || r.status === "written_off") {
    return { ok: false, message: "This receivable is already closed." };
  }

  const outstanding = outstandingOf({
    amountTotal: Number(r.amountTotal || 0),
    amountPaid: Number(r.amountPaid || 0),
  });
  const resolved = resolveCollectionPayment(outstanding, args.amount);
  if (!resolved.ok) return { ok: false, message: resolved.message };

  const paymentAmount = resolved.amount;
  const paidBefore = r.amountPaid;
  const nextPaid = Math.round((Number(r.amountPaid || 0) + paymentAmount) * 100) / 100;
  const remainingAfter = Math.max(0, Math.round((Number(r.amountTotal || 0) - nextPaid) * 100) / 100);
  const fullyPaid = remainingAfter <= 0.005;
  const finalStatus: "paid" | "in_process" = fullyPaid ? "paid" : "in_process";
  const paymentKind: "full" | "partial" = fullyPaid ? "full" : "partial";

  const claimed = await runUnscoped(() =>
    db.receivable.updateManyReturning({
      where: { id: r.id, tenantId: args.tenantId, status: r.status, amountPaid: paidBefore },
      data: {
        amountPaid: nextPaid,
        status: finalStatus,
        updatedAt: nowIso(),
      },
    }),
  );
  if (!claimed.length) {
    return { ok: false, message: "This receivable changed while recording payment. Please refresh and try again." };
  }

  let paymentId: string | null = null;
  try {
    const created = await runUnscoped(() =>
      db.receivablePayment.create({
        data: {
          tenantId: r.tenantId,
          receivableId: r.id,
          amount: paymentAmount,
          paidOn: args.paidOn || new Date().toISOString().slice(0, 10),
          method: args.method || "bank_transfer",
          reference: (args.reference ?? "").trim().slice(0, 120),
          notes: (args.notes ?? "Recorded from WhatsApp payment receipt").trim().slice(0, 500),
          confirmedBy: args.actorUserId,
          confirmedAt: nowIso(),
          approvalStatus: "approved",
        },
      }),
    );
    paymentId = created.id;
    await runUnscoped(() =>
      db.receivableStatusHistory.create({
        data: {
          tenantId: r.tenantId,
          receivableId: r.id,
          fromStatus: r.status,
          toStatus: finalStatus,
          changedBy: args.actorUserId,
          changedByName: args.actorName,
          changedAt: nowIso(),
          reason: fullyPaid
            ? `Full payment PKR ${paymentAmount.toLocaleString("en-PK")} via WhatsApp receipt`
            : `Partial payment PKR ${paymentAmount.toLocaleString("en-PK")} via WhatsApp receipt (PKR ${remainingAfter.toLocaleString("en-PK")} remaining)`,
          via: args.via,
        },
      }),
    );
  } catch {
    await runUnscoped(() =>
      db.receivable.updateManyReturning({
        where: { id: r.id, status: finalStatus, amountPaid: nextPaid },
        data: { status: r.status, amountPaid: paidBefore, updatedAt: nowIso() },
      }),
    );
    if (paymentId) {
      await runUnscoped(() => db.receivablePayment.deleteMany({ where: { id: paymentId! } })).catch(() => undefined);
    }
    return { ok: false, message: "Could not save the payment record." };
  }

  clearBillingQueueCache(r.tenantId);

  // Resolve latest invoice number for the dynamic reply
  const invoices = await runUnscoped(() =>
    db.collectionInvoice.findMany({
      where: { tenantId: r.tenantId, receivableId: r.id, status: { not: "void" } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
  );
  const activeInvoice = invoices.find((inv) => inv.status === "final" && !inv.mergedIntoId);

  return {
    ok: true,
    paymentId,
    finalStatus,
    paymentKind,
    remainingAfter,
    amountRecorded: paymentAmount,
    partyName: r.partyName,
    invoiceNo: activeInvoice?.invoiceNo || r.referenceNo,
  };
}

/**
 * Sends a dynamic free-form payment thank-you / partial-remaining reply inside the open 24h window ($0 fee),
 * logging both to WhatsAppInboxMessage and WhatsAppBillingMessage (for Delivery History idempotency).
 * If the 24h window is closed, falls back automatically to the approved `erp_payment_thanks` template.
 */
export async function sendDynamicPaymentReply(args: {
  tenantId: string;
  conversationId: string;
  phoneNumberId: string;
  recipient: string;
  lastInboundAt: string | null;
  receivableId: string;
  paymentId: string;
  amountPaid: number;
  remainingAfter: number;
  partyName: string;
  invoiceNo: string;
  text: string;
  source: "ai-payment-thanks" | "human-payment-thanks";
  /** Used when the 24h window is closed and the approved template is sent instead. */
  language?: CustomerLanguage;
  triggeredBy: string;
  createdBy: string | null;
}): Promise<{ ok: boolean; mode: "free_form" | "template" | "skipped"; messageId?: string; error?: string }> {
  const windowOpen = freeFormConversionAllowed(args.lastInboundAt);
  if (!windowOpen) {
    // Window closed (>24h since client's last message): fall back to approved Meta template.
    const tpl = await sendPaymentThanks({
      tenantId: args.tenantId,
      receivableId: args.receivableId,
      paymentId: args.paymentId,
      amount: args.amountPaid,
      language: args.language,
      triggeredBy: args.triggeredBy,
      createdBy: args.createdBy,
    });
    return { ok: tpl.status === "sent", mode: "template", error: tpl.error };
  }

  const connection = await loadCompanyWhatsAppConnection(args.tenantId);
  if (!connection || connection.accountSource !== "own" || !connection.accessTokenEncrypted || connection.health !== "ready") {
    return { ok: false, mode: "skipped", error: "Company WhatsApp connection unavailable." };
  }
  const account = resolveCompanyWhatsAppSendingAccountFromRow(args.tenantId, connection);
  if (account.status !== "ready" || account.source !== "own") {
    return { ok: false, mode: "skipped", error: "Company WhatsApp connection unavailable." };
  }

  const requestId = crypto.randomUUID();
  const inserted = await sb()
    .from("WhatsAppInboxMessage")
    .insert({
      tenantId: args.tenantId,
      phoneNumberId: args.phoneNumberId,
      conversationId: args.conversationId,
      requestId,
      direction: "outbound",
      status: "sending",
      payload: {
        type: "text",
        text: args.text,
        source: args.source,
        paymentId: args.paymentId,
        receivableId: args.receivableId,
      },
    })
    .select("id")
    .single();
  if (inserted.error) return { ok: false, mode: "free_form", error: inserted.error.message };
  const inboxMessageId = (inserted.data as { id: string }).id;

  let wamid = "";
  try {
    const response = await fetch(`${WHATSAPP_GRAPH_API_BASE}/${args.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${account.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: args.recipient,
        type: "text",
        text: { body: args.text },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };
    wamid = body.messages?.[0]?.id?.trim() ?? "";
    if (!response.ok || !wamid) {
      const definite = !response.ok && Boolean(body.error?.message);
      await sb()
        .from("WhatsAppInboxMessage")
        .update({
          status: definite ? "failed" : "unconfirmed",
          error: definite ? `Meta rejected: ${body.error?.message}` : "Send outcome is unconfirmed.",
        })
        .eq("id", inboxMessageId);
      return { ok: false, mode: "free_form", messageId: inboxMessageId, error: body.error?.message ?? "Send failed" };
    }
  } catch (err) {
    await sb()
      .from("WhatsAppInboxMessage")
      .update({ status: "unconfirmed", error: "Send outcome is unconfirmed." })
      .eq("id", inboxMessageId);
    return { ok: false, mode: "free_form", messageId: inboxMessageId, error: err instanceof Error ? err.message : "Network error" };
  }

  const now = nowIso();
  await Promise.all([
    sb().from("WhatsAppInboxMessage").update({ providerMessageId: wamid, status: "sent" }).eq("id", inboxMessageId),
    sb()
      .from("WhatsAppConversation")
      .update({ preview: args.text.slice(0, 180), lastMessageAt: now })
      .eq("tenantId", args.tenantId)
      .eq("id", args.conversationId),
    // Mirror into WhatsAppBillingMessage Delivery History (idempotent via payment-thanks:<paymentId>)
    runUnscoped(() =>
      db.whatsAppBillingMessage.create({
        data: {
          tenantId: args.tenantId,
          receivableId: args.receivableId,
          phone: `+${args.recipient.replace(/^\+/, "")}`,
          templateId: null,
          automationId: null,
          providerMessageId: wamid,
          status: "sent",
          error: "",
          cycleKey: paymentThanksCycleKey(args.paymentId),
          trigger: PAYMENT_THANKS_TRIGGER,
          triggeredBy: args.triggeredBy,
          createdBy: args.createdBy,
          partyName: args.partyName,
          invoiceNo: args.invoiceNo,
          balanceAmount: args.remainingAfter,
          documentKind: "payment_thanks",
          sentAt: now,
          deliveredAt: null,
          readAt: null,
          createdAt: now,
        },
      }),
    ).catch(() => undefined),
  ]);

  return { ok: true, mode: "free_form", messageId: inboxMessageId };
}

export type InboundPaymentProofOutcome =
  | {
      action: "auto_recorded";
      receiptId: string;
      paymentId: string;
      paymentKind: "full" | "partial";
      amount: number;
      remainingAfter: number;
      invoiceNo: string;
      replySent: boolean;
      replyMessageId?: string;
      paymentProof: InboxPaymentProofPayload;
      openReceivables: OpenReceivableCandidate[];
    }
  | {
      action: "duplicate";
      receiptId: string;
      replyText: string;
      paymentProof: InboxPaymentProofPayload;
      openReceivables: OpenReceivableCandidate[];
    }
  | {
      action: "pending_review";
      receiptId: string;
      reason: string;
      draftReplyText: string | null;
      paymentProof: InboxPaymentProofPayload;
      openReceivables: OpenReceivableCandidate[];
    };

/**
 * Handles an inbound image classified as a bank payment receipt:
 * 1. Checks image SHA-256 and TID deduplication + bank account match + open receivables.
 * 2. In `auto_record` mode when ALL guardrails pass -> records full/partial payment + sends dynamic 24h reply.
 * 3. In `assist_confirm` mode OR if ANY guardrail fails -> persists `pending_review` receipt for 1-click Inbox confirmation.
 */
export async function processInboundPaymentProof(args: {
  tenantId: string;
  conversationId: string;
  phoneNumberId: string;
  recipient: string;
  partyId: string | null;
  profileName: string;
  lastInboundAt: string | null;
  messageId: string;
  attachmentId: string;
  contentSha256: string;
  caption?: string;
  extraction: ExtractedPaymentProof;
  language: CustomerLanguage;
  mode: PaymentReceiptMode;
  confidenceThreshold: number;
}): Promise<InboundPaymentProofOutcome> {
  const [candidates, company] = await Promise.all([
    findOpenReceivablesForContact(args.tenantId, args.recipient, args.partyId),
    resolveCompanyForTenant(args.tenantId).catch(() => null),
  ]);
  const companyName = company?.name?.trim() || "our company";

  // Deduplication checks: identical screenshot hash OR identical bank transaction reference (TID/RRN)
  const [dupByHash, dupByTxRef] = await Promise.all([
    args.contentSha256
      ? sb()
          .from("WhatsAppPaymentReceipt")
          .select("id,status,paymentId")
          .eq("tenantId", args.tenantId)
          .eq("contentSha256", args.contentSha256)
          .neq("messageId", args.messageId)
          .in("status", ["auto_recorded", "confirmed"])
          .limit(1)
          .maybeSingle()
          .then((r) => Boolean(r.data))
      : Promise.resolve(false),
    args.extraction.transactionRef?.trim()
      ? sb()
          .from("WhatsAppPaymentReceipt")
          .select("id,status,paymentId")
          .eq("tenantId", args.tenantId)
          .ilike("transactionRef", args.extraction.transactionRef.trim())
          .neq("messageId", args.messageId)
          .in("status", ["auto_recorded", "confirmed"])
          .limit(1)
          .maybeSingle()
          .then((r) => Boolean(r.data))
      : Promise.resolve(false),
  ]);

  const evaluation = evaluatePaymentProofGuardrails({
    extraction: args.extraction,
    caption: args.caption,
    candidates,
    duplicateImage: dupByHash,
    duplicateTransactionRef: dupByTxRef,
    confidenceThreshold: args.confidenceThreshold,
  });

  const isDuplicate = dupByHash || dupByTxRef;
  const matched = evaluation.matchedReceivable;
  const draftReplyText =
    matched && args.extraction.amount && evaluation.remainingAfter !== null
      ? buildDynamicPaymentReply({
          customerName: matched.partyName || args.profileName || "Customer",
          companyName,
          amountPaid: args.extraction.amount,
          remainingBalance: evaluation.remainingAfter,
          invoiceNo: matched.latestInvoiceNo || matched.referenceNo,
          language: args.language,
        })
      : null;

  // Insert or fetch idempotent receipt row for this inbound message
  const initialStatus = isDuplicate ? "duplicate" : "pending_review";
  const upserted = check(
    await sb()
      .from("WhatsAppPaymentReceipt")
      .upsert(
        {
          tenantId: args.tenantId,
          conversationId: args.conversationId,
          messageId: args.messageId,
          attachmentId: args.attachmentId,
          contentSha256: args.contentSha256,
          transactionRef: args.extraction.transactionRef,
          amount: args.extraction.amount,
          currency: args.extraction.currency ?? "PKR",
          bankName: args.extraction.bankOrApp,
          senderName: args.extraction.senderName,
          receiverName: args.extraction.receiverName,
          receiverAccountLast4: args.extraction.receiverAccountLast4,
          transactionDate: args.extraction.transactionDate,
          transactionStatus: args.extraction.transactionStatus,
          confidence: args.extraction.confidence,
          status: initialStatus,
          guardrailReasons: evaluation.guardrailReasons,
          matchedReceivableId: matched?.id ?? null,
          matchedInvoiceNo: matched ? matched.latestInvoiceNo || matched.referenceNo : null,
          paymentKind: evaluation.paymentKind,
          remainingAfter: evaluation.remainingAfter,
          suggestedAllocations: evaluation.suggestedAllocations,
          draftReplyText,
          rawExtraction: args.extraction as unknown as Record<string, unknown>,
          updatedAt: nowIso(),
        },
        { onConflict: "tenantId,messageId" },
      )
      .select("id,status")
      .single(),
  ) as { id: string; status: string };

  const receiptId = upserted.id;

  // Mirror compact summary onto message payload (triggers live Realtime update to open Inboxes)
  const initialPaymentProof: InboxPaymentProofPayload = {
    receiptId,
    status: initialStatus,
    amount: args.extraction.amount,
    currency: args.extraction.currency ?? "PKR",
    bankName: args.extraction.bankOrApp,
    transactionRef: args.extraction.transactionRef,
    transactionStatus: args.extraction.transactionStatus,
    confidence: args.extraction.confidence,
    matchedReceivableId: matched?.id ?? null,
    matchedInvoiceNo: matched ? matched.latestInvoiceNo || matched.referenceNo : null,
    paymentKind: evaluation.paymentKind,
    remainingAfter: evaluation.remainingAfter,
    guardrailReasons: evaluation.guardrailReasons,
    suggestedAllocations: evaluation.suggestedAllocations,
    overpaysBy: evaluation.overpaysBy,
  };
  await updateMessagePaymentProofPayload(args.tenantId, args.messageId, initialPaymentProof);

  if (isDuplicate) {
    return {
      action: "duplicate",
      receiptId,
      replyText: buildDuplicateReceiptReply(args.language),
      paymentProof: initialPaymentProof,
      openReceivables: candidates,
    };
  }

  // Auto-record ONLY when company admin enabled `auto_record` AND every single safety guardrail passed.
  if (args.mode === "auto_record" && evaluation.eligibleForAutoRecord && matched && args.extraction.amount) {
    const recorded = await recordWhatsAppReceivablePayment({
      tenantId: args.tenantId,
      receivableId: matched.id,
      amount: args.extraction.amount,
      paidOn: args.extraction.transactionDate,
      method: mapBankMethod(args.extraction.bankOrApp),
      reference: args.extraction.transactionRef,
      notes: `Auto-recorded from WhatsApp payment receipt${args.extraction.bankOrApp ? ` (${args.extraction.bankOrApp})` : ""}`,
      actorUserId: "system:whatsapp_ai",
      actorName: "WhatsApp AI",
      via: "whatsapp_ai",
    });

    if (recorded.ok) {
      const finalReplyText = buildDynamicPaymentReply({
        customerName: recorded.partyName || args.profileName || "Customer",
        companyName,
        amountPaid: recorded.amountRecorded,
        remainingBalance: recorded.remainingAfter,
        invoiceNo: recorded.invoiceNo,
        language: args.language,
      });
      const sent = await sendDynamicPaymentReply({
        tenantId: args.tenantId,
        conversationId: args.conversationId,
        phoneNumberId: args.phoneNumberId,
        recipient: args.recipient,
        lastInboundAt: args.lastInboundAt,
        receivableId: matched.id,
        paymentId: recorded.paymentId,
        amountPaid: recorded.amountRecorded,
        remainingAfter: recorded.remainingAfter,
        partyName: recorded.partyName,
        invoiceNo: recorded.invoiceNo,
        text: finalReplyText,
        source: "ai-payment-thanks",
        language: args.language,
        triggeredBy: "WhatsApp AI (auto receipt)",
        createdBy: null,
      });

      await sb()
        .from("WhatsAppPaymentReceipt")
        .update({
          status: "auto_recorded",
          paymentId: recorded.paymentId,
          paymentKind: recorded.paymentKind,
          remainingAfter: recorded.remainingAfter,
          replyMessageId: sent.messageId ?? null,
          draftReplyText: finalReplyText,
          updatedAt: nowIso(),
        })
        .eq("id", receiptId)
        .eq("tenantId", args.tenantId);

      const recordedPaymentProof: InboxPaymentProofPayload = {
        receiptId,
        status: "auto_recorded",
        amount: recorded.amountRecorded,
        currency: "PKR",
        bankName: args.extraction.bankOrApp,
        transactionRef: args.extraction.transactionRef,
        transactionStatus: args.extraction.transactionStatus,
        confidence: args.extraction.confidence,
        matchedReceivableId: matched.id,
        matchedInvoiceNo: recorded.invoiceNo,
        paymentId: recorded.paymentId,
        paymentKind: recorded.paymentKind,
        remainingAfter: recorded.remainingAfter,
        guardrailReasons: [],
      };
      await updateMessagePaymentProofPayload(args.tenantId, args.messageId, recordedPaymentProof);

      return {
        action: "auto_recorded",
        receiptId,
        paymentId: recorded.paymentId,
        paymentKind: recorded.paymentKind,
        amount: recorded.amountRecorded,
        remainingAfter: recorded.remainingAfter,
        invoiceNo: recorded.invoiceNo,
        replySent: sent.ok,
        replyMessageId: sent.messageId,
        paymentProof: recordedPaymentProof,
        openReceivables: candidates,
      };
    }
  }

  const reason =
    evaluation.combined && args.extraction.amount
      ? `Combined payment PKR ${args.extraction.amount.toLocaleString("en-PK")} may cover ${evaluation.suggestedAllocations
          .map((a) => a.invoiceNo)
          .join(", ")} — confirm the split in inbox.`
      : evaluation.guardrailReasons.length > 0
      ? `Payment screenshot needs review: ${guardrailReasonSummary(evaluation.guardrailReasons)}.`
      : matched && args.extraction.amount
        ? `Payment screenshot extracted: PKR ${args.extraction.amount.toLocaleString("en-PK")} (${evaluation.paymentKind ?? "payment"}) for ${matched.latestInvoiceNo || matched.referenceNo}. Confirm in inbox.`
        : "Customer sent a payment receipt screenshot for review.";

  return {
    action: "pending_review",
    receiptId,
    reason,
    draftReplyText,
    paymentProof: initialPaymentProof,
    openReceivables: candidates,
  };
}

/** 1-click Inbox confirmation: records full/partial payment + sends dynamic 24h thank-you reply. */
export async function confirmWhatsAppPaymentReceipt(args: {
  tenantId: string;
  conversationId: string;
  receiptId: string;
  receivableId: string;
  amount: number;
  method?: string;
  customReplyText?: string;
  /** Reply language chosen in the inbox; omitted means detect it from the customer's recent messages. */
  language?: CustomerLanguage;
  sendReply?: boolean;
  actorUserId: string;
  actorName: string;
}): Promise<{
  ok: true;
  receipt: StoredPaymentReceiptRow;
  paymentId: string;
  paymentKind: "full" | "partial";
  remainingAfter: number;
  replySent: boolean;
  replyMode: "free_form" | "template" | "skipped";
  replyError?: string;
} | { ok: false; error: string }> {
  const receipt = check(
    await sb()
      .from("WhatsAppPaymentReceipt")
      .select("*")
      .eq("tenantId", args.tenantId)
      .eq("conversationId", args.conversationId)
      .eq("id", args.receiptId)
      .maybeSingle(),
  ) as StoredPaymentReceiptRow | null;
  if (!receipt) return { ok: false, error: "Payment receipt was not found." };
  if (receipt.status === "confirmed" || receipt.status === "auto_recorded") {
    return { ok: false, error: "This payment receipt has already been recorded." };
  }

  const conv = check(
    await sb()
      .from("WhatsAppConversation")
      .select("id,phoneNumberId,recipient,profileName,lastInboundAt")
      .eq("tenantId", args.tenantId)
      .eq("id", args.conversationId)
      .maybeSingle(),
  ) as { id: string; phoneNumberId: string; recipient: string; profileName: string; lastInboundAt: string | null } | null;
  if (!conv) return { ok: false, error: "Conversation not found." };

  // The receivable must belong to this conversation's customer (same matching used to list candidates).
  const candidates = await findOpenReceivablesForContact(args.tenantId, conv.recipient, null);
  if (!candidates.some((c) => c.id === args.receivableId)) {
    const convRow = check(
      await sb().from("WhatsAppConversation").select("partyId").eq("tenantId", args.tenantId).eq("id", conv.id).maybeSingle(),
    ) as { partyId: string | null } | null;
    const byParty = convRow?.partyId
      ? await findOpenReceivablesForContact(args.tenantId, conv.recipient, convRow.partyId)
      : [];
    if (!byParty.some((c) => c.id === args.receivableId)) {
      return { ok: false, error: "That invoice does not belong to this customer." };
    }
  }

  // The DB forbids two recorded receipts with one bank reference; check first so we never record a payment
  // and then fail to mark the receipt confirmed.
  const ref = receipt.transactionRef?.trim();
  if (ref) {
    const dup = check(
      await sb()
        .from("WhatsAppPaymentReceipt")
        .select("id")
        .eq("tenantId", args.tenantId)
        .ilike("transactionRef", ref)
        .neq("id", receipt.id)
        .in("status", ["auto_recorded", "confirmed"])
        .limit(1)
        .maybeSingle(),
    );
    if (dup) return { ok: false, error: "A payment with this bank transaction reference was already recorded." };
  }

  // Claim the receipt atomically so concurrent confirms cannot both record a payment.
  // A stale claim (crashed request) becomes reclaimable after 5 minutes.
  const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
  const restoreStatus = receipt.status === "processing" ? "pending_review" : receipt.status;
  const claim = check(
    await sb()
      .from("WhatsAppPaymentReceipt")
      .update({ status: "processing", updatedAt: nowIso() })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId)
      .or(`status.in.(pending_review,duplicate,rejected),and(status.eq.processing,updatedAt.lt.${staleBefore})`)
      .select("id"),
  ) as Array<{ id: string }> | null;
  if (!claim?.length) return { ok: false, error: "This payment receipt is already being processed." };
  const releaseClaim = () =>
    sb()
      .from("WhatsAppPaymentReceipt")
      .update({ status: restoreStatus, updatedAt: nowIso() })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId)
      .eq("status", "processing")
      .then(() => undefined, () => undefined);

  let recorded: Awaited<ReturnType<typeof recordWhatsAppReceivablePayment>>;
  try {
    recorded = await recordWhatsAppReceivablePayment({
    tenantId: args.tenantId,
    receivableId: args.receivableId,
    amount: args.amount,
    paidOn: receipt.transactionDate,
    method: args.method || mapBankMethod(receipt.bankName),
    reference: receipt.transactionRef,
    notes: `Confirmed from WhatsApp payment receipt${receipt.bankName ? ` (${receipt.bankName})` : ""}`,
    actorUserId: args.actorUserId,
    actorName: args.actorName,
    via: "whatsapp_inbox",
    });
  } catch (error) {
    await releaseClaim();
    throw error;
  }
  if (!recorded.ok) {
    await releaseClaim();
    return { ok: false, error: recorded.message };
  }

  const company = await resolveCompanyForTenant(args.tenantId).catch(() => null);
  const replyLanguage: CustomerLanguage =
    args.language ?? (await detectConversationLanguage(conv.id).catch(() => "en" as CustomerLanguage));
  const replyText =
    args.customReplyText?.trim() ||
    buildDynamicPaymentReply({
      customerName: recorded.partyName || conv.profileName || "Customer",
      companyName: company?.name?.trim() || "our company",
      amountPaid: recorded.amountRecorded,
      remainingBalance: recorded.remainingAfter,
      invoiceNo: recorded.invoiceNo,
      language: replyLanguage,
    });

  let replyResult: { ok: boolean; mode: "free_form" | "template" | "skipped"; messageId?: string; error?: string } = {
    ok: false,
    mode: "skipped",
  };
  if (args.sendReply !== false) {
    replyResult = await sendDynamicPaymentReply({
      tenantId: args.tenantId,
      conversationId: conv.id,
      phoneNumberId: conv.phoneNumberId,
      recipient: conv.recipient,
      lastInboundAt: conv.lastInboundAt,
      receivableId: args.receivableId,
      paymentId: recorded.paymentId,
      amountPaid: recorded.amountRecorded,
      remainingAfter: recorded.remainingAfter,
      partyName: recorded.partyName,
      invoiceNo: recorded.invoiceNo,
      text: replyText,
      source: "human-payment-thanks",
      language: replyLanguage,
      triggeredBy: `${args.actorName} (WhatsApp receipt)`,
      createdBy: args.actorUserId,
    });
  }

  const now = nowIso();
  // The payment is already recorded: if the full update fails, still mark the receipt confirmed so a stale
  // "processing" claim can never be reclaimed and record the same payment twice.
  const markConfirmedOnly = () =>
    sb()
      .from("WhatsAppPaymentReceipt")
      .update({ status: "confirmed", paymentId: recorded.paymentId, updatedAt: now })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId)
      .then(() => undefined, () => undefined);
  const updated = await (async () => check(
    await sb()
      .from("WhatsAppPaymentReceipt")
      .update({
        status: "confirmed",
        amount: recorded.amountRecorded,
        matchedReceivableId: args.receivableId,
        matchedInvoiceNo: recorded.invoiceNo,
        paymentId: recorded.paymentId,
        paymentKind: recorded.paymentKind,
        remainingAfter: recorded.remainingAfter,
        replyMessageId: replyResult.messageId ?? null,
        draftReplyText: replyText,
        reviewedBy: args.actorUserId,
        reviewedAt: now,
        updatedAt: now,
      })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId)
      .select("*")
      .single(),
  ))().catch(async (error) => {
    await markConfirmedOnly();
    throw error;
  }) as StoredPaymentReceiptRow;

  await updateMessagePaymentProofPayload(args.tenantId, receipt.messageId, {
    receiptId: updated.id,
    status: "confirmed",
    amount: recorded.amountRecorded,
    currency: updated.currency,
    bankName: updated.bankName,
    transactionRef: updated.transactionRef,
    transactionStatus: updated.transactionStatus,
    confidence: updated.confidence,
    matchedReceivableId: args.receivableId,
    matchedInvoiceNo: recorded.invoiceNo,
    paymentId: recorded.paymentId,
    paymentKind: recorded.paymentKind,
    remainingAfter: recorded.remainingAfter,
    guardrailReasons: [],
  });

  return {
    ok: true,
    receipt: updated,
    paymentId: recorded.paymentId,
    paymentKind: recorded.paymentKind,
    remainingAfter: recorded.remainingAfter,
    replySent: replyResult.ok,
    replyMode: replyResult.mode,
    replyError: replyResult.error,
  };
}

/**
 * 1-click Inbox confirmation of a COMBINED payment: one customer receipt that pays several open invoices.
 * Each invoice gets its own `ReceivablePayment` (own CAS, history and rollback via `recordWhatsAppReceivablePayment`)
 * sharing the bank reference, and its own thank-you message. Not atomic across invoices: if one fails, the earlier
 * ones stay recorded (kept on `allocations`) and a retry skips them, so a payment is never booked twice.
 */
export async function confirmWhatsAppCombinedPayment(args: {
  tenantId: string;
  conversationId: string;
  receiptId: string;
  allocations: Array<{ receivableId: string; amount: number }>;
  method?: string;
  language?: CustomerLanguage;
  sendReply?: boolean;
  actorUserId: string;
  actorName: string;
}): Promise<
  | {
      ok: true;
      receipt: StoredPaymentReceiptRow;
      payments: RecordedPaymentAllocation[];
      repliesSent: number;
      replyError?: string;
    }
  | { ok: false; error: string; recorded?: RecordedPaymentAllocation[] }
> {
  const receipt = check(
    await sb()
      .from("WhatsAppPaymentReceipt")
      .select("*")
      .eq("tenantId", args.tenantId)
      .eq("conversationId", args.conversationId)
      .eq("id", args.receiptId)
      .maybeSingle(),
  ) as StoredPaymentReceiptRow | null;
  if (!receipt) return { ok: false, error: "Payment receipt was not found." };
  if (receipt.status === "confirmed" || receipt.status === "auto_recorded") {
    return { ok: false, error: "This payment receipt has already been recorded." };
  }

  const conv = check(
    await sb()
      .from("WhatsAppConversation")
      .select("id,phoneNumberId,recipient,profileName,lastInboundAt,partyId")
      .eq("tenantId", args.tenantId)
      .eq("id", args.conversationId)
      .maybeSingle(),
  ) as {
    id: string;
    phoneNumberId: string;
    recipient: string;
    profileName: string;
    lastInboundAt: string | null;
    partyId: string | null;
  } | null;
  if (!conv) return { ok: false, error: "Conversation not found." };

  // Invoices already booked from this receipt by an earlier, interrupted attempt are never booked again.
  const alreadyRecorded: RecordedPaymentAllocation[] = Array.isArray(receipt.allocations) ? receipt.allocations : [];
  const recordedIds = new Set(alreadyRecorded.map((a) => a.receivableId));

  const seen = new Set<string>();
  const requested: Array<{ receivableId: string; amount: number }> = [];
  for (const row of args.allocations) {
    const receivableId = typeof row.receivableId === "string" ? row.receivableId.trim() : "";
    const amount = Math.round(Number(row.amount) * 100) / 100;
    if (!receivableId || !Number.isFinite(amount) || amount <= 0) {
      return { ok: false, error: "Every invoice needs a payment amount above zero." };
    }
    if (seen.has(receivableId)) return { ok: false, error: "The same invoice was listed twice." };
    seen.add(receivableId);
    if (!recordedIds.has(receivableId)) requested.push({ receivableId, amount });
  }
  if (!requested.length && !alreadyRecorded.length) {
    return { ok: false, error: "Choose at least one invoice." };
  }

  // Every invoice must belong to this customer (same lookups the single-invoice confirm uses).
  const byPhone = await findOpenReceivablesForContact(args.tenantId, conv.recipient, null);
  const byParty = conv.partyId ? await findOpenReceivablesForContact(args.tenantId, conv.recipient, conv.partyId) : [];
  const owned = new Map<string, OpenReceivableCandidate>();
  for (const c of [...byPhone, ...byParty]) owned.set(c.id, c);
  for (const row of requested) {
    const candidate = owned.get(row.receivableId);
    if (!candidate) return { ok: false, error: "One of those invoices does not belong to this customer." };
    if (row.amount > candidate.outstanding + 0.005) {
      return {
        ok: false,
        error: `${candidate.latestInvoiceNo || candidate.referenceNo} only has PKR ${candidate.outstanding.toLocaleString("en-PK")} outstanding.`,
      };
    }
  }

  const ref = receipt.transactionRef?.trim();
  if (ref) {
    const dup = check(
      await sb()
        .from("WhatsAppPaymentReceipt")
        .select("id")
        .eq("tenantId", args.tenantId)
        .ilike("transactionRef", ref)
        .neq("id", receipt.id)
        .in("status", ["auto_recorded", "confirmed"])
        .limit(1)
        .maybeSingle(),
    );
    if (dup) return { ok: false, error: "A payment with this bank transaction reference was already recorded." };
  }

  const staleBefore = new Date(Date.now() - 5 * 60_000).toISOString();
  const restoreStatus = receipt.status === "processing" ? "pending_review" : receipt.status;
  const claim = check(
    await sb()
      .from("WhatsAppPaymentReceipt")
      .update({ status: "processing", updatedAt: nowIso() })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId)
      .or(`status.in.(pending_review,duplicate,rejected),and(status.eq.processing,updatedAt.lt.${staleBefore})`)
      .select("id"),
  ) as Array<{ id: string }> | null;
  if (!claim?.length) return { ok: false, error: "This payment receipt is already being processed." };

  const payments: RecordedPaymentAllocation[] = [...alreadyRecorded];
  const persistProgress = async (status: StoredPaymentReceiptRow["status"]) => {
    await sb()
      .from("WhatsAppPaymentReceipt")
      .update({ status, allocations: payments, updatedAt: nowIso() })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId)
      .then(() => undefined, () => undefined);
    await updateMessagePaymentProofPayload(args.tenantId, receipt.messageId, {
      receiptId: receipt.id,
      status,
      amount: receipt.amount,
      currency: receipt.currency,
      bankName: receipt.bankName,
      transactionRef: receipt.transactionRef,
      transactionStatus: receipt.transactionStatus,
      confidence: receipt.confidence,
      guardrailReasons: [],
      suggestedAllocations: receipt.suggestedAllocations ?? [],
      allocations: payments,
    }).catch(() => undefined);
  };

  // Oldest invoice first, so the thank-yous and the payment log read in the order the invoices fell due.
  const rank = new Map(orderOldestFirst([...owned.values()]).map((c, i) => [c.id, i]));
  requested.sort((a, b) => (rank.get(a.receivableId) ?? 0) - (rank.get(b.receivableId) ?? 0));

  // One thank-you per payment (customer, invoice, amount paid, remaining), oldest invoice first.
  let repliesSent = 0;
  let replyError: string | undefined;
  let firstReplyMessageId: string | null = null;
  const sendReplies = async (items: Array<{ allocation: RecordedPaymentAllocation; partyName: string }>) => {
    if (args.sendReply === false || !items.length) return;
    const company = await resolveCompanyForTenant(args.tenantId).catch(() => null);
    const replyLanguage: CustomerLanguage =
      args.language ?? (await detectConversationLanguage(conv.id).catch(() => "en" as CustomerLanguage));
    for (const { allocation, partyName } of items) {
      const text = buildDynamicPaymentReply({
        customerName: partyName || conv.profileName || "Customer",
        companyName: company?.name?.trim() || "our company",
        amountPaid: allocation.amount,
        remainingBalance: allocation.remainingAfter,
        invoiceNo: allocation.invoiceNo,
        language: replyLanguage,
      });
      const sent = await sendDynamicPaymentReply({
        tenantId: args.tenantId,
        conversationId: conv.id,
        phoneNumberId: conv.phoneNumberId,
        recipient: conv.recipient,
        lastInboundAt: conv.lastInboundAt,
        receivableId: allocation.receivableId,
        paymentId: allocation.paymentId,
        amountPaid: allocation.amount,
        remainingAfter: allocation.remainingAfter,
        partyName,
        invoiceNo: allocation.invoiceNo,
        text,
        source: "human-payment-thanks",
        language: replyLanguage,
        triggeredBy: `${args.actorName} (WhatsApp receipt)`,
        createdBy: args.actorUserId,
      });
      if (sent.ok) repliesSent += 1;
      else replyError = sent.error ?? replyError;
      if (!firstReplyMessageId && sent.messageId) firstReplyMessageId = sent.messageId;
    }
  };

  const recordedNow: Array<{ allocation: RecordedPaymentAllocation; partyName: string }> = [];
  for (const [index, row] of requested.entries()) {
    let result: Awaited<ReturnType<typeof recordWhatsAppReceivablePayment>>;
    try {
      result = await recordWhatsAppReceivablePayment({
        tenantId: args.tenantId,
        receivableId: row.receivableId,
        amount: row.amount,
        paidOn: receipt.transactionDate,
        method: args.method || mapBankMethod(receipt.bankName),
        reference: receipt.transactionRef,
        notes: `Confirmed from WhatsApp payment receipt${receipt.bankName ? ` (${receipt.bankName})` : ""} — combined payment, invoice ${index + 1 + alreadyRecorded.length} of ${requested.length + alreadyRecorded.length}`,
        actorUserId: args.actorUserId,
        actorName: args.actorName,
        via: "whatsapp_inbox",
      });
    } catch (error) {
      await persistProgress(restoreStatus);
      throw error;
    }
    if (!result.ok) {
      await persistProgress(restoreStatus);
      // The customer was already credited for these invoices: thank them now, not on the retry.
      await sendReplies(recordedNow).catch(() => undefined);
      const done = payments.length - alreadyRecorded.length;
      return {
        ok: false,
        error: done
          ? `Recorded ${done} of ${requested.length} invoice(s); stopped at ${owned.get(row.receivableId)?.latestInvoiceNo || row.receivableId}: ${result.message} Confirm again to continue.`
          : result.message,
        recorded: payments,
      };
    }
    const allocation: RecordedPaymentAllocation = {
      receivableId: row.receivableId,
      invoiceNo: result.invoiceNo,
      amount: result.amountRecorded,
      paymentId: result.paymentId,
      remainingAfter: result.remainingAfter,
      paymentKind: result.paymentKind,
    };
    payments.push(allocation);
    recordedNow.push({ allocation, partyName: result.partyName });
    // Persist after every invoice so a crash can never lead to a payment being booked twice.
    await sb()
      .from("WhatsAppPaymentReceipt")
      .update({ allocations: payments, updatedAt: nowIso() })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId)
      .then(() => undefined, () => undefined);
  }

  // Thank-yous are best-effort: the payments are already booked, so a send failure must not strand the receipt.
  await sendReplies(recordedNow).catch((error) => {
    replyError = error instanceof Error ? error.message : "Could not send the thank-you message.";
  });

  const now = nowIso();
  const first = payments[0]!;
  const updated = await (async () => check(
    await sb()
      .from("WhatsAppPaymentReceipt")
      .update({
        status: "confirmed",
        allocations: payments,
        matchedReceivableId: first.receivableId,
        matchedInvoiceNo: payments.map((p) => p.invoiceNo).join(", "),
        paymentId: first.paymentId,
        paymentKind: null,
        remainingAfter: Math.round(payments.reduce((sum, p) => sum + p.remainingAfter, 0) * 100) / 100,
        replyMessageId: firstReplyMessageId,
        reviewedBy: args.actorUserId,
        reviewedAt: now,
        updatedAt: now,
      })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId)
      .select("*")
      .single(),
  ))().catch(async (error) => {
    // Payments are booked: never leave the claim as 'processing' (a stale claim would be reclaimable).
    await sb()
      .from("WhatsAppPaymentReceipt")
      .update({ status: "confirmed", allocations: payments, paymentId: first.paymentId, updatedAt: now })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId)
      .then(() => undefined, () => undefined);
    throw error;
  }) as StoredPaymentReceiptRow;

  await updateMessagePaymentProofPayload(args.tenantId, receipt.messageId, {
    receiptId: updated.id,
    status: "confirmed",
    amount: updated.amount,
    currency: updated.currency,
    bankName: updated.bankName,
    transactionRef: updated.transactionRef,
    transactionStatus: updated.transactionStatus,
    confidence: updated.confidence,
    matchedReceivableId: first.receivableId,
    matchedInvoiceNo: updated.matchedInvoiceNo,
    paymentId: first.paymentId,
    guardrailReasons: [],
    suggestedAllocations: receipt.suggestedAllocations ?? [],
    allocations: payments,
  });

  return { ok: true, receipt: updated, payments, repliesSent, replyError };
}

export async function dismissWhatsAppPaymentReceipt(args: {
  tenantId: string;
  conversationId: string;
  receiptId: string;
  actorUserId: string;
}): Promise<{ ok: boolean; error?: string }> {
  const receipt = check(
    await sb()
      .from("WhatsAppPaymentReceipt")
      .select("id,messageId,status,amount,currency,bankName,transactionRef,transactionStatus,confidence")
      .eq("tenantId", args.tenantId)
      .eq("conversationId", args.conversationId)
      .eq("id", args.receiptId)
      .maybeSingle(),
  ) as Pick<StoredPaymentReceiptRow, "id" | "messageId" | "status" | "amount" | "currency" | "bankName" | "transactionRef" | "transactionStatus" | "confidence"> | null;
  if (!receipt) return { ok: false, error: "Payment receipt was not found." };
  if (receipt.status === "confirmed" || receipt.status === "auto_recorded") {
    return { ok: false, error: "Cannot dismiss an already recorded payment." };
  }
  if (receipt.status === "processing") {
    return { ok: false, error: "This payment receipt is being confirmed right now." };
  }
  const now = nowIso();
  check(
    await sb()
      .from("WhatsAppPaymentReceipt")
      .update({ status: "rejected", reviewedBy: args.actorUserId, reviewedAt: now, updatedAt: now })
      .eq("id", receipt.id)
      .eq("tenantId", args.tenantId),
  );
  await updateMessagePaymentProofPayload(args.tenantId, receipt.messageId, {
    receiptId: receipt.id,
    status: "rejected",
    amount: receipt.amount,
    currency: receipt.currency,
    bankName: receipt.bankName,
    transactionRef: receipt.transactionRef,
    transactionStatus: receipt.transactionStatus,
    confidence: receipt.confidence,
    guardrailReasons: [],
  });
  return { ok: true };
}

function mapBankMethod(bankName: string | null | undefined): string {
  const lower = (bankName ?? "").toLowerCase();
  if (lower.includes("jazzcash")) return "jazzcash";
  if (lower.includes("easypaisa")) return "easypaisa";
  if (lower.includes("raast")) return "raast";
  if (lower.includes("cash")) return "cash";
  return "bank_transfer";
}

async function updateMessagePaymentProofPayload(
  tenantId: string,
  messageId: string,
  paymentProof: Record<string, unknown>,
) {
  const row = await sb()
    .from("WhatsAppInboxMessage")
    .select("payload")
    .eq("tenantId", tenantId)
    .eq("id", messageId)
    .maybeSingle();
  if (row.error || !row.data) return;
  const existing =
    row.data.payload && typeof row.data.payload === "object"
      ? (row.data.payload as Record<string, unknown>)
      : {};
  await sb()
    .from("WhatsAppInboxMessage")
    .update({ payload: { ...existing, paymentProof } })
    .eq("tenantId", tenantId)
    .eq("id", messageId);
}
