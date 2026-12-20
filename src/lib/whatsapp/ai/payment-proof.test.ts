import { describe, expect, it } from "vitest";
import {
  buildDuplicateReceiptReply,
  buildDynamicPaymentReply,
  evaluatePaymentProofGuardrails,
  suggestAllocation,
  type OpenReceivableCandidate,
} from "./payment-proof-rules";
import {
  parsePaymentProofJson,
  type ExtractedPaymentProof,
} from "./media-vision";

function makeExtraction(overrides: Partial<ExtractedPaymentProof> = {}): ExtractedPaymentProof {
  return {
    kind: "payment_receipt",
    summary: "Meezan Bank transfer of PKR 50,000",
    transactionStatus: "completed",
    amount: 50_000,
    currency: "PKR",
    bankOrApp: "Meezan Bank",
    transactionRef: "TID-998877",
    transactionDate: "2026-11-19",
    senderName: "Ali Traders",
    receiverName: "Amekit Sales and Collect Solutions",
    receiverAccountLast4: "4321",
    invoiceRefMentioned: null,
    confidence: 0.96,
    ...overrides,
  };
}

function makeCandidate(overrides: Partial<OpenReceivableCandidate> = {}): OpenReceivableCandidate {
  return {
    id: "rcv-1",
    referenceNo: "COL-0041",
    latestInvoiceNo: "INV-0041",
    partyId: "party-1",
    partyName: "Ali Traders",
    contactPhone: "+923001234567",
    amountTotal: 50_000,
    amountPaid: 0,
    outstanding: 50_000,
    dueDate: "2026-11-25",
    invoiceDate: "2026-11-01",
    status: "in_process",
    ...overrides,
  };
}

