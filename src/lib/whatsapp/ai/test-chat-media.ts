import {
  buildDuplicateReceiptReply,
  buildDynamicPaymentReply,
  evaluatePaymentProofGuardrails,
  guardrailReasonSummary,
  type OpenReceivableCandidate,
  type PaymentReceiptMode,
} from "./payment-proof-rules";
import type { ExtractedPaymentProof } from "./media-vision";
import type { AutoReplyDecision, CustomerLanguage } from "./core";
import type {
  TestChatPaymentSimulation,
  TestChatSimulatedPayment,
} from "./test-chat-suggestions";

export const DEFAULT_SAMPLE_RECEIVABLE_AMOUNT = 50_000;
export const DEFAULT_SAMPLE_RECEIVABLE_INVOICE = "INV-TEST-001";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normRef(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

/**
 * Applies prior simulated payments from the current Test Chat session to open receivable candidates
 * in memory so sequential partial payments (e.g. 30k then 20k on a 100k invoice) and follow-up
 * balance questions see the updated remaining balance without writing to the database.
 */
export function applySimulatedPaymentsToCandidates(
  candidates: readonly OpenReceivableCandidate[],
  simulatedPayments: readonly TestChatSimulatedPayment[] | undefined,
): OpenReceivableCandidate[] {
  if (!simulatedPayments?.length || !candidates.length) {
    return [...candidates];
  }
  const adjusted: OpenReceivableCandidate[] = [];
  for (const candidate of candidates) {
    const cId = candidate.id.trim();
    const cRef = normRef(candidate.referenceNo);
    const cInv = normRef(candidate.latestInvoiceNo);
    let paidInSession = 0;

    for (const payment of simulatedPayments) {
      if (
        typeof payment.amount !== "number" ||
        !Number.isFinite(payment.amount) ||
        payment.amount <= 0
      ) {
        continue;
      }
      const pId = (payment.receivableId ?? "").trim();
      const pInv = normRef(payment.invoiceNo);
      const matchesId = Boolean(pId && cId && pId === cId);
      const matchesInvoice = Boolean(
        !matchesId && pInv && (pInv === cInv || pInv === cRef),
      );
      if (matchesId || matchesInvoice) {
        paidInSession = round2(paidInSession + payment.amount);
      }
    }

    if (paidInSession <= 0) {
      adjusted.push(candidate);
      continue;
    }

    const nextAmountPaid = round2(candidate.amountPaid + paidInSession);
    const nextOutstanding = Math.max(0, round2(candidate.outstanding - paidInSession));
    if (nextOutstanding <= 0.005) {
      // Fully settled in the current sandbox session
      continue;
    }
    adjusted.push({
      ...candidate,
      amountPaid: nextAmountPaid,
      outstanding: nextOutstanding,
      status: "in_process",
    });
  }
  return adjusted;
}

/** Builds a deterministic in-memory open receivable fixture for read-only payment testing. */
export function buildSampleTestReceivable(options?: {
  amount?: number;
  invoiceNo?: string;
}): OpenReceivableCandidate {
  const rawAmount = Number(options?.amount);
  const amount =
    Number.isFinite(rawAmount) && rawAmount > 0
      ? Math.round(rawAmount * 100) / 100
      : DEFAULT_SAMPLE_RECEIVABLE_AMOUNT;
  const invoiceNo =
    options?.invoiceNo?.trim().slice(0, 60) || DEFAULT_SAMPLE_RECEIVABLE_INVOICE;

  return {
    id: "sample-receivable",
    referenceNo: invoiceNo,
    latestInvoiceNo: invoiceNo,
    partyId: null,
    partyName: "Sample Customer",
    contactPhone: "",
    amountTotal: amount,
    amountPaid: 0,
    outstanding: amount,
    dueDate: null,
    invoiceDate: null,
    status: "sent",
  };
}

/**
 * Pure, read-only simulation of `processInboundPaymentProof` for Test Chat.
 * Mirrors production guardrail matching, duplicate handling, and reply generation
 * without touching Receivables, Payments, or WhatsApp tables.
 */
export function simulatePaymentProofOutcome(input: {
  extraction: ExtractedPaymentProof;
  caption?: string;
  candidates: OpenReceivableCandidate[];
  duplicateImage: boolean;
  duplicateTransactionRef: boolean;
  mode: PaymentReceiptMode;
  confidenceThreshold: number;
  companyName: string;
  customerName?: string | null;
  language: CustomerLanguage;
}): {
  decision: AutoReplyDecision;
  paymentSimulation: TestChatPaymentSimulation;
} {
  const evaluation = evaluatePaymentProofGuardrails({
    extraction: input.extraction,
    caption: input.caption,
    candidates: input.candidates,
    duplicateImage: input.duplicateImage,
    duplicateTransactionRef: input.duplicateTransactionRef,
    confidenceThreshold: input.confidenceThreshold,
  });

  const matched = evaluation.matchedReceivable;
  const isDuplicate = input.duplicateImage || input.duplicateTransactionRef;
  const companyName = input.companyName.trim() || "our company";
  const resolvedCustomerName =
    matched?.partyName?.trim() || input.customerName?.trim() || "Customer";

  const draftReplyText =
    matched && input.extraction.amount && evaluation.remainingAfter !== null
      ? buildDynamicPaymentReply({
          customerName: resolvedCustomerName,
          companyName,
          amountPaid: input.extraction.amount,
          remainingBalance: evaluation.remainingAfter,
          invoiceNo: matched.latestInvoiceNo || matched.referenceNo,
          language: input.language,
        })
      : null;

  const baseSimulation: Omit<
    TestChatPaymentSimulation,
    "outcome" | "wouldRecordPayment"
  > = {
    mode: input.mode,
    matchedReceivable: matched
      ? {
          id: matched.id,
          invoiceNo: matched.latestInvoiceNo || matched.referenceNo,
          partyName: matched.partyName,
          outstanding: matched.outstanding,
        }
      : null,
    openReceivablesCount: input.candidates.length,
    paymentKind: evaluation.paymentKind,
    remainingAfter: evaluation.remainingAfter,
    guardrailReasons: evaluation.guardrailReasons,
    simulatedCustomerName:
      input.customerName?.trim() || matched?.partyName?.trim() || null,
    draftReplyText,
    suggestedAllocations: evaluation.suggestedAllocations.map((a) => ({
      invoiceNo: a.invoiceNo,
      amount: a.amount,
      outstanding: a.outstanding,
    })),
    combined: evaluation.combined,
    overpaysBy: evaluation.overpaysBy,
  };

  if (isDuplicate) {
    const replyText = buildDuplicateReceiptReply(input.language);
    return {
      decision: {
        kind: "answer",
        answer: replyText,
        language: input.language,
        confidence: 1,
        sources: [],
      },
      paymentSimulation: {
        ...baseSimulation,
        outcome: "duplicate",
        draftReplyText: replyText,
        wouldRecordPayment: false,
      },
    };
  }

  if (
    input.mode === "auto_record" &&
    evaluation.eligibleForAutoRecord &&
    matched &&
    input.extraction.amount &&
    draftReplyText
  ) {
    return {
      decision: {
        kind: "answer",
        answer: draftReplyText,
        language: input.language,
        confidence: input.extraction.confidence,
        sources: [],
      },
      paymentSimulation: {
        ...baseSimulation,
        outcome: "auto_record",
        wouldRecordPayment: true,
      },
    };
  }

  const reason =
    evaluation.combined && input.extraction.amount
      ? `Combined payment PKR ${input.extraction.amount.toLocaleString("en-PK")} may cover ${evaluation.suggestedAllocations
          .map((a) => a.invoiceNo)
          .join(", ")} — confirm the split in inbox.`
      : evaluation.guardrailReasons.length > 0
      ? `Payment screenshot needs review: ${guardrailReasonSummary(evaluation.guardrailReasons)}.`
      : matched && input.extraction.amount
        ? `Payment screenshot extracted: PKR ${input.extraction.amount.toLocaleString("en-PK")} (${evaluation.paymentKind ?? "payment"}) for ${matched.latestInvoiceNo || matched.referenceNo}. Confirm in inbox.`
        : "Customer sent a payment receipt screenshot for review.";

  return {
    decision: {
      kind: "handoff",
      code: "needs_person",
      reason,
      confidence: input.extraction.confidence,
      sources: [],
    },
    paymentSimulation: {
      ...baseSimulation,
      outcome: "pending_review",
      wouldRecordPayment: false,
    },
  };
}
