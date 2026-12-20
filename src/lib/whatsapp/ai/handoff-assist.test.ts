import { describe, expect, it } from "vitest";
import {
  buildBillingSnapshot,
  buildCachedHandoffBriefPayload,
  buildFallbackHandoffBrief,
  buildFallbackTemplateSuggestions,
  extractCachedSuggestions,
  isCachedBriefReusableForActiveHandoff,
  parseHandoffBriefJson,
  preserveRepliesOnClosedWindowRefresh,
  resolveCycleAnchor,
  serializeCachedSuggestions,
  sliceCycleMessages,
  type AvailableHandoffTemplate,
  type CachedHandoffBriefRow,
  type RawCycleMessage,
} from "./handoff-assist-core";

function msg(overrides: Partial<RawCycleMessage> & { seq: number; createdAt: string }): RawCycleMessage {
  return {
    id: `m-${overrides.seq}`,
    direction: "inbound",
    status: "received",
    providerMessageId: `wamid.${overrides.seq}`,
    payload: { type: "text", text: `Message ${overrides.seq}` },
    ...overrides,
  };
}

describe("handoff-assist-core (cycle scoping)", () => {
  it("picks the later of latest resume timestamp and AI activation timestamp as cycle anchor", () => {
    expect(resolveCycleAnchor("2026-11-18T10:00:00.000Z", "2026-11-01T00:00:00.000Z")).toBe(
      "2026-11-18T10:00:00.000Z",
    );
    expect(resolveCycleAnchor("2026-11-01T00:00:00.000Z", "2026-11-10T00:00:00.000Z")).toBe(
      "2026-11-10T00:00:00.000Z",
    );
    expect(resolveCycleAnchor(null, null)).toBeNull();
  });

  it("strictly excludes prior handoff cycle messages from 3 days ago while retaining explicit replyTo context", () => {
    const resumeAt = "2026-11-17T09:00:00.000Z";
    const chronological: RawCycleMessage[] = [
      // Prior resolved handoff cycle (3 days ago)
      msg({
        seq: 1,
        createdAt: "2026-11-16T08:00:00.000Z",
        providerMessageId: "wamid.old-1",
        payload: { type: "text", text: "Old dispute about October invoice" },
      }),
      msg({
        seq: 2,
        direction: "outbound",
        status: "sent",
        createdAt: "2026-11-16T09:00:00.000Z",
        providerMessageId: "wamid.old-2",
        payload: { type: "text", text: "Resolved! Credit note issued for October." },
      }),
      // Current cycle (today, after AI resume on Nov 17)
      msg({
        seq: 3,
        createdAt: "2026-11-19T11:00:00.000Z",
        payload: {
          type: "audio",
          transcript: "Salam, November invoice ka balance confirm kar dein.",
        },
      }),
      msg({
        seq: 4,
        createdAt: "2026-11-19T11:02:00.000Z",
        payload: {
          type: "text",
          text: "Also checking if this credit note applies?",
          replyTo: "wamid.old-2",
        },
      }),
    ];

    const sliced = sliceCycleMessages({ chronological, cycleAnchorAt: resumeAt });

    expect(sliced.totalCycleMessages).toBe(2);
    expect(sliced.turns.map((t) => t.seq)).toEqual([3, 4]);
    expect(sliced.turns[0]?.text).toContain("[Voice]: Salam, November invoice ka balance confirm kar dein.");
    // Explicit quoted pre-cycle message is attached ONLY on the quoting turn; unquoted old dispute is excluded!
    expect(sliced.turns[1]?.quotedEarlier).toContain("Credit note issued for October");
    expect(JSON.stringify(sliced.turns)).not.toContain("Old dispute about October invoice");
    expect(sliced.throughSeq).toBe(4);
    expect(sliced.latestInboundSeq).toBe(4);
  });

  it("aggregates live ERP billing snapshot and builds actionable fallback brief in Roman Urdu and English", () => {
    const snapshot = buildBillingSnapshot([
      {
        id: "rcv-1",
        referenceNo: "COL-001",
        latestInvoiceNo: "INV-101",
        partyId: "p1",
        partyName: "Noor Sons",
        contactPhone: "+923001112223",
        amountTotal: 40_000,
        amountPaid: 10_000,
        outstanding: 30_000,
        dueDate: "2026-11-01",
        invoiceDate: "2026-10-15",
        status: "overdue",
      },
      {
        id: "rcv-2",
        referenceNo: "COL-002",
        latestInvoiceNo: "INV-102",
        partyId: "p1",
        partyName: "Noor Sons",
        contactPhone: "+923001112223",
        amountTotal: 20_000,
        amountPaid: 0,
        outstanding: 20_000,
        dueDate: "2026-12-01",
        invoiceDate: "2026-11-15",
        status: "pending",
      },
    ], "2026-11-10");

    expect(snapshot.openCount).toBe(2);
    expect(snapshot.totalOutstanding).toBe(50_000);
    expect(snapshot.overdueCount).toBe(1);

    const fallbackUr = buildFallbackHandoffBrief({
      handoffReason: "Customer asks about their pending balance.",
      billingSnapshot: snapshot,
      language: "ur",
      companyName: "Amekit Sales and Collect",
    });
    expect(fallbackUr.suggestedReplies.length).toBeGreaterThanOrEqual(2);
    expect(fallbackUr.suggestedReplies[0]?.text).toContain("PKR 50,000");

    const parsed = parseHandoffBriefJson(
      JSON.stringify({
        summary: "Client wants confirmation of November balance.",
        keyPoints: ["2 open invoices totaling PKR 50,000"],
        suggestedReplies: [
          { label: "Share open balance", text: "Your current open balance is PKR 50,000 across 2 invoices." },
        ],
        language: "en",
      }),
      "en",
    );
    expect(parsed?.summary).toContain("November balance");
    expect(parsed?.suggestedReplies).toHaveLength(1);
  });

  it("recommends ONLY approved templates with pre-filled variables when the 24h window is closed", () => {
    const approvedTemplates: AvailableHandoffTemplate[] = [
      {
        name: "waiting_for_details",
        language: "en",
        body: "Hello {{customer_name}}, we are waiting for a few more details.",
        variables: ["customer_name"],
      },
      {
        name: "bank_account_details",
        language: "en",
        body: "Dear {{customer_name}}, Bank: {{bank_name}}, IBAN: {{iban_number}}",
        variables: ["customer_name", "bank_name", "iban_number"],
      },
      {
        name: "quote_follow_up",
        language: "en",
        body: "Hello {{customer_name}}, following up on {{reference}}.",
        variables: ["customer_name", "reference"],
      },
    ];

    const parsed = parseHandoffBriefJson(
      JSON.stringify({
        summary: "Voice note needs clarification and 2 invoices are open.",
        keyPoints: ["24h window closed"],
        suggestedReplies: [],
        suggestedTemplates: [
          {
            templateName: "hallucinated_template",
            label: "Fake",
            reason: "Should be dropped",
            variableValues: {},
          },
          {
            templateName: "bank_account_details",
            label: "Send bank details",
            reason: "Share payment details for COL-0258",
            variableValues: { customer_name: "Ramzan Shahid", unknown_var: "ignored" },
          },
          {
            templateName: "waiting_for_details",
            label: "Ask for details",
            reason: "Clarify voice note",
            variableValues: { customer_name: "Ramzan Shahid" },
          },
        ],
        language: "en",
      }),
      "en",
      approvedTemplates,
    );

    expect(parsed.suggestedTemplates).toHaveLength(2);
    expect(parsed.suggestedTemplates[0]?.templateName).toBe("bank_account_details");
    expect(parsed.suggestedTemplates[0]?.variableValues).toEqual({ customer_name: "Ramzan Shahid" });
    expect(parsed.suggestedTemplates[1]?.templateName).toBe("waiting_for_details");

    const fallback = buildFallbackTemplateSuggestions({
      availableTemplates: approvedTemplates,
      handoffReason: "Voice message needs clarification",
      customerName: "Ramzan Shahid",
      billingSnapshot: buildBillingSnapshot([
        {
          id: "rcv-1",
          referenceNo: "COL-0258",
          latestInvoiceNo: "COL-0258",
          partyId: null,
          partyName: "Ramzan Shahid",
          contactPhone: "+923001234567",
          amountTotal: 5_000,
          amountPaid: 0,
          outstanding: 5_000,
          dueDate: "2026-11-10",
          invoiceDate: "2026-11-01",
          status: "overdue",
        },
      ]),
    });
    expect(fallback.map((t) => t.templateName)).toEqual([
      "waiting_for_details",
      "bank_account_details",
      "quote_follow_up",
    ]);
    expect(fallback[2]?.variableValues).toEqual({
      customer_name: "Ramzan Shahid",
      reference: "COL-0258",
    });

    const roundTrip = extractCachedSuggestions(
      serializeCachedSuggestions([], parsed.suggestedTemplates),
    );
    expect(roundTrip.suggestedReplies).toEqual([]);
    expect(roundTrip.suggestedTemplates).toEqual(parsed.suggestedTemplates);
  });

  it("preserves generated brief and suggested replies after needsHuman turns off and the 24h window closes", () => {
    const approvedTemplates: AvailableHandoffTemplate[] = [
      {
        name: "bank_account_details",
        language: "en",
        body: "Dear {{customer_name}}, Bank: {{bank_name}}, IBAN: {{iban_number}}",
        variables: ["customer_name", "bank_name", "iban_number"],
      },
      {
        name: "request_follow_up",
        language: "en",
        body: "Hello {{customer_name}}, following up on your request.",
        variables: ["customer_name"],
      },
    ];
    const cachedRow: CachedHandoffBriefRow = {
      id: "brief-1",
      handoffRunId: "run-1",
      cycleAnchorAt: "2026-11-18T10:00:00.000Z",
      cycleMessageCount: 2,
      throughMessageSeq: 12,
      summary: "Client asked for bank transfer details for COL-0258.",
      keyPoints: ["Confirm receipt after transfer"],
      suggestedReplies: serializeCachedSuggestions(
        [
          { label: "Share bank details", text: "Please transfer PKR 15,000 to our Meezan Bank account." },
          { label: "Confirm invoice", text: "Your pending invoice is COL-0258 for PKR 15,000." },
        ],
        [],
      ),
      language: "en",
      createdAt: "2026-11-18T10:05:00.000Z",
    };
    const billingSnapshot = buildBillingSnapshot([
      {
        id: "rcv-1",
        referenceNo: "COL-0258",
        latestInvoiceNo: "COL-0258",
        partyId: "party-1",
        partyName: "Al-Noor Traders",
        contactPhone: "+923001234567",
        amountTotal: 15_000,
        amountPaid: 0,
        outstanding: 15_000,
        dueDate: "2026-11-10",
        invoiceDate: "2026-11-01",
        status: "overdue",
      },
    ]);

    const closedAfterResume = buildCachedHandoffBriefPayload({
      cached: cachedRow,
      effectiveCycleAnchorAt: cachedRow.cycleAnchorAt,
      totalCycleMessages: 3,
      latestInboundSeq: 14,
      billingSnapshot,
      replyWindowOpen: false,
      needsHuman: false,
      availableTemplates: approvedTemplates,
      handoffReason: null,
      cycleText: "Please send bank details",
      customerName: "Al-Noor Traders",
      extractedPaymentAmount: null,
    });

    expect(closedAfterResume.id).toBe("brief-1");
    expect(closedAfterResume.needsHuman).toBe(false);
    expect(closedAfterResume.cached).toBe(true);
    expect(closedAfterResume.stale).toBe(true);
    expect(closedAfterResume.replyWindowOpen).toBe(false);
    expect(closedAfterResume.summary).toBe(cachedRow.summary);
    expect(closedAfterResume.billingSnapshot.totalOutstanding).toBe(15_000);
    expect(closedAfterResume.suggestedReplies).toHaveLength(2);
    expect(closedAfterResume.suggestedReplies[0]?.label).toBe("Share bank details");
    expect(closedAfterResume.suggestedTemplates.length).toBeGreaterThan(0);
    expect(closedAfterResume.suggestedTemplates[0]?.templateName).toBe("bank_account_details");

    const openAfterResume = buildCachedHandoffBriefPayload({
      cached: cachedRow,
      effectiveCycleAnchorAt: cachedRow.cycleAnchorAt,
      totalCycleMessages: 2,
      latestInboundSeq: 12,
      billingSnapshot,
      replyWindowOpen: true,
      needsHuman: false,
      availableTemplates: [],
      handoffReason: null,
      cycleText: "Please send bank details",
      customerName: "Al-Noor Traders",
      extractedPaymentAmount: null,
    });

    expect(openAfterResume.needsHuman).toBe(false);
    expect(openAfterResume.cached).toBe(true);
    expect(openAfterResume.stale).toBe(false);
    expect(openAfterResume.replyWindowOpen).toBe(true);
    expect(openAfterResume.suggestedReplies).toHaveLength(2);
    expect(openAfterResume.suggestedTemplates).toEqual([]);
  });

  it("rejects prior-cycle briefs when a new active handoff starts after a resume event", () => {
    expect(
      isCachedBriefReusableForActiveHandoff(
        "2026-11-17T09:00:00.000Z",
        "2026-11-19T09:00:00.000Z",
      ),
    ).toBe(false);
    expect(
      isCachedBriefReusableForActiveHandoff(
        "2026-11-19T09:00:00.000Z",
        "2026-11-19T09:00:00.000Z",
      ),
    ).toBe(true);
    expect(
      isCachedBriefReusableForActiveHandoff(
        "2026-11-19T10:00:00.000Z",
        "2026-11-19T09:00:00.000Z",
      ),
    ).toBe(true);
  });

  it("preserves prior suggested replies on closed-window refresh only when no newer messages arrived", () => {
    const previous = [{ label: "Acknowledge", text: "We have received your request." }];

    expect(
      preserveRepliesOnClosedWindowRefresh({
        replyWindowOpen: false,
        previousSuggestedReplies: previous,
        previousThroughSeq: 10,
        currentThroughSeq: 10,
      }),
    ).toEqual(previous);

    expect(
      preserveRepliesOnClosedWindowRefresh({
        replyWindowOpen: false,
        previousSuggestedReplies: previous,
        previousThroughSeq: 10,
        currentThroughSeq: 12,
      }),
    ).toEqual([]);

    expect(
      preserveRepliesOnClosedWindowRefresh({
        replyWindowOpen: true,
        previousSuggestedReplies: previous,
        previousThroughSeq: 10,
        currentThroughSeq: 10,
      }),
    ).toEqual([]);
  });
});