describe("payment-proof-rules", () => {
  it("approves full payment on a single matching open receivable", () => {
    const res = evaluatePaymentProofGuardrails({
      extraction: makeExtraction({ amount: 50_000 }),
      candidates: [makeCandidate({ outstanding: 50_000 })],
    });
    expect(res.eligibleForAutoRecord).toBe(true);
    expect(res.guardrailReasons).toEqual([]);
    expect(res.paymentKind).toBe("full");
    expect(res.remainingAfter).toBe(0);
    expect(res.matchedReceivable?.id).toBe("rcv-1");
  });

  it("detects partial payment and exact remaining balance", () => {
    const res = evaluatePaymentProofGuardrails({
      extraction: makeExtraction({ amount: 30_000 }),
      candidates: [makeCandidate({ amountTotal: 50_000, outstanding: 50_000 })],
    });
    expect(res.eligibleForAutoRecord).toBe(true);
    expect(res.paymentKind).toBe("partial");
    expect(res.remainingAfter).toBe(20_000);
  });

  it("holds ambiguous multiple open invoices for 1-click human selection (never blind FIFO)", () => {
    const res = evaluatePaymentProofGuardrails({
      extraction: makeExtraction({ amount: 25_000 }),
      candidates: [
        makeCandidate({ id: "rcv-1", latestInvoiceNo: "INV-0041", outstanding: 50_000 }),
        makeCandidate({ id: "rcv-2", latestInvoiceNo: "INV-0042", outstanding: 60_000 }),
      ],
    });
    expect(res.eligibleForAutoRecord).toBe(false);
    expect(res.guardrailReasons).toContain("ambiguous_multiple_invoices");
    expect(res.matchedReceivable).toBeNull();
  });

  describe("combined payments (one receipt paying several invoices)", () => {
    const threeInvoices = [
      makeCandidate({ id: "rcv-1", latestInvoiceNo: "INV-0001", amountTotal: 2_000, outstanding: 2_000, dueDate: "2026-11-05" }),
      makeCandidate({ id: "rcv-2", latestInvoiceNo: "INV-0002", amountTotal: 2_000, outstanding: 2_000, dueDate: "2026-11-10" }),
      makeCandidate({ id: "rcv-3", latestInvoiceNo: "INV-0003", amountTotal: 2_000, outstanding: 2_000, dueDate: "2026-11-15" }),
    ];

    it("suggests all three invoices for 6,000 against 3 x 2,000 and never auto-records", () => {
      const res = evaluatePaymentProofGuardrails({
        extraction: makeExtraction({ amount: 6_000 }),
        candidates: threeInvoices,
      });
      expect(res.combined).toBe(true);
      expect(res.suggestedAllocations.map((a) => [a.invoiceNo, a.amount])).toEqual([
        ["INV-0001", 2_000],
        ["INV-0002", 2_000],
        ["INV-0003", 2_000],
      ]);
      expect(res.eligibleForAutoRecord).toBe(false);
      expect(res.matchedReceivable).toBeNull();
      expect(res.guardrailReasons).toContain("ambiguous_multiple_invoices");
      expect(res.overpaysBy).toBe(0);
    });

    it("fills oldest-first and leaves the last invoice partly paid (5,000 for 3 x 2,000)", () => {
      const res = evaluatePaymentProofGuardrails({
        extraction: makeExtraction({ amount: 5_000 }),
        candidates: [...threeInvoices].reverse(),
      });
      expect(res.suggestedAllocations.map((a) => [a.invoiceNo, a.amount])).toEqual([
        ["INV-0001", 2_000],
        ["INV-0002", 2_000],
        ["INV-0003", 1_000],
      ]);
      expect(res.eligibleForAutoRecord).toBe(false);
    });

    it("allocates 4,500 across uneven invoices oldest-first", () => {
      const res = evaluatePaymentProofGuardrails({
        extraction: makeExtraction({ amount: 4_500 }),
        candidates: [
          makeCandidate({ id: "a", latestInvoiceNo: "A", outstanding: 2_000, dueDate: "2026-11-01" }),
          makeCandidate({ id: "b", latestInvoiceNo: "B", outstanding: 3_000, dueDate: "2026-11-02" }),
          makeCandidate({ id: "c", latestInvoiceNo: "C", outstanding: 1_000, dueDate: "2026-11-03" }),
        ],
      });
      expect(res.suggestedAllocations.map((a) => [a.invoiceNo, a.amount])).toEqual([
        ["A", 2_000],
        ["B", 2_500],
      ]);
      expect(res.combined).toBe(true);
    });

    it("holds a payment larger than every open invoice combined, with no allocation", () => {
      const res = evaluatePaymentProofGuardrails({
        extraction: makeExtraction({ amount: 7_000 }),
        candidates: threeInvoices,
      });
      expect(res.suggestedAllocations).toEqual([]);
      expect(res.combined).toBe(false);
      expect(res.overpaysBy).toBe(1_000);
      expect(res.guardrailReasons).toContain("overpayment_exceeds_all_open");
      expect(res.eligibleForAutoRecord).toBe(false);
    });

    it("puts invoices named in the caption first, then the rest oldest-first", () => {
      const res = evaluatePaymentProofGuardrails({
        extraction: makeExtraction({ amount: 4_000 }),
        caption: "Payment for INV-0003 and INV-0002",
        candidates: threeInvoices,
      });
      expect(res.suggestedAllocations.map((a) => a.invoiceNo).sort()).toEqual(["INV-0002", "INV-0003"]);
      expect(res.combined).toBe(true);
    });

    it("suggests a split when a named invoice cannot take the whole payment", () => {
      const res = evaluatePaymentProofGuardrails({
        extraction: makeExtraction({ amount: 3_000 }),
        caption: "INV-0002",
        candidates: threeInvoices,
      });
      expect(res.guardrailReasons).toContain("overpayment_exceeds_outstanding");
      expect(res.suggestedAllocations.map((a) => [a.invoiceNo, a.amount])).toEqual([
        ["INV-0002", 2_000],
        ["INV-0001", 1_000],
      ]);
      expect(res.eligibleForAutoRecord).toBe(false);
    });

    it("keeps the unique exact-amount invoice behaviour and does not suggest a split for it", () => {
      const res = evaluatePaymentProofGuardrails({
        extraction: makeExtraction({ amount: 3_000 }),
        candidates: [
          makeCandidate({ id: "a", latestInvoiceNo: "A", outstanding: 2_000 }),
          makeCandidate({ id: "b", latestInvoiceNo: "B", outstanding: 3_000 }),
        ],
      });
      expect(res.matchedReceivable?.id).toBe("b");
      expect(res.suggestedAllocations).toEqual([]);
      expect(res.combined).toBe(false);
      expect(res.eligibleForAutoRecord).toBe(true);
    });

    it("leaves single-invoice behaviour untouched", () => {
      const res = evaluatePaymentProofGuardrails({
        extraction: makeExtraction({ amount: 30_000 }),
        candidates: [makeCandidate({ amountTotal: 50_000, outstanding: 50_000 })],
      });
      expect(res.suggestedAllocations).toEqual([]);
      expect(res.combined).toBe(false);
      expect(res.eligibleForAutoRecord).toBe(true);
    });

    it("pre-fills the oldest of two equal invoices but still holds it for review", () => {
      const res = evaluatePaymentProofGuardrails({
        extraction: makeExtraction({ amount: 2_000 }),
        candidates: [threeInvoices[1]!, threeInvoices[0]!],
      });
      expect(res.guardrailReasons).toContain("ambiguous_multiple_invoices");
      expect(res.suggestedAllocations.map((a) => a.invoiceNo)).toEqual(["INV-0001"]);
      expect(res.combined).toBe(false);
      expect(res.eligibleForAutoRecord).toBe(false);
    });

    it("sorts undated invoices after dated ones and keeps incoming order for ties", () => {
      const res = suggestAllocation({
        amount: 3_000,
        candidates: [
          makeCandidate({ id: "u1", latestInvoiceNo: "U1", outstanding: 1_000, dueDate: null }),
          makeCandidate({ id: "d1", latestInvoiceNo: "D1", outstanding: 1_000, dueDate: "2026-12-01" }),
          makeCandidate({ id: "u2", latestInvoiceNo: "U2", outstanding: 1_000, dueDate: null }),
        ],
      });
      expect(res.allocations.map((a) => a.invoiceNo)).toEqual(["D1", "U1", "U2"]);
    });

    it("ignores invoices that are already fully paid", () => {
      const res = suggestAllocation({
        amount: 1_000,
        candidates: [
          makeCandidate({ id: "paid", latestInvoiceNo: "P", outstanding: 0 }),
          makeCandidate({ id: "open", latestInvoiceNo: "O", outstanding: 1_000 }),
        ],
      });
      expect(res.allocations.map((a) => a.invoiceNo)).toEqual(["O"]);
      expect(res.totalOutstanding).toBe(1_000);
    });
  });

  it("disambiguates multiple open invoices when customer caption explicitly names the invoice", () => {
    const res = evaluatePaymentProofGuardrails({
      extraction: makeExtraction({ amount: 25_000 }),
      caption: "Partial payment for INV-0042",
      candidates: [
        makeCandidate({ id: "rcv-1", latestInvoiceNo: "INV-0041", outstanding: 50_000 }),
        makeCandidate({ id: "rcv-2", latestInvoiceNo: "INV-0042", outstanding: 60_000 }),
      ],
    });
    expect(res.eligibleForAutoRecord).toBe(true);
    expect(res.matchedReceivable?.id).toBe("rcv-2");
    expect(res.paymentKind).toBe("partial");
    expect(res.remainingAfter).toBe(35_000);
  });

  it("blocks duplicate screenshots and duplicate TIDs", () => {
    const dupImg = evaluatePaymentProofGuardrails({
      extraction: makeExtraction(),
      candidates: [makeCandidate()],
      duplicateImage: true,
    });
    expect(dupImg.eligibleForAutoRecord).toBe(false);
    expect(dupImg.guardrailReasons).toContain("duplicate_image");

    const dupTid = evaluatePaymentProofGuardrails({
      extraction: makeExtraction(),
      candidates: [makeCandidate()],
      duplicateTransactionRef: true,
    });
    expect(dupTid.eligibleForAutoRecord).toBe(false);
    expect(dupTid.guardrailReasons).toContain("duplicate_transaction_ref");
  });

  it("blocks failed/pending slips, overpayments, and low-confidence extractions", () => {
    const failed = evaluatePaymentProofGuardrails({
      extraction: makeExtraction({ transactionStatus: "failed" }),
      candidates: [makeCandidate()],
    });
    expect(failed.guardrailReasons).toContain("transaction_not_completed");

    const over = evaluatePaymentProofGuardrails({
      extraction: makeExtraction({ amount: 75_000 }),
      candidates: [makeCandidate({ outstanding: 50_000 })],
    });
    expect(over.guardrailReasons).toContain("overpayment_exceeds_outstanding");

    const lowConf = evaluatePaymentProofGuardrails({
      extraction: makeExtraction({ confidence: 0.72 }),
      candidates: [makeCandidate()],
      confidenceThreshold: 0.9,
    });
    expect(lowConf.guardrailReasons).toContain("low_confidence");
  });

  it("builds dynamic 24h full and partial replies across English, Roman Urdu, and Urdu script", () => {
    const fullEn = buildDynamicPaymentReply({
      customerName: "Ali Traders",
      companyName: "Amekit Sales and Collect",
      amountPaid: 50_000,
      remainingBalance: 0,
      invoiceNo: "INV-0041",
      language: "en",
    });
    expect(fullEn).toContain("PKR 50,000");
    expect(fullEn).toContain("INV-0041");
    expect(fullEn).toContain("fully settled");

    const partialEn = buildDynamicPaymentReply({
      customerName: "Ali Traders",
      companyName: "Amekit Sales and Collect",
      amountPaid: 30_000,
      remainingBalance: 20_000,
      invoiceNo: "INV-0041",
      language: "en",
    });
    expect(partialEn).toContain("partial payment");
    expect(partialEn).toContain("PKR 30,000");
    expect(partialEn).toContain("PKR 20,000");

    const partialUr = buildDynamicPaymentReply({
      customerName: "Ali Traders",
      companyName: "Amekit Sales and Collect",
      amountPaid: 30_000,
      remainingBalance: 20_000,
      invoiceNo: "INV-0041",
      language: "ur",
    });
    expect(partialUr).toContain("Shukriya");
    expect(partialUr).toContain("PKR 30,000");
    expect(partialUr).toContain("PKR 20,000");

    const partialUrAr = buildDynamicPaymentReply({
      customerName: "Ali Traders",
      companyName: "Amekit Sales and Collect",
      amountPaid: 30_000,
      remainingBalance: 20_000,
      invoiceNo: "INV-0041",
      language: "ur-ar",
    });
    expect(partialUrAr).toContain("شکریہ");
    expect(partialUrAr).toContain("PKR 20,000");

    expect(buildDuplicateReceiptReply("ur")).toContain("pehle hi receive aur record");
  });

  it("strips leading '#' from transactionRef and rejects Pakistani mobile phone numbers as TIDs", () => {
    const validTid = parsePaymentProofJson(
      JSON.stringify({
        kind: "payment_receipt",
        transactionStatus: "completed",
        amount: "Rs. 18,000.00",
        currency: "PKR",
        bankOrApp: "MCB ISLAMIC BANK",
        transactionRef: "#58290341925",
        receiverAccountLast4: "PK******************0001",
        confidence: 0.98,
      }),
    );
    expect(validTid.amount).toBe(18_000);
    expect(validTid.transactionRef).toBe("58290341925");
    expect(validTid.receiverAccountLast4).toBe("0001");

    const phoneAsTid = parsePaymentProofJson(
      JSON.stringify({
        kind: "payment_receipt",
        transactionStatus: "completed",
        amount: 18_000,
        transactionRef: "03417988144",
        confidence: 0.9,
      }),
    );
    expect(phoneAsTid.transactionRef).toBeNull();
  });

  it("downgrades hallucinated dummy payment receipts (e.g. JANE DOE / TID 1234567890 or non-receipt summaries) to kind=other with null payment fields", () => {
    const hallucinatedFromScreenshot = parsePaymentProofJson(
      JSON.stringify({
        kind: "payment_receipt",
        summary: "Meezan Bank transfer receipt for PKR 50000",
        transactionStatus: "completed",
        amount: 50_000,
        currency: "PKR",
        bankOrApp: "Meezan Bank",
        transactionRef: "1234567890",
        transactionDate: "2024-06-15",
        senderName: "ALI HASSAN",
        receiverName: "JANE DOE",
        receiverAccountLast4: "0001",
        invoiceRefMentioned: null,
        confidence: 0.95,
      }),
    );
    expect(hallucinatedFromScreenshot.kind).toBe("other");
    expect(hallucinatedFromScreenshot.amount).toBeNull();
    expect(hallucinatedFromScreenshot.bankOrApp).toBeNull();
    expect(hallucinatedFromScreenshot.transactionRef).toBeNull();
    expect(hallucinatedFromScreenshot.senderName).toBeNull();
    expect(hallucinatedFromScreenshot.receiverName).toBeNull();
    expect(hallucinatedFromScreenshot.receiverAccountLast4).toBeNull();
    expect(hallucinatedFromScreenshot.transactionStatus).toBe("unknown");

    const cookieMislabeled = parsePaymentProofJson(
      JSON.stringify({
        kind: "payment_receipt",
        summary: "An illustration of a chocolate chip cookie with a bite taken out of it",
        transactionStatus: "completed",
        amount: 50_000,
        currency: "PKR",
        bankOrApp: "Meezan Bank",
        confidence: 0.9,
      }),
    );
    expect(cookieMislabeled.kind).toBe("other");
    expect(cookieMislabeled.amount).toBeNull();
    expect(cookieMislabeled.bankOrApp).toBeNull();
  });
});

import { parseCachedImageExtraction, serializeImageExtraction } from "./media-vision";

describe("image extraction cache shape", () => {
  const data = {
    kind: "payment_receipt" as const, summary: "s", transactionStatus: "completed" as const, amount: 500,
    currency: "PKR", bankOrApp: "HBL", transactionRef: "T1", transactionDate: null, senderName: null,
    receiverName: null, receiverAccountLast4: null, invoiceRefMentioned: null, confidence: 0.95,
  };
  it("round-trips the canonical shape", () => {
    expect(parseCachedImageExtraction(serializeImageExtraction(data, "p", "m"))).toEqual(data);
  });
  it("reads the legacy shape written by the autopilot", () => {
    expect(parseCachedImageExtraction({ ...data, provider: "p" })?.kind).toBe("payment_receipt");
  });
  it("rejects voice transcripts", () => {
    expect(parseCachedImageExtraction({ kind: "voice_transcript", transcript: "x" })).toBeNull();
  });
});
