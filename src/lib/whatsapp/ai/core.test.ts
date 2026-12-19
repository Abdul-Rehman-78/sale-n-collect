import { describe, expect, it } from "vitest";
import {
  asksHowToPayOrBankDetails,
  boundReplyHistory,
  canAnswerWithSavedBankDetails,
  chunkKnowledgeText,
  classifyFastPath,
  decideAutoReply,
  detectCustomerLanguage,
  formatWhatsAppReply,
  handoffAcknowledgement,
  isPreModelDeterministicRule,
  kbPaymentDetailsQuery,
  normalizeEmbedding,
  requestsSpecificOrAlternativePaymentChannel,
  shouldLookupCustomerBalance,
} from "./core";

function decide(overrides: Partial<Parameters<typeof decideAutoReply>[0]> = {}) {
  return decideAutoReply({
    customerMessage: "What are your opening hours?",
    history: [{ direction: "inbound", text: "What are your opening hours?" }],
    hits: [{ text: "We are open Monday through Friday, 9 am to 5 pm.", score: 0.88, source: { documentId: "d1", revisionId: "r1", chunkId: "c1", title: "Hours", excerpt: "Opening hours", score: 0.88 } }],
    confidence: 0.91,
    answer: "We are open Monday through Friday, 9 am to 5 pm.",
    language: "en",
    windowOpen: true,
    paused: false,
    enabled: true,
    ...overrides,
  });
}

