import { describe, expect, it } from "vitest";
import {
  behaviorFingerprint,
  buildSimulatedPayments,
  buildSyntheticHistory,
  buildTestChatSuggestions,
  describeHandoffCode,
  describeSkipReason,
  type TestChatBehaviorSnapshot,
  type TestChatTurn,
} from "./test-chat-suggestions";

const baseBehavior: TestChatBehaviorSnapshot = {
  tone: "friendly",
  defaultLanguage: "en",
  confidenceThreshold: 0.7,
  retrievalCoverageThreshold: 0.35,
  maxReplyChars: 900,
  longThreadMessageThreshold: 12,
  noPricing: false,
  blockedTopics: [],
  instructions: "",
  notificationEmails: [],
  handoffTemplateName: "erp_ai_handoff",
  handoffTemplateLanguage: "en",
  voiceTranscriptionEnabled: true,
  paymentReceiptMode: "assist_confirm",
  paymentReceiptAutoConfidence: 0.9,
  handoffSuggestionsEnabled: true,
};

describe("test chat suggestions and history helpers", () => {
  it("prioritizes ready FAQs, guardrails, language fast-path, and human handoff up to 4 items", () => {
    const suggestions = buildTestChatSuggestions({
      faqs: [
        { id: "1", title: "What are your office timings?", status: "ready" },
        { id: "2", title: "Where is your office?", status: "ready" },
      ],
      hasFiles: true,
      behavior: { ...baseBehavior, noPricing: true, blockedTopics: ["Refunds"] },
    });

    expect(suggestions).toHaveLength(4);
    expect(suggestions[0]).toMatchObject({ kind: "knowledge", message: "What are your office timings?" });
    expect(suggestions[1]).toMatchObject({ kind: "guardrail", message: "How much do your services cost?" });
    expect(suggestions[2]).toMatchObject({ kind: "fastpath", message: "Assalam o Alaikum" });
    expect(suggestions[3]).toMatchObject({ kind: "handoff", message: "I want to speak with a person" });
  });

  it("falls back to a services prompt when files exist without FAQs and uses blocked topics when pricing is allowed", () => {
    const suggestions = buildTestChatSuggestions({
      faqs: [],
      hasFiles: true,
      behavior: { ...baseBehavior, noPricing: false, blockedTopics: ["Legal advice"], defaultLanguage: "ur" },
    });

    expect(suggestions.map((item) => item.message)).toEqual([
      "What services do you offer?",
      "Can you help me with Legal advice?",
      "Assalam o Alaikum, aap ki timings kya hain?",
      "I want to speak with a person",
    ]);
  });

  it("deduplicates matching prompts and truncates long FAQ labels", () => {
    const suggestions = buildTestChatSuggestions({
      faqs: [{ id: "1", title: "Assalam o Alaikum", status: "ready" }],
      hasFiles: false,
      behavior: baseBehavior,
    });
    expect(suggestions.map((item) => item.message)).toEqual([
      "Assalam o Alaikum",
      "I want to speak with a person",
    ]);

    const longFaq = buildTestChatSuggestions({
      faqs: [{ id: "2", title: "Do you handle NTN registration and monthly sales tax return filing across Pakistan?", status: "ready" }],
      hasFiles: false,
      behavior: baseBehavior,
    });
    expect(longFaq[0]?.label.length).toBeLessThanOrEqual(40);
    expect(longFaq[0]?.label.endsWith("…")).toBe(true);
  });

  it("builds bounded synthetic history excluding failed turns and non-answer outcomes", () => {
    const turns: TestChatTurn[] = [
      { id: "c1", role: "customer", text: "Hi", createdAt: 1 },
      {
        id: "a1",
        role: "assistant",
        customerMessage: "Hi",
        tone: "friendly",
        createdAt: 2,
        result: { decision: { kind: "answer", answer: "Hello! How can I help?" }, proposedReply: "Hello! How can I help?", sources: [] },
      },
      { id: "c2", role: "customer", text: "Temporary error prompt", createdAt: 3 },
      { id: "e1", role: "error", customerMessage: "Temporary error prompt", message: "Timeout", createdAt: 4 },
      { id: "c3", role: "customer", text: "Talk to a person", createdAt: 5 },
      {
        id: "a2",
        role: "assistant",
        customerMessage: "Talk to a person",
        tone: "friendly",
        createdAt: 6,
        result: { decision: { kind: "handoff", code: "asks_human", reason: "Customer asked for a person." }, proposedReply: null, sources: [] },
      },
      { id: "c4", role: "customer", text: "Ok", createdAt: 7 },
      {
        id: "a3",
        role: "assistant",
        customerMessage: "Ok",
        tone: "friendly",
        createdAt: 8,
        result: { decision: { kind: "skip", reason: "acknowledgement" }, proposedReply: null, sources: [] },
      },
    ];

    expect(buildSyntheticHistory(turns)).toEqual([
      { direction: "inbound", text: "Hi" },
      { direction: "outbound", text: "Hello! How can I help?" },
      { direction: "inbound", text: "Talk to a person" },
      { direction: "inbound", text: "Ok" },
    ]);

    const manyTurns: TestChatTurn[] = Array.from({ length: 20 }, (_, i) => ({
      id: `c-${i}`,
      role: "customer",
      text: `Message ${i}`,
      createdAt: i,
    }));
    const bounded = buildSyntheticHistory(manyTurns);
    expect(bounded).toHaveLength(12);
    expect(bounded[0]?.text).toBe("Message 8");
    expect(bounded.at(-1)?.text).toBe("Message 19");
  });

  it("changes behaviorFingerprint when reply behavior or smart extras change and formats outcome labels", () => {
    const fp1 = behaviorFingerprint(baseBehavior);
    const fp2 = behaviorFingerprint({ ...baseBehavior, notificationEmails: ["ops@example.com"] });
    const fp3 = behaviorFingerprint({ ...baseBehavior, blockedTopics: ["Refunds"] });
    const fp4 = behaviorFingerprint({ ...baseBehavior, voiceTranscriptionEnabled: false });
    const fp5 = behaviorFingerprint({ ...baseBehavior, paymentReceiptMode: "auto_record" });
    expect(fp1).toBe(fp2);
    expect(fp1).not.toBe(fp3);
    expect(fp1).not.toBe(fp4);
    expect(fp1).not.toBe(fp5);

    expect(describeSkipReason("acknowledgement")).toBe("Acknowledgement");
    expect(describeHandoffCode("policy_violation")).toBe("Company rule");
  });

  it("serializes voice transcripts and extracted payment images into synthetic history", () => {
    const turns: TestChatTurn[] = [
      {
        id: "c-voice",
        role: "customer",
        kind: "voice",
        text: "",
        voiceMeta: { status: "transcribed", transcript: "Aap ki office timings kya hain?" },
        createdAt: 1,
      },
      {
        id: "a-voice",
        role: "assistant",
        customerMessage: "Aap ki office timings kya hain?",
        tone: "friendly",
        createdAt: 2,
        result: { decision: { kind: "answer", answer: "Monday to Saturday, 9 to 6." }, proposedReply: "Monday to Saturday, 9 to 6.", sources: [] },
      },
      {
        id: "c-img",
        role: "customer",
        kind: "image",
        text: "Ref INV-0014",
        caption: "Ref INV-0014",
        imageMeta: {
          status: "extracted",
          extraction: {
            kind: "payment_receipt",
            summary: "Meezan receipt",
            transactionStatus: "completed",
            amount: 30_000,
            currency: "PKR",
            bankOrApp: "Meezan Bank",
            transactionRef: "231620",
            transactionDate: "2026-11-20",
            senderName: null,
            receiverName: null,
            receiverAccountLast4: null,
            invoiceRefMentioned: null,
            confidence: 0.95,
          },
        },
        createdAt: 3,
      },
      {
        id: "c-img-other",
        role: "customer",
        kind: "image",
        text: "",
        imageMeta: {
          status: "extracted",
          extraction: {
            kind: "other",
            summary: "Storefront photo",
            transactionStatus: "unknown",
            amount: null,
            currency: null,
            bankOrApp: null,
            transactionRef: null,
            transactionDate: null,
            senderName: null,
            receiverName: null,
            receiverAccountLast4: null,
            invoiceRefMentioned: null,
            confidence: 0.8,
          },
        },
        createdAt: 4,
      },
    ];

    expect(buildSyntheticHistory(turns)).toEqual([
      { direction: "inbound", text: "[Voice message]: Aap ki office timings kya hain?" },
      { direction: "outbound", text: "Monday to Saturday, 9 to 6." },
      { direction: "inbound", text: "[Payment receipt: PKR 30,000 via Meezan Bank] Ref INV-0014" },
      { direction: "inbound", text: "[Image: Storefront photo]" },
    ]);
  });

  it("extracts cumulative simulated payments from prior turns and ignores duplicate or failed-guardrail turns", () => {
    const turns: TestChatTurn[] = [
      {
        id: "c1",
        role: "customer",
        kind: "image",
        text: "here is the payment recipt",
        createdAt: 1,
      },
      {
        id: "a1",
        role: "assistant",
        customerMessage: "here is the payment recipt",
        tone: "friendly",
        createdAt: 2,
        result: {
          decision: { kind: "answer", answer: "Recorded PKR 30,000. Remaining PKR 70,000." },
          proposedReply: "Recorded PKR 30,000. Remaining PKR 70,000.",
          sources: [],
          image: {
            status: "extracted",
            contentSha256: "sha-30k",
            extraction: {
              kind: "payment_receipt",
              summary: "Meezan 30k",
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
              confidence: 0.95,
            },
            paymentSimulation: {
              mode: "auto_record",
              outcome: "auto_record",
              matchedReceivable: {
                id: "RCV-2026-000003",
                invoiceNo: "COL-0126",
                partyName: "Salman Chaudhry",
                outstanding: 100_000,
              },
              openReceivablesCount: 1,
              paymentKind: "partial",
              remainingAfter: 70_000,
              guardrailReasons: [],
              simulatedCustomerName: "Salman Chaudhry",
              draftReplyText: "Recorded PKR 30,000. Remaining PKR 70,000.",
              wouldRecordPayment: true,
            },
          },
        },
      },
      {
        id: "c2",
        role: "customer",
        kind: "image",
        text: "duplicate upload",
        createdAt: 3,
      },
      {
        id: "a2",
        role: "assistant",
        customerMessage: "duplicate upload",
        tone: "friendly",
        createdAt: 4,
        result: {
          decision: { kind: "answer", answer: "Already received." },
          proposedReply: "Already received.",
          sources: [],
          image: {
            status: "extracted",
            contentSha256: "sha-30k",
            extraction: {
              kind: "payment_receipt",
              summary: "Meezan 30k",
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
              confidence: 0.95,
            },
            paymentSimulation: {
              mode: "auto_record",
              outcome: "duplicate",
              matchedReceivable: {
                id: "RCV-2026-000003",
                invoiceNo: "COL-0126",
                partyName: "Salman Chaudhry",
                outstanding: 70_000,
              },
              openReceivablesCount: 1,
              paymentKind: "partial",
              remainingAfter: 40_000,
              guardrailReasons: ["duplicate_transaction_ref"],
              simulatedCustomerName: "Salman Chaudhry",
              draftReplyText: "Already received.",
              wouldRecordPayment: false,
            },
          },
        },
      },
    ];

    expect(buildSimulatedPayments(turns)).toEqual([
      {
        receivableId: "RCV-2026-000003",
        invoiceNo: "COL-0126",
        amount: 30_000,
        transactionRef: "231620",
        contentSha256: "sha-30k",
      },
    ]);
  });
});
