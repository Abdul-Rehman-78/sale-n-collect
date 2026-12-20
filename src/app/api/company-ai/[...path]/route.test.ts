import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_AI_BEHAVIOR } from "@/lib/whatsapp/ai/core";

const {
  readWhatsAppAiSettingsMock,
  resolveWhatsAppAiProvidersMock,
  embedCompanyKnowledgeMock,
  generateWhatsAppDecisionMock,
  loadCompanyBankDetailsMock,
  transcribeWhatsAppVoiceMock,
  extractPaymentProofFromImageMock,
  findOpenReceivablesForContactMock,
  resolveCompanyForTenantMock,
  receivableFindManyMock,
  rpcMock,
} = vi.hoisted(() => ({
  readWhatsAppAiSettingsMock: vi.fn(),
  resolveWhatsAppAiProvidersMock: vi.fn(),
  embedCompanyKnowledgeMock: vi.fn(),
  generateWhatsAppDecisionMock: vi.fn(),
  loadCompanyBankDetailsMock: vi.fn(),
  transcribeWhatsAppVoiceMock: vi.fn(),
  extractPaymentProofFromImageMock: vi.fn(),
  findOpenReceivablesForContactMock: vi.fn(),
  resolveCompanyForTenantMock: vi.fn(),
  receivableFindManyMock: vi.fn(),
  rpcMock: vi.fn(),
}));

vi.mock("@/lib/whatsapp/ai/knowledge", async () => {
  const actual = await vi.importActual<typeof import("@/lib/whatsapp/ai/knowledge")>("@/lib/whatsapp/ai/knowledge");
  return {
    ...actual,
    readWhatsAppAiSettings: readWhatsAppAiSettingsMock,
  };
});

vi.mock("@/lib/whatsapp/ai/providers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/whatsapp/ai/providers")>("@/lib/whatsapp/ai/providers");
  return {
    ...actual,
    resolveWhatsAppAiProviders: resolveWhatsAppAiProvidersMock,
    embedCompanyKnowledge: embedCompanyKnowledgeMock,
    generateWhatsAppDecision: generateWhatsAppDecisionMock,
  };
});

vi.mock("@/lib/company-bank-details-store", () => ({
  loadCompanyBankDetails: loadCompanyBankDetailsMock,
}));

vi.mock("@/lib/whatsapp/ai/voice-transcribe", async () => {
  const actual = await vi.importActual<typeof import("@/lib/whatsapp/ai/voice-transcribe")>("@/lib/whatsapp/ai/voice-transcribe");
  return {
    ...actual,
    transcribeWhatsAppVoice: transcribeWhatsAppVoiceMock,
  };
});

vi.mock("@/lib/whatsapp/ai/media-vision", async () => {
  const actual = await vi.importActual<typeof import("@/lib/whatsapp/ai/media-vision")>("@/lib/whatsapp/ai/media-vision");
  return {
    ...actual,
    extractPaymentProofFromImage: extractPaymentProofFromImageMock,
  };
});

vi.mock("@/lib/whatsapp/ai/payment-proof", () => ({
  findOpenReceivablesForContact: findOpenReceivablesForContactMock,
}));

vi.mock("@/lib/company-context", () => ({
  resolveCompanyForTenant: resolveCompanyForTenantMock,
}));

vi.mock("@/lib/tenant-scope", () => ({
  requireTenantId: vi.fn().mockResolvedValue("tenant-1"),
  runUnscoped: (fn: () => Promise<unknown>) => fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    receivable: { findMany: receivableFindManyMock },
    appUser: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceRole: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            in: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
            maybeSingle: async () => ({ data: null, error: null }),
          }),
          ilike: () => ({
            in: () => ({
              limit: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        }),
      }),
    }),
    rpc: (...args: unknown[]) => rpcMock(...args),
  }),
}));

import { handleCompanyAi } from "@/lib/whatsapp/ai/company-ai-handler";

describe("company AI API authorization", () => {
  it("denies knowledge changes when the session lacks knowledge permission", async () => {
    const resolveScope = vi.fn(async (permission: string) => {
      expect(permission).toBe("settings.ai.knowledge");
      throw new Error("Forbidden");
    });
    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/faq", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({ question: "Hours?", answer: "Weekdays." }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "faq"] }) },
      resolveScope,
    );
    expect(response.status).toBe(403);
    expect(resolveScope).toHaveBeenCalledOnce();
  });

  it("requires AI settings view permission before reading reply timing data", async () => {
    const resolveScope = vi.fn(async (permission: string) => {
      expect(permission).toBe("settings.ai.view");
      throw new Error("Forbidden");
    });
    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/latency"),
      { params: Promise.resolve({ path: ["latency"] }) },
      resolveScope,
    );
    expect(response.status).toBe(403);
    expect(resolveScope).toHaveBeenCalledOnce();
  });
});