describe("WhatsApp AI reply policy", () => {
  it.each([
    ["I want to speak to a human", "asks_human"],
    ["I am furious, this is a scam", "frustration"],
    ["سمجھ نہیں آیا، کسی انسان سے بات کرائیں", "asks_human"],
    ["Yeh samajh nahi aa raha, insan se baat karwao", "asks_human"],
  ])("hands off when the customer signals escalation: %s", (customerMessage, code) => {
    const result = decide({ customerMessage });
    expect(result.kind).toBe("handoff");
    if (result.kind === "handoff") expect(result.code).toBe(code);
  });

  it("uses a safe canned greeting without retrieval", () => {
    const result = decide({ customerMessage: "Salam!", hits: [], confidence: null, answer: null, language: null });
    expect(result).toMatchObject({ kind: "answer", answer: "Walaikum assalam! Main aap ki kya madad kar sakta hoon?", language: "ur" });
  });

  it("matches human handoff acknowledgements to English, Roman Urdu, and Urdu", () => {
    expect(detectCustomerLanguage("Please connect me with a person", "ur-ar")).toBe("en");
    expect(detectCustomerLanguage("Mujhe insan se baat karni hai")).toBe("ur");
    expect(detectCustomerLanguage("کسی انسان سے بات کرائیں")).toBe("ur-ar");
    expect(handoffAcknowledgement("en")).toContain("bringing a member of our team");
    expect(handoffAcknowledgement("ur")).toContain("Main apni team");
    expect(handoffAcknowledgement("ur-ar")).toContain("ٹیم");
  });

  it("cleans Markdown from replies and keeps the synthetic answer readable", () => {
    const markdown = "## Payment details\n\n**Bank:** MCB Islamic Bank Limited\n**Account title:** Muhammad Aslam Bhatti & Company\n\n- Account: `1621004869100001`\n- [IBAN](https://example.com/iban): PK93MCIB1621004869100001";
    const clean = "Payment details\n\nBank: MCB Islamic Bank Limited\nAccount title: Muhammad Aslam Bhatti & Company\n\n• Account: 1621004869100001\n• IBAN (https://example.com/iban): PK93MCIB1621004869100001";

    expect(formatWhatsAppReply(markdown)).toBe(clean);
    expect(decide({ answer: markdown })).toMatchObject({ kind: "answer", answer: clean });
    expect(clean).not.toMatch(/(?:\*\*|__|```|`|^#{1,6}\s)/m);
  });

  it("answers a bank-details request when relevant company knowledge supports the exact details", () => {
    const bankDetails = "Bank details: MCB Islamic Bank Limited. Account title: Muhammad Aslam Bhatti & Company. Account number: 1621004869100001. IBAN: PK93MCIB1621004869100001.";
    const result = decide({
      customerMessage: "Can you share the bank details?",
      hits: [{
        text: "When a customer asks for MAB's bank details, provide these details exactly as written: Bank: MCB Islamic Bank Limited; Account title: Muhammad Aslam Bhatti & Company; Account number: 1621004869100001; IBAN: PK93MCIB1621004869100001.",
        score: 0.88,
        source: { documentId: "d1", revisionId: "r1", chunkId: "c1", title: "Payment details", excerpt: "Bank: MCB Islamic Bank Limited", score: 0.88 },
      }],
      answer: bankDetails,
    });

    expect(result).toMatchObject({ kind: "answer", answer: bankDetails });
  });

  it("preserves Urdu and Roman Urdu text while removing Markdown markers", () => {
    expect(formatWhatsAppReply("**تفصیل:** بینک اکاؤنٹ دستیاب ہے۔\n\n*Account:* `12345`"))
      .toBe("تفصیل: بینک اکاؤنٹ دستیاب ہے۔\n\nAccount: 12345");
    expect(formatWhatsAppReply("**Bank:** account available hai."))
      .toBe("Bank: account available hai.");
  });

  it("keeps multilingual answers concise and within the configured character cap", () => {
    for (const answer of ["The office is open from 9 am to 5 pm.", "Office 9 se 5 baje tak khula hai.", "دفتر صبح 9 سے شام 5 بجے تک کھلا ہے۔"]) {
      const result = decide({ answer, behavior: { maxReplyChars: 24 } });
      expect(result.kind).toBe("answer");
      if (result.kind === "answer") expect(result.answer.length).toBeLessThanOrEqual(24);
    }
  });

  it("bounds model history to the latest 12 messages and an 8,000 character budget", () => {
    const tooLong = Array.from({ length: 12 }, (_, index) => ({ direction: "inbound", text: `${index}:` + "x".repeat(900) }));
    const history = boundReplyHistory(tooLong);
    expect(history).toHaveLength(8);
    expect(history[0]?.text.startsWith("4:")).toBe(true);
    expect(history.at(-1)?.text.startsWith("11:")).toBe(true);
    expect(history.reduce((sum, item) => sum + item.text.length, 0)).toBeLessThanOrEqual(8_000);
    expect(boundReplyHistory(tooLong.slice(0, 3))).toHaveLength(3);
  });

  it("requires relevant retrieval and does not use irrelevant FAQs", () => {
    const result = decide({ hits: [{ text: "How to reset a password", score: 0.12, source: { documentId: "d1", revisionId: "r1", chunkId: "c1", title: "FAQ", excerpt: "Reset", score: 0.12 } }] });
    expect(result).toMatchObject({ kind: "answer", answer: expect.stringContaining("not sure I understood") });
  });

  it("does not share bank details when relevant knowledge is unavailable", () => {
    const result = decide({
      customerMessage: "Can you share the bank details?",
      hits: [],
      answer: "Bank details: MCB Islamic Bank Limited. Account number: 1621004869100001.",
    });
    expect(result).toMatchObject({ kind: "answer", answer: expect.stringContaining("not sure I understood") });
    if (result.kind === "answer") expect(result.answer).not.toContain("1621004869100001");
  });

  it("keeps the configured confidence threshold strict", () => {
    expect(decide({ confidence: 0.69 })).toMatchObject({ kind: "answer", answer: expect.stringContaining("not sure I understood") });
  });

  it("hands off on provider failures and repeated confusion", () => {
    expect(decide({ providerFailed: true })).toMatchObject({ kind: "handoff", code: "provider_failure" });
    expect(decide({
      history: [
        { direction: "inbound", text: "I don't understand the instructions" },
        { direction: "outbound", text: "Here are the instructions" },
        { direction: "inbound", text: "I do not understand this" },
      ],
    })).toMatchObject({ kind: "handoff", code: "confusion" });
  });

  it("does not hand off just because a thread is long, and respects model skip", () => {
    expect(decide({ history: Array.from({ length: 12 }, (_, index) => ({ direction: "inbound", text: `Question ${index + 1}` })) }).kind)
      .toBe("answer");
    expect(decide({ modelWantsSkip: true })).toMatchObject({ kind: "skip", reason: "model_skip" });
  });

  it("escalates unsupported financial claims and restricted prices", () => {
    expect(decide({ answer: "I guarantee delivery tomorrow." })).toMatchObject({ kind: "handoff", code: "policy_violation" });
    expect(decide({ answer: "The price is PKR 5,000.", behavior: { noPricing: true } })).toMatchObject({ kind: "handoff", code: "policy_violation" });
    for (const answer of ["Please send your password.", "Share your OTP.", "What is your CVV?", "Use a wire transfer.", "Pay with your credit card."]) {
      expect(decide({ answer })).toMatchObject({ kind: "handoff", code: "policy_violation" });
    }
  });

  it("does not reply after the customer care window closes", () => {
    expect(decide({ windowOpen: false })).toMatchObject({ kind: "handoff", code: "unsupported_content" });
  });

  it("chunks with overlap and normalizes 768-dimensional embeddings", () => {
    const chunks = chunkKnowledgeText("word ".repeat(600));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]!.slice(-40).trim()).toEqual(chunks[1]!.slice(0, 40).trim());
    const vector = normalizeEmbedding(Array.from({ length: 768 }, () => 1));
    expect(vector).toHaveLength(768);
    expect(Math.sqrt(vector.reduce((sum, item) => sum + item * item, 0))).toBeCloseTo(1);
    expect(() => normalizeEmbedding([1, 2])).toThrow("768-dimensional");
  });

  it("identifies deterministic pre-model rules without misclassifying knowledge queries", () => {
    expect(isPreModelDeterministicRule({ customerMessage: "Salam!", history: [] })).toBe(true);
    expect(isPreModelDeterministicRule({ customerMessage: "Hi", history: [] })).toBe(true);
    expect(isPreModelDeterministicRule({ customerMessage: "Thanks a lot", history: [] })).toBe(true);
    expect(isPreModelDeterministicRule({ customerMessage: "I want to speak with a human", history: [] })).toBe(true);
    expect(isPreModelDeterministicRule({ customerMessage: "This is a scam, I am furious", history: [] })).toBe(true);
    expect(isPreModelDeterministicRule({ customerMessage: "Please send me my tax return PDF", history: [] })).toBe(true);
    expect(
      isPreModelDeterministicRule({
        customerMessage: "Can I get a refund?",
        history: [],
        behavior: { blockedTopics: ["Refund"] },
      }),
    ).toBe(true);

    // Ambiguous "Yes" follows decideAutoReply: fast-path after statement, model/context needed after question.
    expect(
      isPreModelDeterministicRule({
        customerMessage: "Yes",
        history: [{ direction: "outbound", text: "We are open till 6 pm." }],
      }),
    ).toBe(true);
    expect(
      isPreModelDeterministicRule({
        customerMessage: "Yes",
        history: [{ direction: "outbound", text: "Would you like corporate registration details?" }],
      }),
    ).toBe(false);

    // Repeated confusion short-circuits unless the customer is asking for bank/payment details.
    const confusedHistory = [
      { direction: "inbound", text: "I don't understand this" },
      { direction: "outbound", text: "Let me explain." },
      { direction: "inbound", text: "I do not understand" },
    ];
    expect(isPreModelDeterministicRule({ customerMessage: "Still unclear", history: confusedHistory })).toBe(true);
    expect(isPreModelDeterministicRule({ customerMessage: "Please share your bank account", history: confusedHistory })).toBe(false);

    // Normal company-knowledge question requires retrieval + model.
    expect(isPreModelDeterministicRule({ customerMessage: "What are your office timings?", history: [] })).toBe(false);

    // Balance inquiry without payment details or with saved bank details is deterministic;
    // known customer asking how to pay without saved bank details falls through to KB retrieval.
    const knownAccount = {
      knownCustomer: true,
      customerName: "Syed Bilal Shah",
      openInvoices: [{ invoiceNo: "RCV-2026-000009", amountTotal: 50_000, amountPaid: 0, outstanding: 50_000, dueDate: null }],
    };
    expect(isPreModelDeterministicRule({ customerMessage: "what is my due balance", history: [], customerAccount: knownAccount })).toBe(true);
    expect(isPreModelDeterministicRule({ customerMessage: "how much is my pending amount and how to pay ?", history: [], customerAccount: knownAccount, hasBankDetails: true })).toBe(true);
    expect(isPreModelDeterministicRule({ customerMessage: "how much is my pending amount and how to pay ?", history: [], customerAccount: knownAccount, hasBankDetails: false })).toBe(false);
  });

  it("answers known customer due balance from open invoices and supports payment detail combinations", () => {
    const bilalAccount = {
      knownCustomer: true,
      customerName: "Syed Bilal Shah",
      openInvoices: [{ invoiceNo: "RCV-2026-000009", amountTotal: 50_000, amountPaid: 0, outstanding: 50_000, dueDate: "2026-11-30" }],
    };

    const balanceOnly = decide({
      customerMessage: "what is my due balance",
      hits: [],
      confidence: null,
      answer: null,
      customerAccount: bilalAccount,
    });
    expect(balanceOnly.kind).toBe("answer");
    if (balanceOnly.kind === "answer") {
      expect(balanceOnly.answer).toContain("Syed Bilal Shah");
      expect(balanceOnly.answer).toContain("PKR 50,000");
      expect(balanceOnly.answer).toContain("RCV-2026-000009");
      expect(balanceOnly.answer).toContain("30 Nov 2026");
    }

    const withSavedBank = decide({
      customerMessage: "how much is my pending amount and how to pay ?",
      hits: [],
      confidence: null,
      answer: null,
      bankDetails: "Bank: Meezan Bank\nIBAN: PK00MEZN0000000000000001",
      customerAccount: bilalAccount,
    });
    expect(withSavedBank.kind).toBe("answer");
    if (withSavedBank.kind === "answer") {
      expect(withSavedBank.answer).toContain("PKR 50,000");
      expect(withSavedBank.answer).toContain("RCV-2026-000009");
      expect(withSavedBank.answer).toContain("Meezan Bank");
      expect(withSavedBank.answer).toContain("PK00MEZN0000000000000001");
    }

    const withKbFallback = decide({
      customerMessage: "Hi I would like to the pending amount please share the payment detausl",
      hits: [{
        text: "Bank: MCB Islamic Bank Limited. Account: 1621004869100001.",
        score: 0.9,
        source: { documentId: "d1", revisionId: "r1", chunkId: "c1", title: "Payment details", excerpt: "Bank: MCB", score: 0.9 },
      }],
      confidence: 0.92,
      answer: "Please pay via MCB Islamic Bank Limited (Account: 1621004869100001).",
      customerAccount: {
        knownCustomer: true,
        customerName: "Salman Chaudhry",
        openInvoices: [{ invoiceNo: "RCV-2026-000003", amountTotal: 100_000, amountPaid: 0, outstanding: 100_000, dueDate: null }],
      },
    });
    expect(withKbFallback).toMatchObject({ kind: "answer", confidence: 0.92 });
    if (withKbFallback.kind === "answer") {
      expect(withKbFallback.answer).toContain("Salman Chaudhry");
      expect(withKbFallback.answer).toContain("PKR 100,000");
      expect(withKbFallback.answer).toContain("RCV-2026-000003");
      expect(withKbFallback.answer).toContain("1621004869100001");
      expect(withKbFallback.sources).toHaveLength(1);
    }

    const withoutAnyBank = decide({
      customerMessage: "how much is my pending amount and how to pay ?",
      hits: [],
      confidence: null,
      answer: null,
      customerAccount: bilalAccount,
    });
    expect(withoutAnyBank.kind).toBe("answer");
    if (withoutAnyBank.kind === "answer") {
      expect(withoutAnyBank.answer).toContain("PKR 50,000");
      expect(withoutAnyBank.answer).toContain("team member");
    }
  });

  it("summarizes multiple open invoices, truncates beyond 5, and handles zero open invoices for known customers", () => {
    const manyInvoices = Array.from({ length: 7 }, (_, i) => ({
      invoiceNo: `INV-00${i + 1}`,
      amountTotal: 10_000,
      amountPaid: 0,
      outstanding: 10_000,
      dueDate: null,
    }));
    const multi = decide({
      customerMessage: "what is my due balance",
      hits: [],
      confidence: null,
      answer: null,
      customerAccount: { knownCustomer: true, customerName: "Alpha Traders", openInvoices: manyInvoices },
      behavior: { noPricing: true },
    });
    expect(multi.kind).toBe("answer");
    if (multi.kind === "answer") {
      expect(multi.answer).toContain("PKR 70,000");
      expect(multi.answer).toContain("7 open invoices");
      expect(multi.answer).toContain("INV-001");
      expect(multi.answer).toContain("INV-005");
      expect(multi.answer).not.toContain("INV-006");
      expect(multi.answer).toContain("and 2 more open invoices");
    }

    const zero = decide({
      customerMessage: "what is my due balance",
      hits: [],
      confidence: null,
      answer: null,
      customerAccount: { knownCustomer: true, customerName: "Settled Co", openInvoices: [] },
    });
    expect(zero.kind).toBe("answer");
    if (zero.kind === "answer") {
      expect(zero.answer).toContain("PKR 0");
      expect(zero.answer).toContain("no open invoices");
    }
  });

  it("still hands off unknown visitors and disputes even if customerAccount is present", () => {
    expect(decide({ customerMessage: "what is my due balance", hits: [], confidence: null, answer: null })).toMatchObject({
      kind: "handoff",
      code: "account_question",
    });

    const knownAccount = {
      knownCustomer: true,
      customerName: "Syed Bilal Shah",
      openInvoices: [{ invoiceNo: "RCV-2026-000009", amountTotal: 50_000, amountPaid: 0, outstanding: 50_000, dueDate: null }],
    };
    for (const dispute of [
      "My pending amount is wrong",
      "Another invoice is pending",
      "The invoice shows unpaid but I paid it last week",
      "Please send my statement",
    ]) {
      expect(decide({ customerMessage: dispute, customerAccount: knownAccount })).toMatchObject({
        kind: "handoff",
        code: "account_question",
      });
    }
  });

  it("guards shouldLookupCustomerBalance and asksHowToPayOrBankDetails against non-balance queries", () => {
    expect(shouldLookupCustomerBalance({ customerMessage: "what is my due balance", history: [] })).toBe(true);
    expect(shouldLookupCustomerBalance({ customerMessage: "What is the due date for sales tax return?", history: [] })).toBe(false);
    expect(shouldLookupCustomerBalance({ customerMessage: "What is my pending due date?", history: [] })).toBe(true);
    expect(shouldLookupCustomerBalance({ customerMessage: "I want to talk to a human about my due balance", history: [] })).toBe(false);
    expect(shouldLookupCustomerBalance({ customerMessage: "I already paid my due balance", history: [] })).toBe(false);
    expect(shouldLookupCustomerBalance({ customerMessage: "What is my due balance?", history: [], inboundType: "reaction" })).toBe(false);

    expect(asksHowToPayOrBankDetails("what is my due balance")).toBe(false);
    expect(asksHowToPayOrBankDetails("What is my account balance?")).toBe(false);
    expect(asksHowToPayOrBankDetails("میرا اکاؤنٹ بیلنس کتنا ہے؟")).toBe(false);
    expect(asksHowToPayOrBankDetails("What are my open invoices and how to pay?")).toBe(true);
    expect(asksHowToPayOrBankDetails("how much is my pending amount and how to pay ?")).toBe(true);
    expect(asksHowToPayOrBankDetails("Hi I would like to the pending amount please share the payment detausl")).toBe(true);
    expect(asksHowToPayOrBankDetails("I want to open a bank account")).toBe(false);
  });

  it("handles casual/broken-grammar queries, contextual follow-ups, pay-pending bank requests, and LLM balance_inquiry fallback", () => {
    const bilalAccount = {
      knownCustomer: true,
      customerName: "Syed Bilal Shah",
      openInvoices: [{ invoiceNo: "RCV-2026-000009", amountTotal: 50_000, amountPaid: 0, outstanding: 50_000, dueDate: null }],
    };

    for (const casual of ["what my pending?", "my pending?", "pending?", "how much pending?"]) {
      expect(classifyFastPath(casual)).toBe("balance_inquiry");
      const res = decide({ customerMessage: casual, hits: [], confidence: null, answer: null, customerAccount: bilalAccount });
      expect(res.kind).toBe("answer");
      if (res.kind === "answer") {
        expect(res.answer).toContain("PKR 50,000");
        expect(res.answer).toContain("RCV-2026-000009");
      }
    }

    // Contextual follow-up after bank-details message
    expect(classifyFastPath("how much?", "Here are our bank details for payment:\nMCB")).toBe("balance_inquiry");
    expect(classifyFastPath("how much?", "We are open 9 to 5.")).toBeNull();
    const followUp = decide({
      customerMessage: "how much?",
      history: [{ direction: "outbound", text: "Here are our bank details for payment:\nMCB" }],
      hits: [],
      confidence: null,
      answer: null,
      customerAccount: bilalAccount,
    });
    expect(followUp.kind).toBe("answer");
    if (followUp.kind === "answer") {
      expect(followUp.answer).toContain("PKR 50,000");
    }

    // "i would like to pay pending , how do i?" returns balance + bank for known customer, bank-only for generic visitor
    const knownPayPending = decide({
      customerMessage: "i would like to pay pending , how do i?",
      bankDetails: "MCB Islamic Bank Limited\nIBAN: PK93MCIB1621004869100001",
      customerAccount: bilalAccount,
      hits: [],
      confidence: null,
      answer: null,
    });
    expect(knownPayPending.kind).toBe("answer");
    if (knownPayPending.kind === "answer") {
      expect(knownPayPending.answer).toContain("PKR 50,000");
      expect(knownPayPending.answer).toContain("RCV-2026-000009");
      expect(knownPayPending.answer).toContain("PK93MCIB1621004869100001");
    }

    const genericPayPending = decide({
      customerMessage: "i would like to pay pending , how do i?",
      bankDetails: "MCB Islamic Bank Limited\nIBAN: PK93MCIB1621004869100001",
      hits: [],
      confidence: null,
      answer: null,
    });
    expect(genericPayPending.kind).toBe("answer");
    if (genericPayPending.kind === "answer") {
      expect(genericPayPending.answer).toContain("PK93MCIB1621004869100001");
      expect(genericPayPending.answer).not.toContain("PKR 50,000");
    }

    // Layer-2 LLM fallback (heavy typo / slang)
    const llmUr = decide({
      customerMessage: "mny ktny pisy bhejny hyn?",
      language: "ur",
      hits: [],
      confidence: 0.96,
      answer: null,
      modelWantsBalanceInquiry: true,
      modelWantsPaymentDetails: true,
      bankDetails: "MCB Islamic Bank Limited",
      customerAccount: bilalAccount,
    });
    expect(llmUr).toMatchObject({ kind: "answer", language: "ur" });
    if (llmUr.kind === "answer") {
      expect(llmUr.answer).toContain("Assalam-o-Alaikum Syed Bilal Shah");
      expect(llmUr.answer).toContain("PKR 50,000");
      expect(llmUr.answer).toContain("MCB Islamic Bank Limited");
    }

    const llmUnknown = decide({
      customerMessage: "mny ktny pisy bhejny hyn?",
      language: "ur",
      hits: [],
      confidence: 0.96,
      answer: null,
      modelWantsBalanceInquiry: true,
    });
    expect(llmUnknown).toMatchObject({ kind: "handoff", code: "account_question" });
  });

  it("answers customer due-date inquiries from open receivables (single, missing dueDate, multi-invoice, with bank details, contextual, and Layer-2 fallback)", () => {
    const mughalAccount = {
      knownCustomer: true,
      customerName: "Muhammad Iftikhar Mughal",
      openInvoices: [{ invoiceNo: "COL-0136", amountTotal: 100_000, amountPaid: 0, outstanding: 100_000, dueDate: "2026-11-13" }],
    };

    const singleDue = decide({
      customerMessage: "what is the due date?",
      hits: [],
      confidence: null,
      answer: null,
      customerAccount: mughalAccount,
    });
    expect(singleDue.kind).toBe("answer");
    if (singleDue.kind === "answer") {
      expect(singleDue.answer).toContain("Muhammad Iftikhar Mughal");
      expect(singleDue.answer).toContain("COL-0136");
      expect(singleDue.answer).toContain("PKR 100,000");
      expect(singleDue.answer).toContain("13 Nov 2026");
    }

    const noDueDate = decide({
      customerMessage: "when is my invoice due?",
      hits: [],
      confidence: null,
      answer: null,
      customerAccount: {
        knownCustomer: true,
        customerName: "Syed Bilal Shah",
        openInvoices: [{ invoiceNo: "RCV-2026-000009", amountTotal: 50_000, amountPaid: 0, outstanding: 50_000, dueDate: null }],
      },
    });
    expect(noDueDate.kind).toBe("answer");
    if (noDueDate.kind === "answer") {
      expect(noDueDate.answer).toContain("RCV-2026-000009");
      expect(noDueDate.answer).toContain("PKR 50,000");
      expect(noDueDate.answer).toContain("does not have a specific due date");
    }

    const multiDue = decide({
      customerMessage: "what is the due date?",
      hits: [],
      confidence: null,
      answer: null,
      customerAccount: {
        knownCustomer: true,
        customerName: "Alpha Traders",
        openInvoices: [
          { invoiceNo: "INV-001", amountTotal: 25_000, amountPaid: 0, outstanding: 25_000, dueDate: "2026-11-25" },
          { invoiceNo: "INV-002", amountTotal: 15_000, amountPaid: 0, outstanding: 15_000, dueDate: null },
        ],
      },
    });
    expect(multiDue.kind).toBe("answer");
    if (multiDue.kind === "answer") {
      expect(multiDue.answer).toContain("2 open invoices");
      expect(multiDue.answer).toContain("PKR 40,000");
      expect(multiDue.answer).toContain("25 Nov 2026");
      expect(multiDue.answer).toContain("no due date listed");
    }

    const dueWithBank = decide({
      customerMessage: "what is the due date and how to pay?",
      hits: [],
      confidence: null,
      answer: null,
      bankDetails: "MCB Islamic Bank Limited\nIBAN: PK93MCIB1621004869100001",
      customerAccount: mughalAccount,
    });
    expect(dueWithBank.kind).toBe("answer");
    if (dueWithBank.kind === "answer") {
      expect(dueWithBank.answer).toContain("13 Nov 2026");
      expect(dueWithBank.answer).toContain("PK93MCIB1621004869100001");
    }

    expect(classifyFastPath("when?", "Your current due balance is *PKR 100,000*.")).toBe("due_date_inquiry");
    expect(classifyFastPath("when?", "Our office is open.")).toBeNull();

    expect(decide({ customerMessage: "what is the due date?", hits: [], confidence: null, answer: null })).toMatchObject({
      kind: "handoff",
      code: "account_question",
    });

    const llmDue = decide({
      customerMessage: "till wen can i clear it?",
      hits: [],
      confidence: 0.95,
      answer: null,
      modelWantsDueDateInquiry: true,
      customerAccount: mughalAccount,
    });
    expect(llmDue.kind).toBe("answer");
    if (llmDue.kind === "answer") {
      expect(llmDue.answer).toContain("13 Nov 2026");
      expect(llmDue.answer).toContain("COL-0136");
    }
  });

  it("does not hijack EasyPaisa, JazzCash, or alternative payment method requests with saved primary bank details", () => {
    const savedMcbBank =
      "MCB Islamic Bank Limited\nTitle: Muhammad Aslam Bhatti & Company\nAccount Number: 1621004869100001\nIBAN Number: PK93MCIB1621004869100001";
    const kbWalletHit = {
      text: "EasyPaisa Account: 0300-1122334 (Title: Muhammad Aslam Bhatti). JazzCash Account: 0301-5566778 (Title: Muhammad Aslam Bhatti).",
      score: 0.92,
      source: {
        documentId: "d-wallets",
        revisionId: "r1",
        chunkId: "c1",
        title: "EasyPaisa & JazzCash",
        excerpt: "EasyPaisa Account: 0300-1122334",
        score: 0.92,
      },
    };

    for (const msg of [
      "Okay, I would like to send the cash in the EasyPaisa account or JazzCash.",
      "Okay, I would like to send the cash in the EasyPayse account or JazzCash.",
      "Give me the account number for EasyPaisa so I can transfer it.",
      "I do not want to transfer money to the bank account, I want to transfer it to JazzCash or EasyPaisa.",
      "EasyPaisa ya JazzCash ka account number bhej dein",
      "Please send your EasyPaisa account so that I can clear the remaining pending balance.",
      "Do you have a Meezan Bank account?",
      "Other than bank account, what payment methods do you have?",
    ]) {
      expect(requestsSpecificOrAlternativePaymentChannel(msg, savedMcbBank)).toBe(true);
      expect(canAnswerWithSavedBankDetails(msg, savedMcbBank)).toBe(false);

      const res = decide({
        customerMessage: msg,
        bankDetails: savedMcbBank,
        hits: [kbWalletHit],
        confidence: 0.95,
        answer:
          "You can send payment to our EasyPaisa (0300-1122334) or JazzCash (0301-5566778) account under the title Muhammad Aslam Bhatti.",
      });
      expect(res.kind).toBe("answer");
      if (res.kind === "answer") {
        expect(res.answer).toContain("0300-1122334");
        expect(res.answer).toContain("0301-5566778");
        expect(res.answer).not.toContain("PK93MCIB1621004869100001");
        expect(res.sources).toHaveLength(1);
      }
    }

    // Standard generic bank-details request still uses saved bank details deterministically
    expect(canAnswerWithSavedBankDetails("Please send your bank account details", savedMcbBank)).toBe(true);
    expect(
      canAnswerWithSavedBankDetails(
        "Please send your bank account so that I can clear the remaining pending balance.",
        savedMcbBank,
      ),
    ).toBe(true);

    // Combined JazzCash + "tell me how much payment I need to make" is recognized as balance_inquiry upfront
    // and generates a pure channel-only KB payment query without leaking the balance question into the query
    const combinedJazzCashBalance =
      "Please send me your JazzCash account, I need to make a payment to you and tell me how much payment I need to make.";
    expect(shouldLookupCustomerBalance({ customerMessage: combinedJazzCashBalance, history: [] })).toBe(true);
    const kbQuery = kbPaymentDetailsQuery("ur", combinedJazzCashBalance);
    expect(kbQuery).toContain("JazzCash");
    expect(kbQuery).not.toMatch(/how much|kitni|need to make/i);

    const combinedEasyPaisaMoneyToSend =
      "Brother, send me your EasyPaisa account and tell me how much money to send, I will also send you.";
    expect(shouldLookupCustomerBalance({ customerMessage: combinedEasyPaisaMoneyToSend, history: [] })).toBe(true);
    const easyPaisaQuery = kbPaymentDetailsQuery("ur", combinedEasyPaisaMoneyToSend);
    expect(easyPaisaQuery).toContain("EasyPaisa");
    expect(easyPaisaQuery).not.toMatch(/how much|money to send/i);
  });
});
