import { describe, expect, it } from "vitest";
import type { ExtractedPaymentProof } from "./media-vision";
import type { OpenReceivableCandidate } from "./payment-proof-rules";
import {
  applySimulatedPaymentsToCandidates,
  buildSampleTestReceivable,
  simulatePaymentProofOutcome,
} from "./test-chat-media";

const baseExtraction: ExtractedPaymentProof = {
  kind: "payment_receipt",
  summary: "Meezan Bank Raast transfer of PKR 30,000",
  transactionStatus: "completed",
  amount: 30_000,
  currency: "PKR",
  bankOrApp: "Meezan Bank",
  transactionRef: "231620",
  transactionDate: "2026-11-20",
  senderName: "Muhammad Moiz Khan",
  receiverName: "Fawad Ali Khan",
  receiverAccountLast4: "0011",
  invoiceRefMentioned: null,
  confidence: 0.96,
};

function makeReceivable(overrides?: Partial<OpenReceivableCandidate>): OpenReceivableCandidate {
  return {
    ...buildSampleTestReceivable({ amount: 50_000, invoiceNo: "INV-0014" }),
    partyName: "Moiz Traders",
    ...overrides,
  };
}

describe("simulatePaymentProofOutcome", () => {
  it("keeps payment pending_review in assist_confirm mode with draft reply", () => {
    const res = simulatePaymentProofOutcome({
      extraction: baseExtraction,
      candidates: [makeReceivable()],
      duplicateImage: false,
      duplicateTransactionRef: false,
      mode: "assist_confirm",
      confidenceThreshold: 0.9,
      companyName: "Amekit Sales and Collect Services",
      language: "en",
    });

    expect(res.paymentSimulation).toMatchObject({
      mode: "assist_confirm",
      outcome: "pending_review",
      paymentKind: "partial",
      remainingAfter: 20_000,
      wouldRecordPayment: false,
      guardrailReasons: [],
    });
    expect(res.decision.kind).toBe("handoff");
    expect(res.paymentSimulation.draftReplyText).toContain("PKR 30,000");
    expect(res.paymentSimulation.draftReplyText).toContain("PKR 20,000");
  });

  it("simulates auto_record full settlement with Roman Urdu reply when all guardrails pass", () => {
    const res = simulatePaymentProofOutcome({
      extraction: { ...baseExtraction, amount: 50_000 },
      candidates: [makeReceivable()],
      duplicateImage: false,
      duplicateTransactionRef: false,
      mode: "auto_record",
      confidenceThreshold: 0.9,
      companyName: "Amekit Sales and Collect Services",
      language: "ur",
    });

    expect(res.paymentSimulation).toMatchObject({
      mode: "auto_record",
      outcome: "auto_record",
      paymentKind: "full",
      remainingAfter: 0,
      wouldRecordPayment: true,
      guardrailReasons: [],
    });
    expect(res.decision).toMatchObject({
      kind: "answer",
      language: "ur",
    });
    if (res.decision.kind === "answer") {
      expect(res.decision.answer).toContain("PKR 50,000");
      expect(res.decision.answer).toContain("mukammal");
    }
  });

  it("blocks auto_record on duplicate image or duplicate transaction reference", () => {
    const res = simulatePaymentProofOutcome({
      extraction: baseExtraction,
      candidates: [makeReceivable()],
      duplicateImage: false,
      duplicateTransactionRef: true,
      mode: "auto_record",
      confidenceThreshold: 0.9,
      companyName: "Amekit Sales and Collect Services",
      language: "en",
    });

    expect(res.paymentSimulation.outcome).toBe("duplicate");
    expect(res.paymentSimulation.wouldRecordPayment).toBe(false);
    expect(res.paymentSimulation.guardrailReasons).toContain("duplicate_transaction_ref");
    expect(res.decision.kind).toBe("answer");
    if (res.decision.kind === "answer") {
      expect(res.decision.answer.toLowerCase()).toContain("already received");
    }
  });

  it("flags low_confidence, overpayment, non-completed, and ambiguous multiple invoices", () => {
    const ambiguous = simulatePaymentProofOutcome({
      extraction: { ...baseExtraction, confidence: 0.65, transactionStatus: "pending" },
      candidates: [
        makeReceivable({ id: "r1", referenceNo: "INV-001", latestInvoiceNo: "INV-001", outstanding: 10_000 }),
        makeReceivable({ id: "r2", referenceNo: "INV-002", latestInvoiceNo: "INV-002", outstanding: 20_000 }),
      ],
      duplicateImage: false,
      duplicateTransactionRef: false,
      mode: "auto_record",
      confidenceThreshold: 0.9,
      companyName: "Amekit Sales and Collect Services",
      language: "en",
    });

    expect(ambiguous.paymentSimulation.outcome).toBe("pending_review");
    expect(ambiguous.paymentSimulation.wouldRecordPayment).toBe(false);
    expect(ambiguous.paymentSimulation.guardrailReasons).toEqual(
      expect.arrayContaining([
        "transaction_not_completed",
        "low_confidence",
        "ambiguous_multiple_invoices",
      ]),
    );
    expect(ambiguous.decision.kind).toBe("handoff");

    const overpaid = simulatePaymentProofOutcome({
      extraction: { ...baseExtraction, amount: 80_000 },
      candidates: [makeReceivable({ outstanding: 50_000 })],
      duplicateImage: false,
      duplicateTransactionRef: false,
      mode: "auto_record",
      confidenceThreshold: 0.9,
      companyName: "Amekit Sales and Collect Services",
      language: "en",
    });

    expect(overpaid.paymentSimulation.wouldRecordPayment).toBe(false);
    expect(overpaid.paymentSimulation.guardrailReasons).toContain("overpayment_exceeds_outstanding");
  });

  it("accumulates sequential partial payments in the same sandbox session (100k -> -30k = 70k -> -20k = 50k -> -50k = 0)", () => {
    const initialCandidate = makeReceivable({
      id: "RCV-2026-000003",
      referenceNo: "COL-0126",
      latestInvoiceNo: "COL-0126",
      partyName: "Salman Chaudhry",
      amountTotal: 100_000,
      amountPaid: 0,
      outstanding: 100_000,
    });

    // Turn 1: PKR 30,000 partial payment
    const turn1 = simulatePaymentProofOutcome({
      extraction: { ...baseExtraction, amount: 30_000, transactionRef: "231620" },
      candidates: [initialCandidate],
      duplicateImage: false,
      duplicateTransactionRef: false,
      mode: "auto_record",
      confidenceThreshold: 0.9,
      companyName: "M Aslam Bhatti and Company",
      customerName: "Salman Chaudhry",
      language: "en",
    });

    expect(turn1.paymentSimulation).toMatchObject({
      outcome: "auto_record",
      paymentKind: "partial",
      remainingAfter: 70_000,
      wouldRecordPayment: true,
    });
    expect(turn1.paymentSimulation.draftReplyText).toContain("PKR 70,000");

    // Apply Turn 1's simulated payment before Turn 2
    const candidatesForTurn2 = applySimulatedPaymentsToCandidates([initialCandidate], [
      {
        receivableId: "RCV-2026-000003",
        invoiceNo: "COL-0126",
        amount: 30_000,
        transactionRef: "231620",
      },
    ]);
    expect(candidatesForTurn2).toHaveLength(1);
    expect(candidatesForTurn2[0]).toMatchObject({
      id: "RCV-2026-000003",
      amountPaid: 30_000,
      outstanding: 70_000,
    });

    // Turn 2: PKR 20,000 partial payment -> remaining must be PKR 50,000 (not 80,000)
    const turn2 = simulatePaymentProofOutcome({
      extraction: { ...baseExtraction, amount: 20_000, transactionRef: "269209" },
      candidates: candidatesForTurn2,
      duplicateImage: false,
      duplicateTransactionRef: false,
      mode: "auto_record",
      confidenceThreshold: 0.9,
      companyName: "M Aslam Bhatti and Company",
      customerName: "Salman Chaudhry",
      language: "en",
    });

    expect(turn2.paymentSimulation).toMatchObject({
      outcome: "auto_record",
      paymentKind: "partial",
      remainingAfter: 50_000,
      wouldRecordPayment: true,
    });
    expect(turn2.paymentSimulation.draftReplyText).toContain("PKR 20,000");
    expect(turn2.paymentSimulation.draftReplyText).toContain("PKR 50,000");

    // Apply Turn 1 + Turn 2 before Turn 3 (final 50,000 settlement)
    const candidatesForTurn3 = applySimulatedPaymentsToCandidates([initialCandidate], [
      { receivableId: "RCV-2026-000003", invoiceNo: "COL-0126", amount: 30_000 },
      { receivableId: "RCV-2026-000003", invoiceNo: "COL-0126", amount: 20_000 },
    ]);
    expect(candidatesForTurn3[0]?.outstanding).toBe(50_000);

    const turn3 = simulatePaymentProofOutcome({
      extraction: { ...baseExtraction, amount: 50_000, transactionRef: "300111" },
      candidates: candidatesForTurn3,
      duplicateImage: false,
      duplicateTransactionRef: false,
      mode: "auto_record",
      confidenceThreshold: 0.9,
      companyName: "M Aslam Bhatti and Company",
      customerName: "Salman Chaudhry",
      language: "en",
    });

    expect(turn3.paymentSimulation).toMatchObject({
      outcome: "auto_record",
      paymentKind: "full",
      remainingAfter: 0,
      wouldRecordPayment: true,
    });
    expect(turn3.paymentSimulation.draftReplyText).toContain("fully settled");

    // Once all 100,000 is paid in session, the invoice is removed from open candidates
    const candidatesAfterFull = applySimulatedPaymentsToCandidates([initialCandidate], [
      { receivableId: "RCV-2026-000003", invoiceNo: "COL-0126", amount: 30_000 },
      { receivableId: "RCV-2026-000003", invoiceNo: "COL-0126", amount: 20_000 },
      { receivableId: "RCV-2026-000003", invoiceNo: "COL-0126", amount: 50_000 },
    ]);
    expect(candidatesAfterFull).toEqual([]);
  });

  it("suggests a combined split for a receipt that pays several invoices and never auto-records", () => {
    const res = simulatePaymentProofOutcome({
      extraction: { ...baseExtraction, amount: 6_000 },
      candidates: [
        makeReceivable({ id: "a", latestInvoiceNo: "INV-1", outstanding: 2_000, amountTotal: 2_000, dueDate: "2026-11-01" }),
        makeReceivable({ id: "b", latestInvoiceNo: "INV-2", outstanding: 2_000, amountTotal: 2_000, dueDate: "2026-11-02" }),
        makeReceivable({ id: "c", latestInvoiceNo: "INV-3", outstanding: 2_000, amountTotal: 2_000, dueDate: "2026-11-03" }),
      ],
      duplicateImage: false,
      duplicateTransactionRef: false,
      mode: "auto_record",
      confidenceThreshold: 0.9,
      companyName: "Acme",
      language: "en",
    });
    expect(res.paymentSimulation.outcome).toBe("pending_review");
    expect(res.paymentSimulation.wouldRecordPayment).toBe(false);
    expect(res.paymentSimulation.combined).toBe(true);
    expect(res.paymentSimulation.suggestedAllocations?.map((a) => a.invoiceNo)).toEqual(["INV-1", "INV-2", "INV-3"]);
    expect(res.decision.kind).toBe("handoff");
    if (res.decision.kind === "handoff") expect(res.decision.reason).toContain("Combined payment");
  });
});