describe("company AI synthetic test chat", () => {
  const allowViewScope = async (permission: string) => {
    expect(permission).toBe("settings.ai.view");
    return { user: { id: "user-1" }, tenantId: "tenant-1" };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    readWhatsAppAiSettingsMock.mockResolvedValue({
      tenantId: "tenant-1",
      autoReplyEnabled: false,
      behavior: { ...DEFAULT_AI_BEHAVIOR },
      embeddingProvider: "gemini",
      embeddingModel: "text-embedding-004",
    });
    loadCompanyBankDetailsMock.mockResolvedValue("");
    resolveCompanyForTenantMock.mockResolvedValue({ id: "tenant-1", name: "Amekit Sales and Collect Consultancy" });
    findOpenReceivablesForContactMock.mockResolvedValue([]);
    receivableFindManyMock.mockResolvedValue([]);
    rpcMock.mockResolvedValue({ data: [], error: null });
  });

  it("short-circuits greetings without calling embedding or chat providers", async () => {
    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({ message: "Assalam o Alaikum" }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.resolvedBy).toBe("rule");
    expect(body.usedDraftBehavior).toBe(false);
    expect(body.decision.kind).toBe("answer");
    expect(resolveWhatsAppAiProvidersMock).not.toHaveBeenCalled();
    expect(embedCompanyKnowledgeMock).not.toHaveBeenCalled();
    expect(generateWhatsAppDecisionMock).not.toHaveBeenCalled();
  });

  it("evaluates unsaved draft behavior rules read-only and short-circuits blocked topics", async () => {
    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "Do you accept cryptocurrency?",
          behavior: { ...DEFAULT_AI_BEHAVIOR, blockedTopics: ["cryptocurrency"] },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.resolvedBy).toBe("rule");
    expect(body.usedDraftBehavior).toBe(true);
    expect(body.decision).toMatchObject({ kind: "handoff", code: "policy_violation" });
    expect(resolveWhatsAppAiProvidersMock).not.toHaveBeenCalled();
    expect(embedCompanyKnowledgeMock).not.toHaveBeenCalled();
    expect(generateWhatsAppDecisionMock).not.toHaveBeenCalled();
  });

  it("answers bank-details queries from saved company bank details without invoking LLM", async () => {
    loadCompanyBankDetailsMock.mockResolvedValue("Bank: Meezan Bank\nIBAN: PK00MEZN0000000000000001");
    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({ message: "Please send your bank account details" }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.resolvedBy).toBe("rule");
    expect(body.decision.kind).toBe("answer");
    expect(body.proposedReply).toContain("PK00MEZN0000000000000001");
    expect(resolveWhatsAppAiProvidersMock).not.toHaveBeenCalled();
    expect(embedCompanyKnowledgeMock).not.toHaveBeenCalled();
    expect(generateWhatsAppDecisionMock).not.toHaveBeenCalled();
  });

  it("transcribes Urdu voice notes and forwards preferredLanguage=ur for Roman Urdu replies", async () => {
    transcribeWhatsAppVoiceMock.mockResolvedValue({
      ok: true,
      transcript: "What are your tax return filing charges?",
      rawTranscript: "آپ کے ٹیکس ریٹرن فائلنگ کے چارجز کیا ہیں؟",
      detectedLanguage: "ur",
      preferredReplyLanguage: "ur",
      provider: "groq",
      model: "whisper-large-v3-turbo",
      providerAttempts: [{ provider: "groq", model: "whisper-large-v3-turbo", durationMs: 320, outcome: "success" }],
    });
    resolveWhatsAppAiProvidersMock.mockResolvedValue({
      reply: [{ provider: "openai", model: "gpt-4.1-mini" }],
      embedding: [{ provider: "gemini", model: "text-embedding-004" }],
    });
    embedCompanyKnowledgeMock.mockResolvedValue([Array(768).fill(0.1)]);
    generateWhatsAppDecisionMock.mockResolvedValue({
      action: "answer",
      answer: "Ji bilkul, hum tax return filing ki services dete hain.",
      confidence: 0.92,
      language: "ur",
      reason: null,
      unsupported: false,
      providerAttempts: [{ provider: "openai", model: "gpt-4.1-mini", durationMs: 410, outcome: "success" }],
    });

    const form = new FormData();
    form.set("kind", "voice");
    form.set("file", new Blob([new Uint8Array(2048)], { type: "audio/ogg" }), "voice.ogg");

    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: form,
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.voice).toMatchObject({
      status: "transcribed",
      transcript: "What are your tax return filing charges?",
      preferredReplyLanguage: "ur",
      provider: "groq",
    });
    expect(body.timingsMs.mediaExtraction).toBeTypeOf("number");
    expect(body.timingsMs.providerAttempts).toHaveLength(2);
    expect(generateWhatsAppDecisionMock).toHaveBeenCalledWith(
      "tenant-1",
      expect.objectContaining({
        message: "What are your tax return filing charges?",
        preferredLanguage: "ur",
      }),
    );
  });

  it("skips STT when draft voiceTranscriptionEnabled is false", async () => {
    const form = new FormData();
    form.set("kind", "voice");
    form.set("file", new Blob([new Uint8Array(2048)], { type: "audio/ogg" }), "voice.ogg");
    form.set("behavior", JSON.stringify({ ...DEFAULT_AI_BEHAVIOR, voiceTranscriptionEnabled: false }));

    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: form,
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(transcribeWhatsAppVoiceMock).not.toHaveBeenCalled();
    expect(body.voice).toEqual({ status: "disabled" });
    expect(body.decision).toMatchObject({ kind: "handoff", code: "unsupported_content" });
  });

  it("simulates payment receipt vision extraction in auto_record mode with sample invoice without DB writes", async () => {
    extractPaymentProofFromImageMock.mockResolvedValue({
      ok: true,
      provider: "gemini",
      model: "gemini-3.6-flash",
      providerAttempts: [{ provider: "gemini", model: "gemini-3.6-flash", durationMs: 510, outcome: "success" }],
      data: {
        kind: "payment_receipt",
        summary: "Meezan Bank transfer PKR 30,000",
        transactionStatus: "completed",
        amount: 30_000,
        currency: "PKR",
        bankOrApp: "Meezan Bank",
        transactionRef: "231620",
        transactionDate: "2026-11-20",
        senderName: "Moiz Khan",
        receiverName: "Amekit Sales and Collect",
        receiverAccountLast4: "0011",
        invoiceRefMentioned: null,
        confidence: 0.96,
      },
    });

    const form = new FormData();
    form.set("kind", "image");
    form.set("file", new Blob([new Uint8Array(8192)], { type: "image/jpeg" }), "receipt.jpg");
    form.set("testCustomer", JSON.stringify({ mode: "sample", amount: 50_000, invoiceNo: "INV-TEST-001" }));
    form.set("behavior", JSON.stringify({ ...DEFAULT_AI_BEHAVIOR, paymentReceiptMode: "auto_record" }));

    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: form,
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.image.status).toBe("extracted");
    expect(body.image.paymentSimulation).toMatchObject({
      mode: "auto_record",
      outcome: "auto_record",
      paymentKind: "partial",
      remainingAfter: 20_000,
      wouldRecordPayment: true,
    });
    expect(body.decision.kind).toBe("answer");
    expect(body.proposedReply).toContain("PKR 30,000");
    expect(body.proposedReply).toContain("PKR 20,000");
  });

  it("skips Vision extraction when draft paymentReceiptMode is off", async () => {
    const form = new FormData();
    form.set("kind", "image");
    form.set("file", new Blob([new Uint8Array(8192)], { type: "image/jpeg" }), "receipt.jpg");
    form.set("behavior", JSON.stringify({ ...DEFAULT_AI_BEHAVIOR, paymentReceiptMode: "off" }));

    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: form,
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(extractPaymentProofFromImageMock).not.toHaveBeenCalled();
    expect(body.image).toEqual({ status: "disabled" });
    expect(body.decision.kind).toBe("answer");
    expect(body.resolvedBy).toBe("rule");
  });

  it("requires AI view permission and aggregates open receivables for GET knowledge/test-customers", async () => {
    const denyScope = vi.fn(async () => {
      throw new Error("Forbidden");
    });
    const denied = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test-customers"),
      { params: Promise.resolve({ path: ["knowledge", "test-customers"] }) },
      denyScope,
    );
    expect(denied.status).toBe(403);

    receivableFindManyMock.mockResolvedValue([
      {
        id: "rec-1",
        referenceNo: "INV-001",
        partyId: "party-1",
        partyName: "Alpha Traders",
        contactPhone: "+923001234567",
        amountTotal: 40_000,
        amountPaid: 10_000,
      },
      {
        id: "rec-2",
        referenceNo: "INV-002",
        partyId: "party-1",
        partyName: "Alpha Traders",
        contactPhone: "+923001234567",
        amountTotal: 15_000,
        amountPaid: 0,
      },
    ]);

    const ok = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test-customers"),
      { params: Promise.resolve({ path: ["knowledge", "test-customers"] }) },
      allowViewScope,
    );
    expect(ok.status).toBe(200);
    const customers = await ok.json();
    expect(customers).toHaveLength(1);
    expect(customers[0]).toMatchObject({
      partyId: "party-1",
      partyName: "Alpha Traders",
      openCount: 2,
      totalOutstanding: 45_000,
    });
  });

  it("handles emoji-only acknowledgements and text-plus-emoji messages via rules", async () => {
    const ackRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({ message: "👍❤️" }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(ackRes.status).toBe(200);
    const ackBody = await ackRes.json();
    expect(ackBody.resolvedBy).toBe("rule");
    expect(ackBody.decision).toMatchObject({ kind: "skip", reason: "acknowledgement" });

    const thanksRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({ message: "Thank you 🙏" }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(thanksRes.status).toBe(200);
    const thanksBody = await thanksRes.json();
    expect(thanksBody.resolvedBy).toBe("rule");
    expect(thanksBody.decision.kind).toBe("answer");
  });

  it("answers simulated real customer due balance and combined payment-details prompts", async () => {
    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-bilal",
        referenceNo: "RCV-2026-000009",
        latestInvoiceNo: "RCV-2026-000009",
        partyId: "party-bilal",
        partyName: "Syed Bilal Shah",
        contactPhone: "923024444557",
        amountTotal: 50_000,
        amountPaid: 0,
        outstanding: 50_000,
        dueDate: null,
        invoiceDate: "2026-11-01",
        status: "pending",
      },
    ]);

    const res1 = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "what is my due balance",
          testCustomer: {
            mode: "real",
            partyId: "party-bilal",
            phone: "923024444557",
            name: "Syed Bilal Shah",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.resolvedBy).toBe("rule");
    expect(body1.decision.kind).toBe("answer");
    expect(body1.proposedReply).toContain("PKR 50,000");
    expect(body1.proposedReply).toContain("RCV-2026-000009");
    expect(findOpenReceivablesForContactMock).toHaveBeenCalledWith("tenant-1", "923024444557", "party-bilal");
    expect(resolveWhatsAppAiProvidersMock).not.toHaveBeenCalled();

    loadCompanyBankDetailsMock.mockResolvedValue("Bank: Meezan Bank\nIBAN: PK00MEZN0000000000000001");
    const res2 = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "how much is my pending amount and how to pay ?",
          testCustomer: {
            mode: "real",
            partyId: "party-bilal",
            phone: "923024444557",
            name: "Syed Bilal Shah",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.resolvedBy).toBe("rule");
    expect(body2.decision.kind).toBe("answer");
    expect(body2.proposedReply).toContain("PKR 50,000");
    expect(body2.proposedReply).toContain("RCV-2026-000009");
    expect(body2.proposedReply).toContain("PK00MEZN0000000000000001");
    expect(resolveWhatsAppAiProvidersMock).not.toHaveBeenCalled();

    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-salman",
        referenceNo: "RCV-2026-000003",
        latestInvoiceNo: "RCV-2026-000003",
        partyId: "party-salman",
        partyName: "Salman Chaudhry",
        contactPhone: "+923358022756",
        amountTotal: 100_000,
        amountPaid: 0,
        outstanding: 100_000,
        dueDate: null,
        invoiceDate: "2026-11-01",
        status: "pending",
      },
    ]);
    const res3 = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "Hi I would like to the pending amount please share the payment detausl",
          testCustomer: {
            mode: "real",
            partyId: "party-salman",
            phone: "+923358022756",
            name: "Salman Chaudhry",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(res3.status).toBe(200);
    const body3 = await res3.json();
    expect(body3.resolvedBy).toBe("rule");
    expect(body3.decision.kind).toBe("answer");
    expect(body3.proposedReply).toContain("PKR 100,000");
    expect(body3.proposedReply).toContain("RCV-2026-000003");
    expect(body3.proposedReply).toContain("PK00MEZN0000000000000001");
  });

  it("falls back to knowledge retrieval for payment details when CompanyBankDetails is empty", async () => {
    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-bilal",
        referenceNo: "RCV-2026-000009",
        latestInvoiceNo: "RCV-2026-000009",
        partyId: "party-bilal",
        partyName: "Syed Bilal Shah",
        contactPhone: "923024444557",
        amountTotal: 50_000,
        amountPaid: 0,
        outstanding: 50_000,
        dueDate: null,
        invoiceDate: "2026-11-01",
        status: "pending",
      },
    ]);
    loadCompanyBankDetailsMock.mockResolvedValue("");
    resolveWhatsAppAiProvidersMock.mockResolvedValue({
      reply: [{ provider: "openai", model: "gpt-4.1-mini" }],
      embedding: [{ provider: "gemini", model: "text-embedding-004" }],
    });
    embedCompanyKnowledgeMock.mockResolvedValue([Array(768).fill(0.1)]);
    rpcMock.mockResolvedValue({
      data: [
        {
          documentId: "doc-bank",
          revisionId: "rev-1",
          chunkId: "chunk-1",
          title: "Bank Details",
          content: "Bank: MCB Islamic Bank Limited. Account: 1621004869100001.",
          score: 0.91,
        },
      ],
      error: null,
    });
    generateWhatsAppDecisionMock.mockResolvedValue({
      action: "answer",
      answer: "Please pay to MCB Islamic Bank Limited (Account: 1621004869100001).",
      confidence: 0.94,
      language: "en",
      reason: null,
      unsupported: false,
      providerAttempts: [{ provider: "openai", model: "gpt-4.1-mini", durationMs: 300, outcome: "success" }],
    });

    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "how much is my pending amount and how to pay ?",
          testCustomer: {
            mode: "real",
            partyId: "party-bilal",
            phone: "923024444557",
            name: "Syed Bilal Shah",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.resolvedBy).toBe("ai");
    expect(body.decision.kind).toBe("answer");
    expect(body.sources).toHaveLength(1);
    expect(body.proposedReply).toContain("PKR 50,000");
    expect(body.proposedReply).toContain("RCV-2026-000009");
    expect(body.proposedReply).toContain("1621004869100001");
    expect(generateWhatsAppDecisionMock).toHaveBeenCalledWith(
      "tenant-1",
      expect.objectContaining({
        history: [],
        message: expect.stringContaining("bank details"),
      }),
    );
  });

  it("answers sample customer balance, keeps generic visitor and disputes as handoff, and hands off safely on DB errors", async () => {
    const sampleRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "what is my due balance",
          testCustomer: { mode: "sample", amount: 50_000, invoiceNo: "INV-TEST-001" },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(sampleRes.status).toBe(200);
    const sampleBody = await sampleRes.json();
    expect(sampleBody.resolvedBy).toBe("rule");
    expect(sampleBody.decision.kind).toBe("answer");
    expect(sampleBody.proposedReply).toContain("PKR 50,000");
    expect(sampleBody.proposedReply).toContain("INV-TEST-001");

    const genericRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({ message: "what is my due balance" }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(genericRes.status).toBe(200);
    const genericBody = await genericRes.json();
    expect(genericBody.decision).toMatchObject({ kind: "handoff", code: "account_question" });

    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-bilal",
        referenceNo: "RCV-2026-000009",
        latestInvoiceNo: "RCV-2026-000009",
        partyId: "party-bilal",
        partyName: "Syed Bilal Shah",
        contactPhone: "923024444557",
        amountTotal: 50_000,
        amountPaid: 0,
        outstanding: 50_000,
        dueDate: null,
        invoiceDate: "2026-11-01",
        status: "pending",
      },
    ]);
    const disputeRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "My pending amount is wrong",
          testCustomer: {
            mode: "real",
            partyId: "party-bilal",
            phone: "923024444557",
            name: "Syed Bilal Shah",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(disputeRes.status).toBe(200);
    const disputeBody = await disputeRes.json();
    expect(disputeBody.decision).toMatchObject({ kind: "handoff", code: "account_question" });

    findOpenReceivablesForContactMock.mockRejectedValue(new Error("DB timeout"));
    const errorRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "what is my due balance",
          testCustomer: {
            mode: "real",
            partyId: "party-bilal",
            phone: "923024444557",
            name: "Syed Bilal Shah",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(errorRes.status).toBe(200);
    const errorBody = await errorRes.json();
    expect(errorBody.decision).toMatchObject({ kind: "handoff", code: "account_question" });
    expect(errorBody.proposedReply).toBeNull();
  });

  it("answers Urdu voice-note balance inquiries in Roman Urdu from the simulated customer's open invoices", async () => {
    transcribeWhatsAppVoiceMock.mockResolvedValue({
      ok: true,
      transcript: "What is my due balance?",
      rawTranscript: "میرا بقایا بیلنس کتنا ہے؟",
      detectedLanguage: "ur",
      preferredReplyLanguage: "ur",
      provider: "groq",
      model: "whisper-large-v3-turbo",
      providerAttempts: [{ provider: "groq", model: "whisper-large-v3-turbo", durationMs: 280, outcome: "success" }],
    });
    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-bilal",
        referenceNo: "RCV-2026-000009",
        latestInvoiceNo: "RCV-2026-000009",
        partyId: "party-bilal",
        partyName: "Syed Bilal Shah",
        contactPhone: "923024444557",
        amountTotal: 50_000,
        amountPaid: 0,
        outstanding: 50_000,
        dueDate: null,
        invoiceDate: "2026-11-01",
        status: "pending",
      },
    ]);

    const form = new FormData();
    form.set("kind", "voice");
    form.set("file", new Blob([new Uint8Array(2048)], { type: "audio/ogg" }), "voice.ogg");
    form.set(
      "testCustomer",
      JSON.stringify({
        mode: "real",
        partyId: "party-bilal",
        phone: "923024444557",
        name: "Syed Bilal Shah",
      }),
    );

    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: form,
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.resolvedBy).toBe("rule");
    expect(body.decision).toMatchObject({ kind: "answer", language: "ur" });
    expect(body.proposedReply).toContain("Assalam-o-Alaikum Syed Bilal Shah");
    expect(body.proposedReply).toContain("PKR 50,000");
    expect(body.proposedReply).toContain("RCV-2026-000009");
  });

  it("answers 'i would like to pay pending , how do i?', 'what my pending?', and informal Roman Urdu in sandbox", async () => {
    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-bilal",
        referenceNo: "RCV-2026-000009",
        latestInvoiceNo: "RCV-2026-000009",
        partyId: "party-bilal",
        partyName: "Syed Bilal Shah",
        contactPhone: "923024444557",
        amountTotal: 50_000,
        amountPaid: 0,
        outstanding: 50_000,
        dueDate: null,
        invoiceDate: "2026-11-01",
        status: "pending",
      },
    ]);
    loadCompanyBankDetailsMock.mockResolvedValue(
      "MCB Islamic Bank Limited\nAccount Number: 1621004869100001\nIBAN Number: PK93MCIB1621004869100001",
    );

    const turn1 = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "i would like to pay pending , how do i?",
          testCustomer: {
            mode: "real",
            partyId: "party-bilal",
            phone: "923024444557",
            name: "Syed Bilal Shah",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(turn1.status).toBe(200);
    const body1 = await turn1.json();
    expect(body1.resolvedBy).toBe("rule");
    expect(body1.decision.kind).toBe("answer");
    expect(body1.proposedReply).toContain("PKR 50,000");
    expect(body1.proposedReply).toContain("RCV-2026-000009");
    expect(body1.proposedReply).toContain("PK93MCIB1621004869100001");

    const turn2 = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "what my pending?",
          history: [
            { direction: "inbound", text: "i would like to pay pending , how do i?" },
            { direction: "outbound", text: body1.proposedReply },
          ],
          testCustomer: {
            mode: "real",
            partyId: "party-bilal",
            phone: "923024444557",
            name: "Syed Bilal Shah",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(turn2.status).toBe(200);
    const body2 = await turn2.json();
    expect(body2.resolvedBy).toBe("rule");
    expect(body2.decision.kind).toBe("answer");
    expect(body2.proposedReply).toContain("PKR 50,000");
    expect(body2.proposedReply).toContain("RCV-2026-000009");

    const romanUr = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "maynay kitnay pysay dynay han?",
          testCustomer: {
            mode: "real",
            partyId: "party-bilal",
            phone: "923024444557",
            name: "Syed Bilal Shah",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(romanUr.status).toBe(200);
    const romanBody = await romanUr.json();
    expect(romanBody.resolvedBy).toBe("rule");
    expect(romanBody.decision).toMatchObject({ kind: "answer", language: "ur" });
    expect(romanBody.proposedReply).toContain("Assalam-o-Alaikum Syed Bilal Shah");
    expect(romanBody.proposedReply).toContain("PKR 50,000");
    expect(romanBody.proposedReply).toContain("RCV-2026-000009");
    expect(resolveWhatsAppAiProvidersMock).not.toHaveBeenCalled();
  });

  it("uses Layer-2 LLM balance_inquiry fallback for heavy slang/typos and keeps generic visitors as handoff", async () => {
    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-bilal",
        referenceNo: "RCV-2026-000009",
        latestInvoiceNo: "RCV-2026-000009",
        partyId: "party-bilal",
        partyName: "Syed Bilal Shah",
        contactPhone: "923024444557",
        amountTotal: 50_000,
        amountPaid: 0,
        outstanding: 50_000,
        dueDate: null,
        invoiceDate: "2026-11-01",
        status: "pending",
      },
    ]);
    loadCompanyBankDetailsMock.mockResolvedValue("MCB Islamic Bank Limited\nIBAN: PK93MCIB1621004869100001");
    resolveWhatsAppAiProvidersMock.mockResolvedValue({
      reply: [{ provider: "openai", model: "gpt-4.1-mini" }],
      embedding: [{ provider: "gemini", model: "text-embedding-004" }],
    });
    embedCompanyKnowledgeMock.mockResolvedValue([Array(768).fill(0.1)]);
    generateWhatsAppDecisionMock.mockResolvedValue({
      action: "balance_inquiry",
      answer: null,
      confidence: 0.98,
      language: "ur",
      reason: null,
      unsupported: false,
      wantsPaymentDetails: true,
      providerAttempts: [{ provider: "openai", model: "gpt-4.1-mini", durationMs: 250, outcome: "success" }],
    });

    const knownRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "mny ktny pisy bhejny hyn?",
          testCustomer: {
            mode: "real",
            partyId: "party-bilal",
            phone: "923024444557",
            name: "Syed Bilal Shah",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(knownRes.status).toBe(200);
    const knownBody = await knownRes.json();
    expect(knownBody.resolvedBy).toBe("ai");
    expect(knownBody.decision).toMatchObject({ kind: "answer", language: "ur" });
    expect(knownBody.proposedReply).toContain("Assalam-o-Alaikum Syed Bilal Shah");
    expect(knownBody.proposedReply).toContain("PKR 50,000");
    expect(knownBody.proposedReply).toContain("RCV-2026-000009");
    expect(knownBody.proposedReply).toContain("PK93MCIB1621004869100001");

    const genericRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({ message: "mny ktny pisy bhejny hyn?" }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(genericRes.status).toBe(200);
    const genericBody = await genericRes.json();
    expect(genericBody.decision).toMatchObject({ kind: "handoff", code: "account_question" });
  });

  it("answers combined EasyPaisa/JazzCash + 'how much money to send' queries with both balance and KB wallet details without handoff", async () => {
    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-salman",
        referenceNo: "RCV-2026-000003",
        latestInvoiceNo: "COL-0126",
        partyId: "party-salman",
        partyName: "Salman Chaudhry",
        contactPhone: "923358022756",
        amountTotal: 100_000,
        amountPaid: 0,
        outstanding: 100_000,
        dueDate: "2026-11-13",
        invoiceDate: "2026-11-01",
        status: "pending",
      },
    ]);
    loadCompanyBankDetailsMock.mockResolvedValue("MCB Islamic Bank Limited\nIBAN: PK93MCIB1621004869100001");
    resolveWhatsAppAiProvidersMock.mockResolvedValue({
      reply: [{ provider: "groq", model: "openai/gpt-oss-120b" }],
      embedding: [{ provider: "gemini", model: "text-embedding-004" }],
    });
    embedCompanyKnowledgeMock.mockResolvedValue([Array(768).fill(0.1)]);
    rpcMock.mockResolvedValue({
      data: [
        {
          documentId: "doc-1",
          revisionId: "rev-1",
          chunkId: "chunk-wallet",
          title: "mab-consultancy-knowledge-base",
          content: "EasyPaisa:\n- Account title: Muhammad Haris\n- Account / mobile number: 03234673966",
          score: 0.72,
        },
      ],
      error: null,
    });
    generateWhatsAppDecisionMock.mockResolvedValueOnce({
      action: "answer",
      answer: "EasyPaisa account details:\n- Account title: Muhammad Haris\n- Account / mobile number: 03234673966",
      confidence: 0.99,
      language: "ur",
      reason: null,
      unsupported: false,
      providerAttempts: [{ provider: "groq", model: "openai/gpt-oss-120b", durationMs: 320, outcome: "success" }],
    });

    const combinedRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "Brother, send me your EasyPaisa account and tell me how much money to send, I will also send you.",
          testCustomer: {
            mode: "real",
            partyId: "party-salman",
            phone: "923358022756",
            name: "Salman Chaudhry",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(combinedRes.status).toBe(200);
    const combinedBody = await combinedRes.json();
    expect(combinedBody.decision.kind).toBe("answer");
    expect(combinedBody.proposedReply).toContain("PKR 100,000");
    expect(combinedBody.proposedReply).toContain("COL-0126");
    expect(combinedBody.proposedReply).toContain("03234673966");
    expect(combinedBody.proposedReply).toContain("Muhammad Haris");

    // Also verify coercion when an LLM follows an old KB note and returns action: "handoff" for an invoice-amount query
    generateWhatsAppDecisionMock.mockResolvedValueOnce({
      action: "handoff",
      answer: null,
      confidence: 0.97,
      language: "en",
      reason: "Customer is asking for the invoice amount to pay, which requires a team member to confirm.",
      unsupported: true,
      wantsPaymentDetails: false,
      providerAttempts: [{ provider: "groq", model: "openai/gpt-oss-120b", durationMs: 280, outcome: "success" }],
    });
    const coercedRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "mny ktny pisy bhejny hyn?",
          testCustomer: {
            mode: "real",
            partyId: "party-salman",
            phone: "923358022756",
            name: "Salman Chaudhry",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(coercedRes.status).toBe(200);
    const coercedBody = await coercedRes.json();
    expect(coercedBody.decision.kind).toBe("answer");
    expect(coercedBody.proposedReply).toContain("PKR 100,000");
    expect(coercedBody.proposedReply).toContain("COL-0126");
  });

  it("answers customer due-date questions from ERP open receivables in sandbox (Layer 1 rule + Layer 2 LLM fallback)", async () => {
    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-mughal",
        referenceNo: "RCV-2026-000005",
        latestInvoiceNo: "COL-0136",
        partyId: "party-mughal",
        partyName: "Muhammad Iftikhar Mughal",
        contactPhone: "923401562402",
        amountTotal: 100_000,
        amountPaid: 0,
        outstanding: 100_000,
        dueDate: "2026-11-13",
        invoiceDate: "2026-11-01",
        status: "pending",
      },
    ]);

    const ruleRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "what is the due date?",
          testCustomer: {
            mode: "real",
            partyId: "party-mughal",
            phone: "923401562402",
            name: "Muhammad Iftikhar Mughal",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(ruleRes.status).toBe(200);
    const ruleBody = await ruleRes.json();
    expect(ruleBody.resolvedBy).toBe("rule");
    expect(ruleBody.decision.kind).toBe("answer");
    expect(ruleBody.proposedReply).toContain("13 Nov 2026");
    expect(ruleBody.proposedReply).toContain("COL-0136");
    expect(ruleBody.proposedReply).toContain("PKR 100,000");
    expect(resolveWhatsAppAiProvidersMock).not.toHaveBeenCalled();

    resolveWhatsAppAiProvidersMock.mockResolvedValue({
      reply: [{ provider: "openai", model: "gpt-4.1-mini" }],
      embedding: [{ provider: "gemini", model: "text-embedding-004" }],
    });
    embedCompanyKnowledgeMock.mockResolvedValue([Array(768).fill(0.1)]);
    generateWhatsAppDecisionMock.mockResolvedValue({
      action: "due_date_inquiry",
      answer: null,
      confidence: 0.97,
      language: "en",
      reason: null,
      unsupported: false,
      wantsPaymentDetails: false,
      providerAttempts: [{ provider: "openai", model: "gpt-4.1-mini", durationMs: 220, outcome: "success" }],
    });

    const llmRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "till wen can i clear it?",
          testCustomer: {
            mode: "real",
            partyId: "party-mughal",
            phone: "923401562402",
            name: "Muhammad Iftikhar Mughal",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(llmRes.status).toBe(200);
    const llmBody = await llmRes.json();
    expect(llmBody.resolvedBy).toBe("ai");
    expect(llmBody.decision.kind).toBe("answer");
    expect(llmBody.proposedReply).toContain("13 Nov 2026");
    expect(llmBody.proposedReply).toContain("COL-0136");
    expect(llmBody.proposedReply).toContain("PKR 100,000");
  });

  it("accumulates sequential partial payment receipts (30k then 20k on 100k) and updates follow-up balance & duplicate checks in sandbox", async () => {
    readWhatsAppAiSettingsMock.mockResolvedValue({
      autoReplyEnabled: true,
      embeddingProvider: "gemini",
      embeddingModel: "text-embedding-004",
      behavior: {
        ...DEFAULT_AI_BEHAVIOR,
        paymentReceiptMode: "auto_record",
        paymentReceiptAutoConfidence: 0.9,
      },
    });
    resolveCompanyForTenantMock.mockResolvedValue({ name: "M Aslam Bhatti and Company" });
    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "RCV-2026-000003",
        referenceNo: "RCV-2026-000003",
        latestInvoiceNo: "COL-0126",
        partyId: "party-salman",
        partyName: "Salman Chaudhry",
        contactPhone: "923358022756",
        amountTotal: 100_000,
        amountPaid: 0,
        outstanding: 100_000,
        dueDate: null,
        invoiceDate: "2026-11-15",
        status: "pending",
      },
    ]);

    const testCustomer = {
      mode: "real",
      partyId: "party-salman",
      phone: "923358022756",
      name: "Salman Chaudhry",
    };

    // Turn 1: PKR 30,000 receipt -> Remaining PKR 70,000
    extractPaymentProofFromImageMock.mockResolvedValueOnce({
      ok: true,
      provider: "gemini",
      model: "gemini-2.5-flash",
      data: {
        kind: "payment_receipt",
        summary: "Meezan Bank transfer of PKR 30,000",
        transactionStatus: "completed",
        amount: 30_000,
        currency: "PKR",
        bankOrApp: "Meezan Bank",
        transactionRef: "231620",
        transactionDate: "2026-11-20",
        senderName: "MUHAMMAD MOIZ KHAN",
        receiverName: "FAWAD ALI KHAN",
        receiverAccountLast4: "0011",
        invoiceRefMentioned: null,
        confidence: 0.95,
      },
      providerAttempts: [{ provider: "gemini", model: "gemini-2.5-flash", durationMs: 420, outcome: "success" }],
    });

    const form1 = new FormData();
    form1.set("kind", "image");
    form1.set("caption", "here is the payment recipt");
    form1.set("testCustomer", JSON.stringify(testCustomer));
    form1.set("file", new Blob([new Uint8Array([1, 2, 3, 4])], { type: "image/jpeg" }), "receipt-30k.jpg");

    const res1 = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: form1,
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.image.paymentSimulation).toMatchObject({
      outcome: "auto_record",
      paymentKind: "partial",
      remainingAfter: 70_000,
      wouldRecordPayment: true,
    });
    expect(body1.proposedReply).toContain("PKR 30,000");
    expect(body1.proposedReply).toContain("PKR 70,000");

    const simulatedPaymentsAfterTurn1 = [
      {
        receivableId: body1.image.paymentSimulation.matchedReceivable.id,
        invoiceNo: body1.image.paymentSimulation.matchedReceivable.invoiceNo,
        amount: body1.image.extraction.amount,
        transactionRef: body1.image.extraction.transactionRef,
        contentSha256: body1.image.contentSha256,
      },
    ];

    // Turn 2: PKR 20,000 receipt -> Remaining PKR 50,000 (not 80,000)
    extractPaymentProofFromImageMock.mockResolvedValueOnce({
      ok: true,
      provider: "gemini",
      model: "gemini-2.5-flash",
      data: {
        kind: "payment_receipt",
        summary: "Meezan Bank transfer of PKR 20,000",
        transactionStatus: "completed",
        amount: 20_000,
        currency: "PKR",
        bankOrApp: "Meezan Bank",
        transactionRef: "269209",
        transactionDate: "2026-11-20",
        senderName: "Muhammad Abdullah Mughal",
        receiverName: "Muhammad Moiz Khan",
        receiverAccountLast4: "3651",
        invoiceRefMentioned: null,
        confidence: 0.95,
      },
      providerAttempts: [{ provider: "gemini", model: "gemini-2.5-flash", durationMs: 390, outcome: "success" }],
    });

    const form2 = new FormData();
    form2.set("kind", "image");
    form2.set("caption", "here is more of it");
    form2.set("testCustomer", JSON.stringify(testCustomer));
    form2.set("simulatedPayments", JSON.stringify(simulatedPaymentsAfterTurn1));
    form2.set("file", new Blob([new Uint8Array([5, 6, 7, 8])], { type: "image/jpeg" }), "receipt-20k.jpg");

    const res2 = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: form2,
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.image.paymentSimulation).toMatchObject({
      outcome: "auto_record",
      paymentKind: "partial",
      remainingAfter: 50_000,
      wouldRecordPayment: true,
    });
    expect(body2.proposedReply).toContain("PKR 20,000");
    expect(body2.proposedReply).toContain("PKR 50,000");
    expect(body2.proposedReply).not.toContain("PKR 80,000");

    const simulatedPaymentsAfterTurn2 = [
      ...simulatedPaymentsAfterTurn1,
      {
        receivableId: body2.image.paymentSimulation.matchedReceivable.id,
        invoiceNo: body2.image.paymentSimulation.matchedReceivable.invoiceNo,
        amount: body2.image.extraction.amount,
        transactionRef: body2.image.extraction.transactionRef,
        contentSha256: body2.image.contentSha256,
      },
    ];

    // Turn 3: Follow-up balance question reflects the PKR 50,000 remaining balance
    const res3 = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "what is my pending balance?",
          testCustomer,
          simulatedPayments: simulatedPaymentsAfterTurn2,
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(res3.status).toBe(200);
    const body3 = await res3.json();
    expect(body3.proposedReply).toContain("PKR 50,000");
    expect(body3.proposedReply).not.toContain("PKR 100,000");
  });

  it("retrieves EasyPaisa and JazzCash details from the knowledge base instead of firing the saved MCB bank instant rule", async () => {
    loadCompanyBankDetailsMock.mockResolvedValue(
      "MCB Islamic Bank Limited\nTitle: Muhammad Aslam Bhatti & Company\nAccount Number: 1621004869100001\nIBAN Number: PK93MCIB1621004869100001",
    );
    resolveWhatsAppAiProvidersMock.mockResolvedValue({
      reply: [{ provider: "openai", model: "gpt-4.1-mini" }],
      embedding: [{ provider: "gemini", model: "text-embedding-004" }],
    });
    embedCompanyKnowledgeMock.mockResolvedValue([Array(768).fill(0.1)]);
    rpcMock.mockResolvedValue({
      data: [
        {
          documentId: "doc-wallets",
          revisionId: "rev-1",
          chunkId: "chunk-wallets",
          title: "Payment Methods",
          content:
            "EasyPaisa Account: 0300-1122334 (Title: Muhammad Aslam Bhatti). JazzCash Account: 0301-5566778 (Title: Muhammad Aslam Bhatti).",
          score: 0.91,
        },
      ],
      error: null,
    });
    generateWhatsAppDecisionMock.mockResolvedValue({
      action: "answer",
      answer:
        "You can transfer the cash to our EasyPaisa account (0300-1122334) or JazzCash account (0301-5566778) under the title Muhammad Aslam Bhatti.",
      confidence: 0.96,
      language: "en",
      reason: null,
      unsupported: false,
      wantsPaymentDetails: false,
      providerAttempts: [{ provider: "openai", model: "gpt-4.1-mini", durationMs: 260, outcome: "success" }],
    });

    const response = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "Okay, I would like to send the cash in the EasyPayse account or JazzCash.",
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.resolvedBy).toBe("ai");
    expect(body.decision.kind).toBe("answer");
    expect(body.proposedReply).toContain("0300-1122334");
    expect(body.proposedReply).toContain("0301-5566778");
    expect(body.proposedReply).not.toContain("PK93MCIB1621004869100001");
    expect(body.sources).toHaveLength(1);
    expect(generateWhatsAppDecisionMock).toHaveBeenCalledOnce();

    // Combined balance + EasyPaisa/JazzCash query uses ERP balance + KB wallet details instead of saved MCB bank
    findOpenReceivablesForContactMock.mockResolvedValue([
      {
        id: "rec-sadiya",
        referenceNo: "RCV-2026-000902",
        latestInvoiceNo: "RCV-2026-000902",
        partyId: "party-sadiya",
        partyName: "SADIYA HYDER",
        contactPhone: "+923234666427",
        amountTotal: 30_000,
        amountPaid: 0,
        outstanding: 30_000,
        dueDate: null,
        invoiceDate: "2026-11-15",
        status: "pending",
      },
    ]);
    const balancePlusWalletRes = await handleCompanyAi(
      new Request("http://localhost/api/company-ai/knowledge/test", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify({
          message: "What is my due balance and what is your EasyPaisa or JazzCash account?",
          testCustomer: {
            mode: "real",
            partyId: "party-sadiya",
            phone: "+923234666427",
            name: "SADIYA HYDER",
          },
        }),
      }),
      { params: Promise.resolve({ path: ["knowledge", "test"] }) },
      allowViewScope,
    );
    expect(balancePlusWalletRes.status).toBe(200);
    const balancePlusWalletBody = await balancePlusWalletRes.json();
    expect(balancePlusWalletBody.resolvedBy).toBe("ai");
    expect(balancePlusWalletBody.proposedReply).toContain("PKR 30,000");
    expect(balancePlusWalletBody.proposedReply).toContain("RCV-2026-000902");
    expect(balancePlusWalletBody.proposedReply).toContain("0300-1122334");
    expect(balancePlusWalletBody.proposedReply).not.toContain("PK93MCIB1621004869100001");
  });
});
