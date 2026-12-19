import { describe, expect, it } from "vitest";
import {
  buildTestChatMarkdown,
  buildTestChatMarkdownFileName,
} from "./test-chat-markdown";
import type {
  TestChatBehaviorSnapshot,
  TestChatTurn,
} from "@/lib/whatsapp/ai/test-chat-suggestions";

const baseBehavior: TestChatBehaviorSnapshot = {
  tone: "friendly",
  defaultLanguage: "en",
  confidenceThreshold: 0.7,
  retrievalCoverageThreshold: 0.35,
  maxReplyChars: 900,
  longThreadMessageThreshold: 12,
  noPricing: false,
  blockedTopics: ["refunds", "legal advice"],
  instructions: "Always greet warmly.\n```\nNever guess tax rates\n```",
  notificationEmails: ["ops@example.com"],
  handoffTemplateName: "erp_ai_handoff",
  handoffTemplateLanguage: "en",
  voiceTranscriptionEnabled: true,
  paymentReceiptMode: "auto_record",
  paymentReceiptAutoConfidence: 0.9,
  handoffSuggestionsEnabled: true,
};

describe("buildTestChatMarkdownFileName", () => {
  const fixedDate = new Date(2026, 10, 21, 19, 35);

  it("formats company, customer, and local timestamp into a clean .md filename", () => {
    expect(
      buildTestChatMarkdownFileName({
        companyName: "M Aslam Bhatti",
        customerName: "Ali Hassan",
        now: fixedDate,
      }),
    ).toBe("test-chat_m-aslam-bhatti_ali-hassan_2026-11-21_1935.md");
  });

  it("falls back cleanly when names are empty or non-ASCII only", () => {
    expect(
      buildTestChatMarkdownFileName({
        companyName: "شركة النور",
        customerName: "",
        now: fixedDate,
      }),
    ).toBe("test-chat_2026-11-21_1935.md");
  });
});

describe("buildTestChatMarkdown", () => {
  it("exports simulated customer, behavior rules, all turn kinds, AI metadata, timings, sources, and summary", () => {
    const exportedAt = new Date("2026-11-21T16:35:00.000Z");
    const turns: TestChatTurn[] = [
      {
        id: "t-1",
        role: "customer",
        kind: "text",
        text: "do i have any payments due?",
        createdAt: Date.parse("2026-11-21T16:30:00.000Z"),
      },
      {
        id: "t-2",
        role: "assistant",
        customerMessage: "do i have any payments due?",
        tone: "friendly",
        createdAt: Date.parse("2026-11-21T16:30:03.000Z"),
        result: {
          decision: {
            kind: "handoff",
            code: "account_question",
            reason: "Customer is asking about their own invoice or payment, which needs a person to check.",
            confidence: 0.99,
            language: "en",
          },
          proposedReply: null,
          sources: [],
          confidence: 0.99,
          resolvedBy: "ai",
          usedDraftBehavior: true,
          timingsMs: {
            preflight: 12,
            generation: 3280,
            endToEnd: 3310,
            providerAttempts: [
              { provider: "openai", model: "gpt-4.1-mini", durationMs: 3280, outcome: "success" },
            ],
          },
        },
      },
      {
        id: "t-3",
        role: "customer",
        kind: "voice",
        text: "Meri delivery kab ayegi?",
        fileName: "voice.ogg",
        mimeType: "audio/ogg",
        durationSec: 12.4,
        voiceMeta: {
          status: "transcribed",
          transcript: "Meri delivery kab ayegi?",
          rawTranscript: "میری ڈلیوری کب آئے گی؟",
          detectedLanguage: "ur",
          preferredReplyLanguage: "ur",
          provider: "groq",
          model: "whisper-large-v3-turbo",
        },
        createdAt: Date.parse("2026-11-21T16:31:00.000Z"),
      },
      {
        id: "t-4",
        role: "assistant",
        customerMessage: "Meri delivery kab ayegi?",
        tone: "friendly",
        createdAt: Date.parse("2026-11-21T16:31:02.000Z"),
        result: {
          decision: {
            kind: "answer",
            answer: "Aap ki delivery kal dopehar tak pohanch jayegi.",
            confidence: 0.92,
            language: "ur",
          },
          proposedReply: "Aap ki delivery kal dopehar tak pohanch jayegi.",
          sources: [
            {
              title: "Delivery Policy.pdf",
              excerpt: "Standard delivery takes 24 to 48 hours.",
              score: 0.87,
            },
          ],
          confidence: 0.92,
          resolvedBy: "ai",
          usedDraftBehavior: false,
          timingsMs: {
            preflight: 8,
            embedding: 90,
            retrieval: 120,
            generation: 780,
            endToEnd: 1000,
          },
        },
      },
      {
        id: "t-5",
        role: "customer",
        kind: "image",
        text: "Paid 30k",
        caption: "Paid 30k",
        fileName: "receipt.png",
        mimeType: "image/png",
        createdAt: Date.parse("2026-11-21T16:32:00.000Z"),
      },
      {
        id: "t-6",
        role: "assistant",
        customerMessage: "Paid 30k",
        tone: "friendly",
        createdAt: Date.parse("2026-11-21T16:32:05.000Z"),
        result: {
          decision: {
            kind: "answer",
            answer: "Shukriya! PKR 30,000 receipt receive ho gayi hai.",
            confidence: 0.95,
            language: "ur",
          },
          proposedReply: "Shukriya! PKR 30,000 receipt receive ho gayi hai.",
          sources: [],
          confidence: 0.95,
          resolvedBy: "ai",
          timingsMs: {
            mediaExtraction: 2100,
            endToEnd: 2400,
          },
          image: {
            status: "extracted",
            provider: "google",
            model: "gemini-2.5-flash",
            contentSha256: "abc123sha",
            extraction: {
              kind: "payment_receipt",
              summary: "Meezan Bank transfer of PKR 30,000",
              transactionStatus: "completed",
              amount: 30_000,
              currency: "PKR",
              bankOrApp: "Meezan Bank",
              transactionRef: "231620",
              transactionDate: "2026-11-20",
              senderName: "Ali Hassan",
              receiverName: "M Aslam Bhatti",
              receiverAccountLast4: "0011",
              invoiceRefMentioned: "RCV-2026-000002",
              confidence: 0.95,
            },
            paymentSimulation: {
              mode: "auto_record",
              outcome: "auto_record",
              matchedReceivable: {
                id: "rcv-1",
                invoiceNo: "RCV-2026-000002",
                partyName: "Ali Hassan",
                outstanding: 100_000,
              },
              openReceivablesCount: 2,
              paymentKind: "partial",
              remainingAfter: 70_000,
              guardrailReasons: [],
              simulatedCustomerName: "Ali Hassan",
              draftReplyText: null,
              wouldRecordPayment: true,
            },
          },
        },
      },
      {
        id: "t-7",
        role: "assistant",
        customerMessage: "ok",
        tone: "friendly",
        createdAt: Date.parse("2026-11-21T16:33:00.000Z"),
        result: {
          decision: { kind: "skip", reason: "acknowledgement", language: "en" },
          proposedReply: null,
          sources: [],
          resolvedBy: "rule",
          timingsMs: { endToEnd: 5 },
        },
      },
      {
        id: "t-8",
        role: "error",
        customerMessage: "help",
        message: "Provider timed out",
        retryPayload: { kind: "text", text: "help" },
        createdAt: Date.parse("2026-11-21T16:34:00.000Z"),
      },
    ];

    const md = buildTestChatMarkdown({
      companyName: "M Aslam Bhatti and Company",
      autoOn: true,
      setupReady: true,
      hasUnsavedDraft: true,
      lengthLabel: "Medium",
      toneLabel: "Friendly",
      voiceProviderConfigured: true,
      visionProviderConfigured: true,
      behavior: baseBehavior,
      customer: {
        mode: "real",
        partyId: "party-1",
        phone: "+923224034958",
        name: "Ali Hassan",
        openCount: 2,
        totalOutstanding: 900_000,
        invoices: [
          { id: "rcv-1", invoiceNo: "RCV-2026-000002", outstanding: 100_000 },
          { id: "rcv-2", invoiceNo: "RCV-2026-000004", outstanding: 800_000 },
        ],
      },
      customerLabel: "Ali Hassan",
      turns,
      exportedAt,
    });

    // Session & customer context
    expect(md).toContain("# WhatsApp AI Test Chat Export");
    expect(md).toContain("2026-11-21T16:35:00.000Z");
    expect(md).toContain("M Aslam Bhatti and Company");
    expect(md).toContain("8 total (3 customer, 4 assistant, 1 error)");
    expect(md).toContain("+923224034958");
    expect(md).toContain("PKR 900,000");
    expect(md).toContain("`RCV-2026-000004` (id: `rcv-2`) — PKR 800,000");

    // Escaped custom instructions with backticks inside
    expect(md).toContain("````text\nAlways greet warmly.\n```\nNever guess tax rates\n```\n````");
    expect(md).toContain("`refunds`, `legal advice`");

    // Ledger
    expect(md).toContain("## Simulated Payments Ledger");
    expect(md).toContain("`RCV-2026-000002` (receivable `rcv-1`): PKR 30,000");

    // Handoff turn
    expect(md).toContain("### Turn 2 — Assistant (Handoff)");
    expect(md).toContain("`account_question` (Account detail)");
    expect(md).toContain("99% (0.99)");
    expect(md).toContain("End-to-end: 3.31 s (3310 ms)");
    expect(md).toContain("`openai / gpt-4.1-mini` — `success` (3.28 s / 3280 ms)");
    expect(md).toContain("ops@example.com");

    // Voice transcript & Roman/Urdu script
    expect(md).toContain("### Turn 3 — Customer (voice)");
    expect(md).toContain("Meri delivery kab ayegi?");
    expect(md).toContain("میری ڈلیوری کب آئے گی؟");
    expect(md).toContain("`groq / whisper-large-v3-turbo`");

    // Sources
    expect(md).toContain("**Delivery Policy.pdf** — relevance 87% (0.87)");
    expect(md).toContain("Standard delivery takes 24 to 48 hours.");

    // Payment extraction & simulation
    expect(md).toContain("Bank / app: Meezan Bank");
    expect(md).toContain("Transaction ref / TID: `231620`");
    expect(md).toContain("Would record payment in DB: Yes");
    expect(md).toContain("Remaining after payment: PKR 70,000");

    // Skip & error & summary
    expect(md).toContain("### Turn 7 — Assistant (Skip)");
    expect(md).toContain("`acknowledgement` (Acknowledgement)");
    expect(md).toContain("### Turn 8 — Error");
    expect(md).toContain("Provider timed out");
    expect(md).toContain("2 answered, 1 handed off, 1 skipped, 1 error");
    expect(md).toContain("3 AI, 1 instant rule");
    expect(md).toContain("Response latency (4 samples):");
    expect(md).toContain("min 5 ms · avg 1.68 s · max 3.31 s");
  });
});
